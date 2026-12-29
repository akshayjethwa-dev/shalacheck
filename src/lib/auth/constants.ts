export const ADMIN_SESSION_COOKIE = "admin_session";
export const ADMIN_SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 5; // 5 days
export const ADMIN_SESSION_MAX_AGE_MS = ADMIN_SESSION_MAX_AGE_SECONDS * 1000;

export class UnauthenticatedError extends Error {
  constructor(message = "Authentication required") {
    super(message);
    this.name = "UnauthenticatedError";
  }
}

export class ForbiddenError extends Error {
  readonly uid?: string;
  readonly email?: string;

  constructor(
    message = "Admin access required",
    details?: { uid?: string; email?: string }
  ) {
    super(message);
    this.name = "ForbiddenError";
    this.uid = details?.uid;
    this.email = details?.email;
  }
}

export class AuthConfigError extends Error {
  constructor(message = "Firebase Admin is not configured") {
    super(message);
    this.name = "AuthConfigError";
  }
}

/**
 * Prevents open redirects by allowing only relative /admin paths.
 */
export function sanitizeAdminRedirect(
  target: string | null | undefined
): string {
  if (!target) return "/admin";
  if (
    !target.startsWith("/admin") ||
    target.startsWith("//") ||
    target.includes("\\") ||
    target.startsWith("/admin/login") ||
    target.startsWith("/admin/access-denied")
  ) {
    return "/admin";
  }
  return target;
}

/**
 * Builds an iframe-compatible HttpOnly session cookie header string.
 * Uses SameSite=None; Secure; Partitioned for HTTPS/iframe previews,
 * falling back to SameSite=Lax only on plain HTTP non-localhost origins.
 */
export function buildSessionCookieHeader(
  value: string,
  maxAgeSeconds: number,
  isSecureContext: boolean
): string {
  const parts = [
    `${ADMIN_SESSION_COOKIE}=${value}`,
    "Path=/",
    "HttpOnly",
    `Max-Age=${maxAgeSeconds}`,
  ];
  if (isSecureContext) {
    parts.push("Secure", "SameSite=None", "Partitioned");
  } else {
    parts.push("SameSite=Lax");
  }
  return parts.join("; ");
}

export function isSecureRequest(headers: Headers, protocol?: string): boolean {
  const forwardedProto = headers.get("x-forwarded-proto");
  if (forwardedProto) {
    return forwardedProto.split(",")[0]!.trim() === "https";
  }
  if (protocol) {
    return protocol === "https:";
  }
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "";
  return !host.startsWith("localhost") && !host.startsWith("127.0.0.1");
}

/**
 * Validates same-origin or custom header on cookie-authenticated mutations.
 */
export function isValidSameOriginRequest(headers: Headers): boolean {
  const requestedWith = headers.get("x-requested-with");
  const origin = headers.get("origin");
  if (!origin) {
    return requestedWith === "shalacheck";
  }

  let originHost: string;
  try {
    originHost = new URL(origin).host.toLowerCase();
  } catch {
    return false;
  }

  const forwardedHost = headers.get("x-forwarded-host")?.split(",")[0]?.trim().toLowerCase();
  const host = headers.get("host")?.trim().toLowerCase();
  const allowedHosts = new Set([forwardedHost, host].filter(Boolean));

  if (allowedHosts.has(originHost)) {
    return true;
  }

  return requestedWith === "shalacheck";
}
