// src/lib/claims/security.ts
import "server-only";
import crypto from "crypto";
import { db } from "@/lib/firebase/admin";

const CLAIM_RATE_LIMIT_MAX = 5;
const CLAIM_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000; // 1 hour

// Used only as a dev fallback when RATE_LIMIT_SALT is not set. In production,
// the salt MUST come from the environment so all instances hash the same IP
// to the same value.
const runtimeSalt = crypto.randomBytes(32).toString("hex");
const memoryBuckets = new Map<string, number[]>();

function getRateLimitSalt(): string {
  const envSalt = process.env.RATE_LIMIT_SALT?.trim();
  if (envSalt) return envSalt;

  if (process.env.NODE_ENV === "production") {
    throw new Error(
      "RATE_LIMIT_SALT is not set. Without a shared salt, rate limiting " +
        "breaks across App Hosting instances (each instance would hash the " +
        "same IP to a different value). Set RATE_LIMIT_SALT in your " +
        "environment before deploying.",
    );
  }

  console.warn(
    "[ShalaCheck] RATE_LIMIT_SALT is not set — using a per-process random " +
      "salt. Acceptable for local dev only. Rate limiting will not work " +
      "correctly across restarts or instances.",
  );
  return runtimeSalt;
}

export function hashClientIp(ip: string): string {
  const salt = getRateLimitSalt();
  return crypto
    .createHmac("sha256", salt)
    .update(ip.trim() || "unknown")
    .digest("hex");
}

/**
 * Returns the client IP, or "unknown" if it cannot be determined.
 *
 * Trust order:
 *  1. On Firebase App Hosting (detected via FIREBASE_CONFIG env var), the
 *     platform proxy sets `x-fah-client-ip` after the client request — a
 *     client cannot spoof it. Trust it first.
 *  2. Outside Firebase, `x-forwarded-for` is client-controllable and can
 *     be spoofed. Use it only in development (local proxy / dev tools).
 *  3. `x-real-ip` is set by some proxies — trust it as a lower-priority
 *     fallback so a dev with Nginx in front still gets a real IP.
 */
export function extractRequestIp(headers: Headers): string {
  const isFirebase = Boolean(process.env.FIREBASE_CONFIG);
  if (isFirebase) {
    const fahIp = headers.get("x-fah-client-ip")?.trim();
    if (fahIp) return fahIp;
  }

  if (process.env.NODE_ENV !== "production") {
    const forwarded = headers.get("x-forwarded-for");
    if (forwarded) {
      const first = forwarded.split(",")[0]?.trim();
      if (first) return first;
    }
  }

  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) return realIp;

  return "unknown";
}

export function generateClaimReferenceId(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let code = "";
  for (let i = 0; i < bytes.length; i++) {
    code += alphabet[bytes[i]! % alphabet.length];
  }
  return `CLM-${code}`;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

/**
 * Enforces 5 claim submissions per hour per IP hash.
 * Uses Firestore transactionally when configured, with an in-memory fallback.
 */
export async function checkAndConsumeClaimRateLimit(
  ipHash: string
): Promise<RateLimitResult> {
  const now = Date.now();
  const windowStart = now - CLAIM_RATE_LIMIT_WINDOW_MS;

  if (db) {
    const ref = db.collection("claimRateLimits").doc(ipHash);
    try {
      return await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref);
        const existing = Array.isArray(snap.data()?.timestamps)
          ? (snap.data()!.timestamps as unknown[]).filter(
              (t): t is number => typeof t === "number" && t > windowStart
            )
          : [];

        if (existing.length >= CLAIM_RATE_LIMIT_MAX) {
          const oldest = Math.min(...existing);
          const retryAfterSeconds = Math.max(
            1,
            Math.ceil((oldest + CLAIM_RATE_LIMIT_WINDOW_MS - now) / 1000)
          );
          return { allowed: false, remaining: 0, retryAfterSeconds };
        }

        const updated = [...existing, now];
        tx.set(ref, {
          timestamps: updated,
          updatedAt: new Date(now).toISOString(),
        });
        return {
          allowed: true,
          remaining: Math.max(0, CLAIM_RATE_LIMIT_MAX - updated.length),
          retryAfterSeconds: 0,
        };
      });
    } catch (err) {
      console.warn(
        "[ShalaCheck] Firestore rate-limit check failed, using memory fallback:",
        err
      );
    }
  }

  const prev = (memoryBuckets.get(ipHash) ?? []).filter((t) => t > windowStart);
  if (prev.length >= CLAIM_RATE_LIMIT_MAX) {
    const oldest = Math.min(...prev);
    return {
      allowed: false,
      remaining: 0,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((oldest + CLAIM_RATE_LIMIT_WINDOW_MS - now) / 1000)
      ),
    };
  }
  prev.push(now);
  memoryBuckets.set(ipHash, prev);
  return {
    allowed: true,
    remaining: Math.max(0, CLAIM_RATE_LIMIT_MAX - prev.length),
    retryAfterSeconds: 0,
  };
}

