import { NextResponse, type NextRequest } from "next/server";
import { getAuth } from "firebase-admin/auth";
import { z } from "zod";
import { adminApp } from "@/lib/firebase/admin";
import {
  ADMIN_SESSION_COOKIE,
  ADMIN_SESSION_MAX_AGE_MS,
  ADMIN_SESSION_MAX_AGE_SECONDS,
  buildSessionCookieHeader,
  isSecureRequest,
  isValidSameOriginRequest,
} from "@/lib/auth/constants";
import { getOptionalAdminSession } from "@/lib/auth/verify-admin";

const createSessionSchema = z.object({
  idToken: z.string().min(1, "ID token is required").max(8192),
});

function noStoreHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("Cache-Control", "no-store, private");
  return headers;
}

/**
 * GET /api/auth/session
 * Returns current live session status for UI awareness (never used as sole gate).
 */
export async function GET() {
  const result = await getOptionalAdminSession();

  if (result.status === "authenticated") {
    return NextResponse.json(
      {
        authenticated: true,
        isAdmin: true,
        user: result.session,
      },
      { headers: noStoreHeaders() }
    );
  }

  if (result.status === "forbidden") {
    return NextResponse.json(
      {
        authenticated: true,
        isAdmin: false,
        email: result.email ?? null,
      },
      { headers: noStoreHeaders() }
    );
  }

  return NextResponse.json(
    {
      authenticated: false,
      isAdmin: false,
      configured: result.status !== "unconfigured",
    },
    { headers: noStoreHeaders() }
  );
}

/**
 * POST /api/auth/session
 * Exchanges a Firebase ID token for a verified HttpOnly Firebase session cookie.
 * If the authenticated user lacks the `role: "admin"` custom claim, sets the
 * session cookie for 403 detection (avoiding redirect loops) and returns 403.
 */
export async function POST(request: NextRequest) {
  if (!isValidSameOriginRequest(request.headers)) {
    return NextResponse.json(
      { ok: false, code: "INVALID_ORIGIN", error: "Invalid request origin." },
      { status: 403, headers: noStoreHeaders() }
    );
  }

  if (!adminApp) {
    return NextResponse.json(
      {
        ok: false,
        code: "CONFIG_MISSING",
        error: "Firebase Admin credentials are not configured on the server.",
      },
      { status: 503, headers: noStoreHeaders() }
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "INVALID_BODY", error: "Invalid JSON payload." },
      { status: 400, headers: noStoreHeaders() }
    );
  }

  const parsed = createSessionSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { ok: false, code: "INVALID_TOKEN", error: "A valid ID token is required." },
      { status: 400, headers: noStoreHeaders() }
    );
  }

  const auth = getAuth(adminApp);
  let decoded;
  try {
    decoded = await auth.verifyIdToken(parsed.data.idToken, true);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INVALID_TOKEN",
        error: "Could not verify your sign-in credentials. Please try again.",
      },
      { status: 401, headers: noStoreHeaders() }
    );
  }

  let userRecord;
  try {
    userRecord = await auth.getUser(decoded.uid);
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "USER_NOT_FOUND",
        error: "Account could not be found.",
      },
      { status: 401, headers: noStoreHeaders() }
    );
  }

  let sessionCookie: string;
  try {
    sessionCookie = await auth.createSessionCookie(parsed.data.idToken, {
      expiresIn: ADMIN_SESSION_MAX_AGE_MS,
    });
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "SESSION_CREATE_FAILED",
        error: "Could not establish a secure session. Please sign in again.",
      },
      { status: 401, headers: noStoreHeaders() }
    );
  }

  const isSecure = isSecureRequest(request.headers, request.nextUrl.protocol);
  const headers = noStoreHeaders();
  headers.append(
    "Set-Cookie",
    buildSessionCookieHeader(sessionCookie, ADMIN_SESSION_MAX_AGE_SECONDS, isSecure)
  );

  if (userRecord.disabled) {
    return NextResponse.json(
      {
        ok: false,
        code: "ACCOUNT_DISABLED",
        error: "This account has been disabled.",
        email: userRecord.email ?? null,
      },
      { status: 403, headers }
    );
  }

  if (userRecord.customClaims?.role !== "admin") {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN",
        error: "Your account does not have administrator access.",
        email: userRecord.email ?? null,
      },
      { status: 403, headers }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      user: {
        uid: userRecord.uid,
        email: userRecord.email ?? decoded.email ?? null,
        displayName: userRecord.displayName ?? null,
        role: "admin",
      },
    },
    { status: 200, headers }
  );
}

/**
 * DELETE /api/auth/session
 * Revokes the user's refresh tokens (best effort) and clears the session cookie.
 */
export async function DELETE(request: NextRequest) {
  if (!isValidSameOriginRequest(request.headers)) {
    return NextResponse.json(
      { ok: false, code: "INVALID_ORIGIN", error: "Invalid request origin." },
      { status: 403, headers: noStoreHeaders() }
    );
  }

  const sessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;
  if (sessionCookie && adminApp) {
    try {
      const auth = getAuth(adminApp);
      const decoded = await auth.verifySessionCookie(sessionCookie, false);
      await auth.revokeRefreshTokens(decoded.uid);
    } catch {
      // Cookie may already be expired or invalid; still clear it below.
    }
  }

  const isSecure = isSecureRequest(request.headers, request.nextUrl.protocol);
  const headers = noStoreHeaders();
  headers.append("Set-Cookie", buildSessionCookieHeader("", 0, isSecure));

  return NextResponse.json({ ok: true }, { status: 200, headers });
}
