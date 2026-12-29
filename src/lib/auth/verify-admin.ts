// src/lib/auth/verify-admin.ts
import "server-only";
import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";
import { adminApp } from "@/lib/firebase/admin";
import {
  ADMIN_SESSION_COOKIE,
  AuthConfigError,
  ForbiddenError,
  UnauthenticatedError,
} from "./constants";

export interface AdminSession {
  uid: string;
  email: string | null;
  displayName: string | null;
  role: "admin";
}

export type OptionalAdminSessionResult =
  | { status: "authenticated"; session: AdminSession }
  | { status: "forbidden"; uid?: string; email?: string | null }
  | { status: "unauthenticated" }
  | { status: "unconfigured" };

/**
 * Verifies a Firebase Auth session cookie AND checks the user's live custom
 * claims in Firebase Auth so revoking the `admin` claim mid-session blocks
 * access on the very next request (even without waiting for cookie expiry).
 */
export async function verifySessionToken(
  sessionCookie: string
): Promise<AdminSession> {
  if (!adminApp) {
    throw new AuthConfigError();
  }

  const auth = getAuth(adminApp);
  let decoded;
  try {
    decoded = await auth.verifySessionCookie(sessionCookie, true);
  } catch {
    throw new UnauthenticatedError("Session cookie is invalid or expired");
  }

  let userRecord;
  try {
    userRecord = await auth.getUser(decoded.uid);
  } catch {
    throw new UnauthenticatedError("User account no longer exists");
  }

  if (userRecord.disabled) {
    throw new ForbiddenError("Account has been disabled", {
      uid: userRecord.uid,
      email: userRecord.email,
    });
  }

  const liveRole = userRecord.customClaims?.role;
  if (liveRole !== "admin") {
    throw new ForbiddenError("Missing required admin role claim", {
      uid: userRecord.uid,
      email: userRecord.email,
    });
  }

  return {
    uid: userRecord.uid,
    email: userRecord.email ?? decoded.email ?? null,
    displayName: userRecord.displayName ?? null,
    role: "admin",
  };
}

/**
 * Reads the HttpOnly admin session cookie and verifies live admin authorization.
 * Throws typed errors: UnauthenticatedError, ForbiddenError, or AuthConfigError.
 */
export async function verifyAdminSession(): Promise<AdminSession> {
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) {
    throw new UnauthenticatedError();
  }
  return verifySessionToken(token);
}

/**
 * Non-throwing session inspection for login and 403 pages.
 */
export async function getOptionalAdminSession(): Promise<OptionalAdminSessionResult> {
  if (!adminApp) {
    return { status: "unconfigured" };
  }

  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) {
    return { status: "unauthenticated" };
  }

  try {
    const session = await verifySessionToken(token);
    return { status: "authenticated", session };
  } catch (err) {
    if (err instanceof ForbiddenError) {
      return { status: "forbidden", uid: err.uid, email: err.email ?? null };
    }
    if (err instanceof AuthConfigError) {
      return { status: "unconfigured" };
    }
    return { status: "unauthenticated" };
  }
}