export interface RecaptchaVerifyResult {
  ok: boolean;
  score?: number;
  bypassed?: boolean;
  error?: string;
}

/**
 * Verifies a reCAPTCHA v3 token against Google's siteverify endpoint.
 * When RECAPTCHA_SECRET_KEY is not configured (e.g. local preview), allows
 * submission while flagging bypassed: true.
 */
export async function verifyRecaptchaV3(
  token: string | undefined,
  expectedAction: string,
  minScore = 0.5
): Promise<RecaptchaVerifyResult> {
  const secret = process.env.RECAPTCHA_SECRET_KEY?.trim();
  if (!secret) {
    return { ok: true, bypassed: true };
  }

  if (!token || !token.trim()) {
    return {
      ok: false,
      error: "Verification token missing. Please refresh and try again.",
    };
  }

  try {
    const body = new URLSearchParams({
      secret,
      response: token.trim(),
    });
    const res = await fetch(
      "https://www.google.com/recaptcha/api/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body,
        cache: "no-store",
      }
    );

    if (!res.ok) {
      return {
        ok: false,
        error: "Could not verify security check. Please try again.",
      };
    }

    const data = (await res.json()) as {
      success?: boolean;
      score?: number;
      action?: string;
    };

    if (!data.success) {
      return {
        ok: false,
        error: "Security verification failed. Please retry.",
      };
    }
    if (data.action && data.action !== expectedAction) {
      return { ok: false, error: "Security verification action mismatch." };
    }
    const score = typeof data.score === "number" ? data.score : 0;
    if (score < minScore) {
      return {
        ok: false,
        score,
        error: "Submission could not pass automated abuse verification.",
      };
    }

    return { ok: true, score };
  } catch (err) {
    console.warn("[ShalaCheck] reCAPTCHA verification error:", err);
    return {
      ok: false,
      error: "Security check temporarily unavailable. Please retry.",
    };
  }
}

/**
 * Verifies file magic bytes match the declared PDF/PNG/JPEG/WebP type.
 */
export function verifyDocumentMagicBytes(
  buffer: Uint8Array,
  mimeType: string
): boolean {
  if (buffer.length < 4) return false;

  if (mimeType === "application/pdf") {
    return (
      buffer[0] === 0x25 && // %
      buffer[1] === 0x50 && // P
      buffer[2] === 0x44 && // D
      buffer[3] === 0x46 // F
    );
  }
  if (mimeType === "image/png") {
    return (
      buffer.length >= 8 &&
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === "image/jpeg") {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === "image/webp") {
    return (
      buffer.length >= 12 &&
      buffer[0] === 0x52 && // R
      buffer[1] === 0x49 && // I
      buffer[2] === 0x46 && // F
      buffer[3] === 0x46 && // F
      buffer[8] === 0x57 && // W
      buffer[9] === 0x45 && // E
      buffer[10] === 0x42 && // B
      buffer[11] === 0x50 // P
    );
  }
  return false;
}