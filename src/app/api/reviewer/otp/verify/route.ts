import { NextResponse } from "next/server";
import {
  isSecureRequest,
  isValidSameOriginRequest,
} from "@/lib/auth/constants";
import { REVIEWER_SESSION_MAX_AGE_SECONDS } from "@/lib/reviewer/constants";
import { buildReviewerSessionCookieHeader } from "@/lib/reviewer/security";
import { verifyOtpChallengeAndCreateSession } from "@/lib/reviewer/session";
import { verifyOtpRequestSchema } from "@/lib/schemas/reviewer-auth";
import { recordAnalyticsEvent } from "@/lib/analytics/server";

export async function POST(req: Request) {
  if (!isValidSameOriginRequest(req.headers)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Invalid request origin." },
      { status: 403 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "BAD_REQUEST", error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const parsed = verifyOtpRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error:
          parsed.error.issues[0]?.message ??
          "Enter the 6-digit verification code.",
      },
      { status: 400 }
    );
  }

  const result = await verifyOtpChallengeAndCreateSession({
    challengeId: parsed.data.challengeId,
    otp: parsed.data.otp,
  });

  if (!result.ok) {
    const status =
      result.code === "MAX_ATTEMPTS_EXCEEDED"
        ? 429
        : result.code === "OTP_EXPIRED"
          ? 410
          : 400;
    return NextResponse.json(
      {
        ok: false,
        code: result.code,
        error: result.error,
        remainingAttempts: result.remainingAttempts,
        canResend: result.canResend ?? false,
      },
      {
        status,
        headers: { "Cache-Control": "no-store, private" },
      }
    );
  }

  await recordAnalyticsEvent({
    name: "otp_verify",
    props: { isExistingAccount: Boolean(result.isExistingAccount) },
    eventId: `otp_ver:${parsed.data.challengeId}`,
    source: "server",
  });

  const isSecure = isSecureRequest(req.headers, new URL(req.url).protocol);
  const response = NextResponse.json(
    {
      ok: true,
      session: result.session,
      isExistingAccount: result.isExistingAccount,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, private" },
    }
  );
  response.headers.append(
    "Set-Cookie",
    buildReviewerSessionCookieHeader(
      result.token,
      REVIEWER_SESSION_MAX_AGE_SECONDS,
      isSecure
    )
  );
  return response;
}
