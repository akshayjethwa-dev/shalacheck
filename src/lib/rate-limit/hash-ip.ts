// src/lib/rate-limit/hash-ip.ts
import "server-only";
import { createHmac } from "node:crypto";

/**
 * Produces a keyed HMAC-SHA256 of the IP. The raw IP never touches
 * Firestore — only the hash is stored. Reversing it requires the
 * RATE_LIMIT_HASH_SECRET pepper, which lives server-side only.
 */
export function hashIp(ip: string): string {
  const secret = process.env.RATE_LIMIT_HASH_SECRET;
  if (!secret) {
    throw new Error(
      "RATE_LIMIT_HASH_SECRET is not set — cannot hash client IP",
    );
  }
  return createHmac("sha256", secret).update(ip).digest("hex");
}