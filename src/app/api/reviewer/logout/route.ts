import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import {
  isSecureRequest,
  isValidSameOriginRequest,
} from "@/lib/auth/constants";
import { REVIEWER_SESSION_COOKIE } from "@/lib/reviewer/constants";
import { buildReviewerSessionCookieHeader } from "@/lib/reviewer/security";
import { revokeReviewerSessionToken } from "@/lib/reviewer/session";

export async function POST(req: Request) {
  if (!isValidSameOriginRequest(req.headers)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin." },
      { status: 403 }
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(REVIEWER_SESSION_COOKIE)?.value;
  await revokeReviewerSessionToken(token);

  const isSecure = isSecureRequest(req.headers, new URL(req.url).protocol);
  const response = NextResponse.json(
    { ok: true },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, private" },
    }
  );
  response.headers.append(
    "Set-Cookie",
    buildReviewerSessionCookieHeader("", 0, isSecure)
  );
  return response;
}
