import assert from "node:assert/strict";
import {
  ANALYTICS_EVENT_NAMES,
  CLIENT_ALLOWED_EVENTS,
  SERVER_ONLY_EVENTS,
  hasPotentialPii,
  sanitizeAnalyticsProps,
  validateAnalyticsEventPayload,
} from "../src/lib/analytics/events";
import {
  buildMetricsCsv,
  computeAdminMetricsSummary,
  computeReviewFunnel,
  escapeCsvCell,
  resolveMetricsDateRange,
} from "../src/lib/analytics/metrics";

// 1. Exact S14.1 event taxonomy
const expectedEvents = [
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
];
assert.deepEqual([...ANALYTICS_EVENT_NAMES], expectedEvents);
assert.equal(CLIENT_ALLOWED_EVENTS.length + SERVER_ONLY_EVENTS.length, expectedEvents.length);

// 2. Server-only events cannot be submitted by browser clients
for (const serverEvent of SERVER_ONLY_EVENTS) {
  const res = validateAnalyticsEventPayload(
    { name: serverEvent, props: {} },
    { clientOnly: true }
  );
  assert.equal(res.ok, false, `Expected ${serverEvent} to be rejected from client`);
  if (!res.ok) assert.equal(res.code, "FORBIDDEN_EVENT");
}

// 3. PII stripping and rejection
assert.equal(hasPotentialPii("parent@example.com"), true);
assert.equal(hasPotentialPii("+91 98765 43210"), true);
assert.equal(hasPotentialPii("st-xavier-anand"), false);

const sanitized = sanitizeAnalyticsProps("tab_view", {
  schoolSlug: "st-xavier-anand",
  tab: "fees",
  email: "parent@example.com",
  phone: "+919876543210",
  authorUid: "rev_12345",
  submitterPhoneHash: "abc123",
  ip: "127.0.0.1",
  message: "free text leaked",
  extraUnknownKey: "nope",
});
assert.deepEqual(sanitized.props, {
  schoolSlug: "st-xavier-anand",
  tab: "fees",
});
assert.ok(sanitized.rejectedKeys.includes("email"));
assert.ok(sanitized.rejectedKeys.includes("phone"));
assert.ok(sanitized.rejectedKeys.includes("authorUid"));
assert.ok(sanitized.rejectedKeys.includes("submitterPhoneHash"));
assert.ok(sanitized.rejectedKeys.includes("ip"));
assert.ok(sanitized.rejectedKeys.includes("message"));
assert.ok(sanitized.rejectedKeys.includes("extraUnknownKey"));

const piiSlug = sanitizeAnalyticsProps("compare_add", {
  schoolSlug: "test@example.com",
  source: "card",
});
assert.equal(piiSlug.props.schoolSlug, undefined);
assert.ok(piiSlug.rejectedKeys.includes("schoolSlug"));

const validClientPayload = validateAnalyticsEventPayload(
  {
    name: "compare_add",
    eventId: "cli:abc123:compare_add:card:st-xavier",
    props: { schoolSlug: "st-xavier", source: "card", selectionCount: 2 },
  },
  { clientOnly: true }
);
assert.equal(validClientPayload.ok, true);
if (validClientPayload.ok) {
  assert.equal(validClientPayload.event.name, "compare_add");
  assert.equal(validClientPayload.event.props.schoolSlug, "st-xavier");
}

const badEventId = validateAnalyticsEventPayload(
  { name: "tab_view", eventId: "../../etc/passwd", props: {} },
  { clientOnly: true }
);
assert.equal(badEventId.ok, false);

// 4. Date range resolution
const now = new Date("2027-01-15T12:00:00.000Z");
const range7 = resolveMetricsDateRange({ range: "7d" }, now);
assert.equal(range7.preset, "7d");
assert.equal(range7.label, "Last 7 days");
assert.equal(range7.weeksSpan, 1);

const rangeAll = resolveMetricsDateRange({ range: "all" }, now);
assert.equal(rangeAll.preset, "all");
assert.equal(rangeAll.fromIso, null);
assert.equal(rangeAll.toIso, null);

const rangeCustom = resolveMetricsDateRange(
  { range: "custom", from: "2027-01-10", to: "2027-01-01" },
  now
);
assert.equal(rangeCustom.fromDateInput, "2027-01-01");
assert.equal(rangeCustom.toDateInput, "2027-01-10");

