// src/lib/rate-limit/client-ip.ts
import "server-only";
import { headers } from "next/headers";

/**
 * Returns the real client IP, or null if it cannot be determined.
 *
 * Trust model:
 *  - On Firebase App Hosting, x-fah-client-ip is injected by the platform
 *    proxy and is the reliable source. Trust it ONLY when FIREBASE_CONFIG
 *    is present — that env var is injected by the Firebase runtime and
 *    cannot be spoofed by a client.
 *  - Outside Firebase (local dev), fall back to the first entry in
 *    x-forwarded-for. This is spoofable, so it is dev-only.
 */
export async function getClientIp(): Promise<string | null> {
  const h = await headers();

  const isFirebase = Boolean(process.env.FIREBASE_CONFIG);
  if (isFirebase) {
    const fahIp = h.get("x-fah-client-ip");
    if (fahIp) return fahIp.trim();
  }

  if (process.env.NODE_ENV !== "production") {
    const xff = h.get("x-forwarded-for");
    if (xff) {
      const first = xff.split(",")[0]?.trim();
      if (first) return first;
    }
  }

  return null;
}