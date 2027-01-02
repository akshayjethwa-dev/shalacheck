"use client";

import type {
  AnalyticsEventProps,
  ClientAnalyticsEventName,
} from "./events";

const firedDedupeKeys = new Set<string>();
let pageSessionNonce: string | null = null;

function getPageSessionNonce(): string {
  if (pageSessionNonce) return pageSessionNonce;
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    pageSessionNonce = crypto.randomUUID().replace(/-/g, "").slice(0, 16);
  } else {
    pageSessionNonce = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
  }
  return pageSessionNonce;
}

export interface TrackEventOptions {
  /** Ensures the same action fires at most once per page session (e.g., StrictMode double-mount). */
  dedupeKey?: string;
}

/**
 * Fires a PII-free client analytics event once per action.
 * Never throws or blocks user interactions; failures are logged to console.error.
 */
export function trackAnalyticsEvent(
  name: ClientAnalyticsEventName,
  props?: AnalyticsEventProps,
  options?: TrackEventOptions
): void {
  if (typeof window === "undefined") return;

  const dedupeKey = options?.dedupeKey?.trim();
  if (dedupeKey) {
    if (firedDedupeKeys.has(dedupeKey)) return;
    firedDedupeKeys.add(dedupeKey);
  }

  const eventId = dedupeKey
    ? `cli:${getPageSessionNonce()}:${dedupeKey}`.replace(/[^a-zA-Z0-9:_-]/g, "_").slice(0, 120)
    : undefined;

  const body = JSON.stringify({
    name,
    props: props ?? {},
    ...(eventId ? { eventId } : {}),
  });

  void fetch("/api/analytics/event", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Requested-With": "shalacheck",
    },
    body,
    keepalive: true,
  })
    .then((res) => {
      if (!res.ok) {
        console.error(
          `[ShalaCheck][analytics] Event "${name}" failed with status ${res.status}`
        );
      }
    })
    .catch((err) => {
      console.error(
        `[ShalaCheck][analytics] Network error sending event "${name}":`,
        err
      );
    });
}
