// src/lib/rate-limit/firestore-rate-limit.ts
import "server-only";
import { db } from "@/lib/firebase/admin";
import { FieldValue, Timestamp } from "firebase-admin/firestore";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterMs?: number;
}

/**
 * Fixed-window rate limiter backed by a Firestore document per key.
 *
 * Uses a transaction so concurrent requests across App Hosting instances
 * cannot both read the same count and both increment — the counter is
 * atomic. An in-memory Map would reset on cold start and shard per
 * instance, producing an effective limit of maxRequests × instances.
 */
export async function consumeRateLimit(params: {
  key: string;
  maxRequests: number;
  windowMs: number;
}): Promise<RateLimitResult> {
  const { key, maxRequests, windowMs } = params;
  const ref = db.collection("rateLimits").doc(key);

  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    const now = Date.now();

    let count = 1;
    let windowStart = now;

    if (snap.exists) {
      const data = snap.data() as {
        count: number;
        windowStart: Timestamp;
      };
      const startMs = data.windowStart.toMillis();

      if (now - startMs < windowMs) {
        if (data.count >= maxRequests) {
          return {
            allowed: false,
            remaining: 0,
            retryAfterMs: windowMs - (now - startMs),
          };
        }
        count = data.count + 1;
        windowStart = startMs;
      }
    }

    tx.set(ref, {
      count,
      windowStart: Timestamp.fromMillis(windowStart),
      expiresAt: Timestamp.fromMillis(windowStart + windowMs),
      updatedAt: FieldValue.serverTimestamp(),
    });

    return {
      allowed: true,
      remaining: maxRequests - count,
    };
  });
}