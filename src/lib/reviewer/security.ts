import "server-only";
import {
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from "node:crypto";
import {
  OTP_IP_RATE_LIMIT_MAX,
  OTP_PHONE_RATE_LIMIT_MAX,
  OTP_RATE_LIMIT_WINDOW_MS,
  REVIEWER_SESSION_COOKIE,
} from "@/lib/reviewer/constants";
import { consumeRateLimit } from "@/lib/rate-limit/firestore-rate-limit";

const runtimeFallbackSecret = randomBytes(32).toString("hex");

function getPhoneHashSecret(): string {
  const secret =
    process.env.PHONE_HASH_SECRET?.trim() ||
    process.env.RATE_LIMIT_HASH_SECRET?.trim() ||
    process.env.RATE_LIMIT_SALT?.trim();

  if (secret) return secret;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "PHONE_HASH_SECRET (or RATE_LIMIT_HASH_SECRET / RATE_LIMIT_SALT) is not set."
    );
  }

  return runtimeFallbackSecret;
}

/**
 * Computes a keyed HMAC-SHA256 hash (`submitterPhoneHash`) of an E.164 Indian phone number.
 * Raw phone numbers are never persisted in Firestore or exposed publicly.
 */
export function hashReviewerPhone(e164Phone: string): string {
  const secret = getPhoneHashSecret();
  return createHmac("sha256", secret)
    .update(`phone:${e164Phone.trim()}`)
    .digest("hex");
}

/**
 * Computes a keyed HMAC-SHA256 hash of a client IP for OTP IP rate limiting.
 */
export function hashOtpClientIp(ip: string): string {
  const secret = getPhoneHashSecret();
  return createHmac("sha256", secret)
    .update(`otp-ip:${ip.trim() || "unknown"}`)
    .digest("hex");
}

export function generateOtpCode(): string {
  return randomInt(100000, 1000000).toString();
}

export function hashOtpCode(challengeId: string, otp: string): string {
  const secret = getPhoneHashSecret();
  return createHmac("sha256", secret)
    .update(`otp:${challengeId}:${otp.trim()}`)
    .digest("hex");
}

export function verifyOtpHash(
  challengeId: string,
  otp: string,
  expectedHashHex: string
): boolean {
  const actualHex = hashOtpCode(challengeId, otp);
  const actualBuf = Buffer.from(actualHex, "hex");
  const expectedBuf = Buffer.from(expectedHashHex, "hex");
  if (actualBuf.length === 0 || actualBuf.length !== expectedBuf.length) {
    return false;
  }
  return timingSafeEqual(actualBuf, expectedBuf);
}

export function generateSessionToken(): string {
  return randomBytes(32).toString("base64url");
}

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export function generateChallengeId(): string {
  return randomBytes(24).toString("base64url");
}

export function generateReviewerId(): string {
  return `rev_${randomBytes(6).toString("hex")}`;
}

/**
 * Builds an iframe-compatible HttpOnly cookie header for the 30-day reviewer session.
 */
export function buildReviewerSessionCookieHeader(
  value: string,
  maxAgeSeconds: number,
  isSecureContext: boolean
): string {
  const parts = [
    `${REVIEWER_SESSION_COOKIE}=${value}`,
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

export async function consumeOtpIpRateLimit(ipHash: string): Promise<{
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}> {
  const result = await consumeRateLimit({
    key: `otp_ip_${ipHash}`,
    maxRequests: OTP_IP_RATE_LIMIT_MAX,
    windowMs: OTP_RATE_LIMIT_WINDOW_MS,
  });
  return {
    allowed: result.allowed,
    remaining: result.remaining,
    retryAfterSeconds: result.retryAfterMs
      ? Math.max(1, Math.ceil(result.retryAfterMs / 1000))
      : 0,
  };
}

export async function consumeOtpPhoneRateLimit(phoneHash: string): Promise<{
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}> {
  const result = await consumeRateLimit({
    key: `otp_phone_${phoneHash}`,
    maxRequests: OTP_PHONE_RATE_LIMIT_MAX,
    windowMs: OTP_RATE_LIMIT_WINDOW_MS,
  });
  return {
    allowed: result.allowed,
    remaining: result.remaining,
    retryAfterSeconds: result.retryAfterMs
      ? Math.max(1, Math.ceil(result.retryAfterMs / 1000))
      : 0,
  };
}
