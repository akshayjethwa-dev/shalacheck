import { z } from "zod";

/**
 * S14.1 Canonical event taxonomy for ShalaCheck.
 * All event payloads pass strict per-event allowlisting and PII guards.
 */
export const ANALYTICS_EVENT_NAMES = [
  "tab_view",
  "review_start",
  "otp_request",
  "otp_verify",
  "review_submit",
  "review_publish",
  "compare_add",
  "compare_view",
  "fit_used",
  "flag_incorrect",
  "claim_click",
] as const;

export type AnalyticsEventName = (typeof ANALYTICS_EVENT_NAMES)[number];

/**
 * Events permitted from browser clients via `POST /api/analytics/event`.
 * Sensitive funnel and mutation events are written exclusively server-side
 * so metrics cannot be spoofed.
 */
export const CLIENT_ALLOWED_EVENTS = [
  "tab_view",
  "review_start",
  "compare_add",
  "compare_view",
  "fit_used",
  "claim_click",
] as const;

export type ClientAnalyticsEventName = (typeof CLIENT_ALLOWED_EVENTS)[number];

export const SERVER_ONLY_EVENTS = [
  "otp_request",
  "otp_verify",
  "review_submit",
  "review_publish",
  "flag_incorrect",
] as const;

export type ServerOnlyAnalyticsEventName = (typeof SERVER_ONLY_EVENTS)[number];

const CLIENT_ALLOWED_SET = new Set<string>(CLIENT_ALLOWED_EVENTS);
const ALL_EVENTS_SET = new Set<string>(ANALYTICS_EVENT_NAMES);

export function isAnalyticsEventName(value: string): value is AnalyticsEventName {
  return ALL_EVENTS_SET.has(value);
}

export function isClientAllowedEvent(
  value: string
): value is ClientAnalyticsEventName {
  return CLIENT_ALLOWED_SET.has(value);
}

/**
 * Keys that must NEVER appear in any analytics event payload.
 */
export const FORBIDDEN_PII_KEYS = new Set<string>([
  "email",
  "contactemail",
  "contact",
  "phone",
  "mobile",
  "phonenumber",
  "name",
  "fullname",
  "claimantname",
  "reviewername",
  "address",
  "streetaddress",
  "ip",
  "ipaddress",
  "iphash",
  "submitteriphash",
  "uid",
  "authoruid",
  "reviewerid",
  "actoruid",
  "actoremail",
  "submitterphonehash",
  "phonehash",
  "cookie",
  "token",
  "otp",
  "password",
  "secret",
  "message",
  "text",
  "workswell",
  "couldbebetter",
  "response",
  "schoolresponse",
  "note",
  "useragent",
  "lat",
  "lng",
  "latitude",
  "longitude",
]);

const EMAIL_PATTERN = /[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i;
const PHONE_PATTERN = /(?:\+?\d[\s-]?){7,15}/;
const SAFE_SLUG_PATTERN = /^[a-z0-9-]{1,100}$/;
const SAFE_DEDUPE_ID_PATTERN = /^[a-zA-Z0-9:_-]{1,120}$/;

export function hasPotentialPii(value: unknown): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  if (EMAIL_PATTERN.test(trimmed)) return true;
  if (PHONE_PATTERN.test(trimmed)) return true;
  return false;
}

export type AnalyticsPrimitive = string | number | boolean;
export type AnalyticsEventProps = Record<string, AnalyticsPrimitive>;

const SLUG_PROP_SCHEMA = z
  .string()
  .trim()
  .toLowerCase()
  .regex(SAFE_SLUG_PATTERN);

const TAB_VALUES = [
  "overview",
  "fees",
  "facts",
  "parent-experience",
  "compare",
] as const;

const ROLE_VALUES = ["parent", "student", "alumni", "teacher"] as const;

const CLASS_BAND_VALUES = [
  "pre_primary",
  "primary",
  "middle",
  "secondary",
  "sr_secondary",
] as const;

const SECTION_VALUES = [
  "overview",
  "fees",
  "facts",
  "parent-experience",
  "compare",
  "other",
] as const;

const EVENT_PROP_SCHEMAS: Record<
  AnalyticsEventName,
  z.ZodObject<z.ZodRawShape>
