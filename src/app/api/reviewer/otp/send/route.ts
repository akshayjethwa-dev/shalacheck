import { NextResponse } from "next/server";
import { isValidSameOriginRequest } from "@/lib/auth/constants";
import { extractRequestIp } from "@/lib/claims/security";
import {
  OTP_DELIVERY_FAILURE_MESSAGE,
  OTP_EXPIRES_SECONDS,
  OTP_RESEND_COOLDOWN_SECONDS,
} from "@/lib/reviewer/constants";
import {
  consumeOtpIpRateLimit,
  consumeOtpPhoneRateLimit,
  generateOtpCode,
  hashOtpClientIp,
  hashReviewerPhone,
} from "@/lib/reviewer/security";
import {
  createOtpChallenge,
  getActiveResendCooldownSeconds,
  markOtpChallengeDeliveryFailed,
} from "@/lib/reviewer/session";
import { sendOtpSms } from "@/lib/reviewer/sms";
import {
  normalizeIndianPhone,
  sendOtpRequestSchema,
} from "@/lib/schemas/reviewer-auth";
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

  const parsed = sendOtpRequestSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: parsed.error.issues[0]?.message ?? "Phone number is required.",
      },
      { status: 400 }
    );
  }

  const normalized = normalizeIndianPhone(parsed.data.phone);
  if (!normalized.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: normalized.code,
        error: normalized.message,
      },
      { status: 400 }
    );
  }

  let ipHash: string;
  let phoneHash: string;
  try {
    const clientIp = extractRequestIp(req.headers);
    ipHash = hashOtpClientIp(clientIp);
    phoneHash = hashReviewerPhone(normalized.e164);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "OTP_DELIVERY_FAILED",
        error: OTP_DELIVERY_FAILURE_MESSAGE,
      },
      { status: 503 }
    );
  }

  // 1. Rate limit: 10 OTP requests per IP per hour
  const ipLimit = await consumeOtpIpRateLimit(ipHash);
  if (!ipLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "IP_RATE_LIMITED",
        error:
          "Too many OTP requests from this network. Please wait before trying again.",
        retryAfterSeconds: ipLimit.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(ipLimit.retryAfterSeconds) },
      }
    );
  }

  // 2. 60-second resend cooldown per phone number
  const cooldownSeconds = await getActiveResendCooldownSeconds(phoneHash);
  if (cooldownSeconds > 0) {
    return NextResponse.json(
      {
        ok: false,
        code: "RESEND_COOLDOWN",
        error: `Please wait ${cooldownSeconds} seconds before requesting a new OTP.`,
        retryAfterSeconds: cooldownSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(cooldownSeconds) },
      }
    );
  }

  // 3. Rate limit: 3 OTP requests per phone per hour
  const phoneLimit = await consumeOtpPhoneRateLimit(phoneHash);
  if (!phoneLimit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "PHONE_RATE_LIMITED",
        error:
          "Maximum of 3 OTP requests per hour reached for this number. Please try again later.",
        retryAfterSeconds: phoneLimit.retryAfterSeconds,
      },
      {
        status: 429,
        headers: { "Retry-After": String(phoneLimit.retryAfterSeconds) },
      }
    );
  }

  // 4. Generate OTP, store hashed challenge, and attempt single SMS delivery
  const otp = generateOtpCode();
  const challenge = await createOtpChallenge({
    phoneHash,
    otp,
    ipHash,
  });

  const delivery = await sendOtpSms(normalized.e164, otp);
  if (!delivery.ok) {
    await markOtpChallengeDeliveryFailed(challenge.challengeId);
    await recordAnalyticsEvent({
      name: "otp_request",
      props: { outcome: "failed" },
      eventId: `otp_req:${challenge.challengeId}`,
      source: "server",
    });
    return NextResponse.json(
      {
        ok: false,
        code: "OTP_DELIVERY_FAILED",
        error: OTP_DELIVERY_FAILURE_MESSAGE,
      },
      {
        status: 502,
        headers: { "Cache-Control": "no-store, private" },
      }
    );
  }

  await recordAnalyticsEvent({
    name: "otp_request",
    props: { outcome: "sent" },
    eventId: `otp_req:${challenge.challengeId}`,
    source: "server",
  });

  return NextResponse.json(
    {
      ok: true,
      challengeId: challenge.challengeId,
      expiresInSeconds: OTP_EXPIRES_SECONDS,
      resendCooldownSeconds: OTP_RESEND_COOLDOWN_SECONDS,
      expiresAt: challenge.expiresAt,
      resendAvailableAt: challenge.resendAvailableAt,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, private" },
    }
  );
}