// 5. S14.3 Review funnel & drop-off math
const funnel = computeReviewFunnel({
  otp_request: 100,
  otp_verify: 70,
  review_start: 63,
  review_submit: 42,
  review_publish: 28,
});
assert.equal(funnel.length, 5);
assert.equal(funnel[0]!.stepConversionPct, null);
assert.equal(funnel[0]!.overallConversionPct, 100);
assert.equal(funnel[1]!.stepConversionPct, 70);
assert.equal(funnel[1]!.dropOffCount, 30);
assert.equal(funnel[1]!.dropOffPct, 30);
assert.equal(funnel[2]!.stepConversionPct, 90);
assert.equal(funnel[2]!.dropOffCount, 7);
assert.equal(funnel[2]!.dropOffPct, 10);
assert.equal(funnel[3]!.stepConversionPct, 66.7);
assert.equal(funnel[3]!.dropOffCount, 21);
assert.equal(funnel[4]!.overallConversionPct, 28);

// Returning verified reviewer edge case (review_start > otp_verify)
const returningFunnel = computeReviewFunnel({
  otp_request: 10,
  otp_verify: 5,
  review_start: 8,
  review_submit: 4,
  review_publish: 3,
});
assert.equal(returningFunnel[2]!.dropOffCount, 0);
assert.equal(returningFunnel[2]!.dropOffPct, 0);
assert.ok(returningFunnel[2]!.note?.includes("returning verified"));

// Zero denominator safety
const emptyFunnel = computeReviewFunnel({});
assert.equal(emptyFunnel[0]!.overallConversionPct, 0);
assert.equal(emptyFunnel[4]!.stepConversionPct, 0);

// 6. S14.2 Admin metrics summary
const range14 = resolveMetricsDateRange(
  { range: "custom", from: "2027-01-01", to: "2027-01-14" },
  now
);
const summary = computeAdminMetricsSummary({
  range: range14,
  totalPublishedSchools: 20,
  schoolsWithFacts: 15,
  schoolsWithOfficialScore: 10,
  reviewsPending: 6,
  publishedReviewTimestamps: [
    "2027-01-02T10:00:00.000Z",
    "2027-01-03T10:00:00.000Z",
    "2027-01-09T10:00:00.000Z",
    "2027-01-12T10:00:00.000Z",
    "2026-12-01T10:00:00.000Z", // outside range
  ],
  flagsOpen: 3,
  staleSchools: 4,
  outdatedSchools: 1,
  events: [
    { name: "otp_request", createdAt: "2027-01-02T09:00:00.000Z" },
    { name: "otp_verify", createdAt: "2027-01-02T09:01:00.000Z" },
    { name: "review_start", createdAt: "2027-01-02T09:02:00.000Z" },
    { name: "review_submit", createdAt: "2027-01-02T09:05:00.000Z" },
    { name: "review_publish", createdAt: "2027-01-02T10:00:00.000Z" },
    { name: "compare_view", createdAt: "2027-01-04T10:00:00.000Z" },
    { name: "compare_add", createdAt: "2027-01-04T09:59:00.000Z" },
    { name: "compare_add", createdAt: "2027-01-05T09:59:00.000Z" },
    { name: "compare_view", createdAt: "2026-11-01T10:00:00.000Z" }, // outside range
  ],
});

assert.equal(summary.reviewsPending, 6);
assert.equal(summary.reviewsPublishedInRange, 4);
assert.equal(summary.publishedPerWeek, 2);
assert.equal(summary.pctSchoolsWithFacts, 75);
assert.equal(summary.pctSchoolsWithOfficialScore, 50);
assert.equal(summary.compareViews, 1);
assert.equal(summary.compareAdds, 2);
assert.equal(summary.compareUsageTotal, 3);
assert.equal(summary.flagsOpen, 3);
assert.equal(summary.staleSchools, 4);
assert.equal(summary.outdatedSchools, 1);
assert.equal(summary.totalEventsInRange, 8);
assert.ok(summary.weeklyPublished.length >= 2);

// 7. CSV escaping & formula injection protection
assert.equal(escapeCsvCell("=CMD|' /C calc'!A0"), "'=CMD|' /C calc'!A0");
assert.equal(escapeCsvCell("+1+1"), "'+1+1");
assert.equal(escapeCsvCell("-5"), "'-5");
assert.equal(escapeCsvCell("@SUM(A1)"), "'@SUM(A1)");
assert.equal(escapeCsvCell('hello, "world"'), '"hello, ""world"""');

const csv = buildMetricsCsv(summary);
assert.ok(csv.includes("kpi,reviews_pending,6,current_snapshot"));
assert.ok(csv.includes("kpi,published_per_week,2,avg_per_week"));
assert.ok(csv.includes("kpi,schools_with_facts_pct,75,15 of 20"));
assert.ok(csv.includes("funnel,otp_request,1,"));
assert.ok(csv.includes("funnel,review_publish,1,"));
assert.ok(csv.includes("event,compare_add,2,"));

console.log("analytics-metrics.test.ts: ALL ASSERTIONS PASSED");
