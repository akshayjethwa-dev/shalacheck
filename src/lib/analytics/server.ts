import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import {
  sanitizeAnalyticsProps,
  type AnalyticsEventName,
  type AnalyticsEventProps,
} from "./events";

export interface RecordAnalyticsEventInput {
  name: AnalyticsEventName;
  props?: AnalyticsEventProps;
  /** Optional deterministic idempotency key so retries never duplicate the action. */
  eventId?: string;
  source?: "client" | "server";
}

function toSafeDocId(eventId: string): string {
  return eventId.replace(/[^a-zA-Z0-9:_-]/g, "_").slice(0, 120);
}

/**
 * Records a single PII-free analytics event to Firestore `analyticsEvents`.
 * Never throws into user-facing flows — failures are logged explicitly.
 */
export async function recordAnalyticsEvent(
  input: RecordAnalyticsEventInput
): Promise<{ ok: boolean; id?: string; deduplicated?: boolean }> {
  const { props, rejectedKeys } = sanitizeAnalyticsProps(
    input.name,
    input.props ?? {}
  );

  if (rejectedKeys.length > 0) {
    console.warn(
      `[ShalaCheck][analytics] Stripped disallowed/PII keys from "${input.name}":`,
      rejectedKeys.join(", ")
    );
  }

  if (!db) {
    return { ok: false };
  }

  const nowIso = new Date().toISOString();
  const docRef = input.eventId
    ? db.collection("analyticsEvents").doc(toSafeDocId(input.eventId))
    : db.collection("analyticsEvents").doc();

  const payload = {
    name: input.name,
    source: input.source ?? "server",
    props,
    createdAt: nowIso,
    createdAtServer: FieldValue.serverTimestamp(),
  };

  try {
    if (input.eventId) {
      await docRef.create(payload);
    } else {
      await docRef.set(payload);
    }
    return { ok: true, id: docRef.id };
  } catch (err) {
    const code = (err as { code?: number | string })?.code;
    if (input.eventId && (code === 6 || code === "already-exists")) {
      return { ok: true, id: docRef.id, deduplicated: true };
    }
    console.error(
      `[ShalaCheck][analytics] Failed to record event "${input.name}":`,
      err
    );
    return { ok: false };
  }
}
