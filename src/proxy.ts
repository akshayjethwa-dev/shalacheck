import { NextResponse, type NextRequest } from "next/server";
import {
  ADMIN_SESSION_COOKIE,
  AuthConfigError,
  ForbiddenError,
  buildSessionCookieHeader,
  isSecureRequest,
  sanitizeAdminRedirect,
} from "@/lib/auth/constants";
import { verifySessionToken } from "@/lib/auth/verify-admin";

const LOGIN_PATH = "/admin/login";
const ACCESS_DENIED_PATH = "/admin/access-denied";

function withNoStore(response: NextResponse): NextResponse {
  response.headers.set("Cache-Control", "no-store, private");
  return response;
}

function redirectToLogin(
  request: NextRequest,
  options?: { next?: string; reason?: string; clearCookie?: boolean }
): NextResponse {
  const loginUrl = new URL(LOGIN_PATH, request.url);
  if (options?.next && options.next !== "/admin") {
    loginUrl.searchParams.set("next", options.next);
  }
  if (options?.reason) {
    loginUrl.searchParams.set("reason", options.reason);
  }

  const response = NextResponse.redirect(loginUrl);
  if (options?.clearCookie) {
    const isSecure = isSecureRequest(request.headers, request.nextUrl.protocol);
    response.headers.append(
      "Set-Cookie",
      buildSessionCookieHeader("", 0, isSecure)
    );
  }
  return withNoStore(response);
}

/**
 * Next.js 16 request proxy (replaces middleware.ts) running on the Node.js runtime.
 * Verifies the Firebase Auth session cookie AND live `role: "admin"` custom claim
 * on every `/admin` request.
 */
export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname === ACCESS_DENIED_PATH) {
    return withNoStore(NextResponse.next());
  }

  const sessionCookie = request.cookies.get(ADMIN_SESSION_COOKIE)?.value;

  if (pathname === LOGIN_PATH) {
    if (!sessionCookie) {
      return withNoStore(NextResponse.next());
    }
    try {
      await verifySessionToken(sessionCookie);
      const nextParam = sanitizeAdminRedirect(
        request.nextUrl.searchParams.get("next")
      );
      return withNoStore(
        NextResponse.redirect(new URL(nextParam, request.url))
      );
    } catch {
      // Allow login page to render for unauthenticated, expired, unconfigured,
      // or signed-in non-admin users (so they can switch accounts or sign out).
      return withNoStore(NextResponse.next());
    }
  }

  // Every other /admin/* route requires a live verified admin session.
  if (!sessionCookie) {
    return redirectToLogin(request, { next: `${pathname}${search}` });
  }

  try {
    const session = await verifySessionToken(sessionCookie);
    const requestHeaders = new Headers(request.headers);
    requestHeaders.set("x-admin-uid", session.uid);

    return withNoStore(
      NextResponse.next({
        request: { headers: requestHeaders },
      })
    );
  } catch (err) {
    if (err instanceof ForbiddenError) {
      const deniedUrl = new URL(ACCESS_DENIED_PATH, request.url);
      const requestHeaders = new Headers(request.headers);
      if (err.email) {
        requestHeaders.set("x-denied-email", err.email);
      }
      return withNoStore(
        NextResponse.rewrite(deniedUrl, {
          status: 403,
          request: { headers: requestHeaders },
        })
      );
    }

    if (err instanceof AuthConfigError) {
      return redirectToLogin(request, { reason: "config_missing" });
    }

    // Expired, revoked, or tampered session cookie — clear it and send to login.
    return redirectToLogin(request, {
      next: `${pathname}${search}`,
      reason: "session_expired",
      clearCookie: true,
    });
  }
}

export const config = {
  matcher: ["/admin", "/admin/:path*"],
};
