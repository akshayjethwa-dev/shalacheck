import { NextResponse } from "next/server";
import { isValidSameOriginRequest } from "@/lib/auth/constants";
import { validateAnalyticsEventPayload } from "@/lib/analytics/events";
import { recordAnalyticsEvent } from "@/lib/analytics/server";
import { extractRequestIp } from "@/lib/claims/security";
import { hashIp } from "@/lib/rate-limit/hash-ip";
import { consumeRateLimit } from "@/lib/rate-limit/firestore-rate-limit";

const MAX_PAYLOAD_BYTES = 2048;
const MAX_EVENTS_PER_MINUTE = 120;

export async function POST(req: Request) {
  if (!isValidSameOriginRequest(req.headers)) {
    return NextResponse.json(
      { ok: false, error: "Invalid request origin." },
      { status: 403 }
    );
  }

  const rawText = await req.text().catch(() => "");
  if (!rawText || Buffer.byteLength(rawText, "utf8") > MAX_PAYLOAD_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Invalid event payload size." },
      { status: 400 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = JSON.parse(rawText);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const validated = validateAnalyticsEventPayload(rawBody, {
    clientOnly: true,
  });
  if (!validated.ok) {
    const status = validated.code === "FORBIDDEN_EVENT" ? 403 : 400;
    return NextResponse.json(
      { ok: false, code: validated.code, error: validated.error },
      { status }
    );
  }

  // Rate limit by hashed IP when configured — raw IP is never stored.
  try {
    const clientIp = extractRequestIp(req.headers);
    const ipHash = hashIp(clientIp);
    const rl = await consumeRateLimit({
      key: `analytics_${ipHash}`,
      maxRequests: MAX_EVENTS_PER_MINUTE,
      windowMs: 60_000,
    });
    if (!rl.allowed) {
      return NextResponse.json(
        { ok: false, error: "Rate limit exceeded." },
        { status: 429 }
      );
    }
  } catch {
    // Allow graceful operation when RATE_LIMIT_HASH_SECRET is unset in local preview.
  }

  const result = await recordAnalyticsEvent({
    name: validated.event.name,
    props: validated.event.props,
    eventId: validated.event.eventId,
    source: "client",
  });

  if (!result.ok) {
    console.error(
      `[ShalaCheck][analytics] Failed to persist event "${validated.event.name}"`
    );
  }

  return NextResponse.json(
    { ok: true, id: result.id ?? null, deduplicated: Boolean(result.deduplicated) },
    { status: 202, headers: { "Cache-Control": "no-store" } }
  );
}