> = {
  tab_view: z.object({
    schoolSlug: SLUG_PROP_SCHEMA.optional(),
    tab: z.enum(TAB_VALUES).optional(),
  }),
  review_start: z.object({
    schoolSlug: SLUG_PROP_SCHEMA.optional(),
    isEdit: z.boolean().optional(),
  }),
  otp_request: z.object({
    outcome: z.enum(["sent", "failed"]).optional(),
  }),
  otp_verify: z.object({
    isExistingAccount: z.boolean().optional(),
  }),
  review_submit: z.object({
    schoolSlug: SLUG_PROP_SCHEMA.optional(),
    role: z.enum(ROLE_VALUES).optional(),
    classBand: z.enum(CLASS_BAND_VALUES).optional(),
    decision: z.enum(["manual_review", "reject"]).optional(),
  }),
  review_publish: z.object({
    schoolSlug: SLUG_PROP_SCHEMA.optional(),
  }),
  compare_add: z.object({
    schoolSlug: SLUG_PROP_SCHEMA.optional(),
    source: z.enum(["card", "page", "compare_tool"]).optional(),
    selectionCount: z.number().int().min(1).max(4).optional(),
  }),
  compare_view: z.object({
    compareType: z.enum(["user", "curated"]).optional(),
    schoolCount: z.number().int().min(1).max(20).optional(),
    curatedSlug: SLUG_PROP_SCHEMA.optional(),
  }),
  fit_used: z.object({
    action: z
      .enum(["weight_change", "filter_change", "reset", "location", "copy_link"])
      .optional(),
    activeWeights: z.number().int().min(0).max(6).optional(),
    hasFilters: z.boolean().optional(),
  }),
  flag_incorrect: z.object({
    schoolSlug: SLUG_PROP_SCHEMA.optional(),
    section: z.enum(SECTION_VALUES).optional(),
    hasEvidence: z.boolean().optional(),
  }),
  claim_click: z.object({
    schoolSlug: SLUG_PROP_SCHEMA.optional(),
    source: z
      .enum(["profile_banner", "fees_empty", "facts_empty", "header", "footer", "directory"])
      .optional(),
  }),
};

/**
 * Strips any unknown/forbidden keys and rejects values containing PII patterns.
 * Returns a strictly allowlisted flat primitive record.
 */
export function sanitizeAnalyticsProps(
  name: AnalyticsEventName,
  rawProps: unknown
): { props: AnalyticsEventProps; rejectedKeys: string[] } {
  const rejectedKeys: string[] = [];
  if (!rawProps || typeof rawProps !== "object" || Array.isArray(rawProps)) {
    return { props: {}, rejectedKeys };
  }

  const schema = EVENT_PROP_SCHEMAS[name];
  const allowedShapeKeys = new Set(Object.keys(schema.shape));
  const candidate: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(rawProps as Record<string, unknown>)) {
    const normalizedKey = key.trim().toLowerCase();
    if (
      FORBIDDEN_PII_KEYS.has(normalizedKey) ||
      !allowedShapeKeys.has(key)
    ) {
      rejectedKeys.push(key);
      continue;
    }
    if (value === undefined || value === null) continue;
    if (typeof value === "string" && hasPotentialPii(value)) {
      rejectedKeys.push(key);
      continue;
    }
    candidate[key] = value;
  }

  const parsed = schema.safeParse(candidate);
  if (!parsed.success) {
    return {
      props: {},
      rejectedKeys: [
        ...rejectedKeys,
        ...Object.keys(candidate),
      ],
    };
  }

  const clean: AnalyticsEventProps = {};
  for (const [key, value] of Object.entries(parsed.data)) {
    if (
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      clean[key] = value;
    }
  }

  return { props: clean, rejectedKeys };
}

export interface ValidatedAnalyticsEvent {
  name: AnalyticsEventName;
  props: AnalyticsEventProps;
  eventId?: string;
}

export function validateAnalyticsEventPayload(
  rawBody: unknown,
  options?: { clientOnly?: boolean }
):
  | { ok: true; event: ValidatedAnalyticsEvent; rejectedKeys: string[] }
  | { ok: false; code: "INVALID_EVENT" | "FORBIDDEN_EVENT" | "INVALID_PAYLOAD"; error: string } {
  if (!rawBody || typeof rawBody !== "object" || Array.isArray(rawBody)) {
    return {
      ok: false,
      code: "INVALID_PAYLOAD",
      error: "Event payload must be a JSON object.",
    };
  }

  const body = rawBody as Record<string, unknown>;
  const rawName = typeof body.name === "string" ? body.name.trim() : "";

  if (!isAnalyticsEventName(rawName)) {
    return {
      ok: false,
      code: "INVALID_EVENT",
      error: "Unknown analytics event name.",
    };
  }

  if (options?.clientOnly && !isClientAllowedEvent(rawName)) {
    return {
      ok: false,
      code: "FORBIDDEN_EVENT",
      error: "This event can only be recorded by the server.",
    };
  }

  let eventId: string | undefined;
  if (typeof body.eventId === "string" && body.eventId.trim()) {
    const trimmedId = body.eventId.trim();
    if (!SAFE_DEDUPE_ID_PATTERN.test(trimmedId)) {
      return {
        ok: false,
        code: "INVALID_PAYLOAD",
        error: "Invalid event identifier.",
      };
    }
    eventId = trimmedId;
  }

  const { props, rejectedKeys } = sanitizeAnalyticsProps(rawName, body.props);

  return {
    ok: true,
    event: {
      name: rawName,
      props,
      ...(eventId ? { eventId } : {}),
    },
    rejectedKeys,
  };
}
