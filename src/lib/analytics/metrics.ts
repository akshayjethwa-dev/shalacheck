import {
  ANALYTICS_EVENT_NAMES,
  type AnalyticsEventName,
} from "./events";

export type MetricsRangePreset = "7d" | "30d" | "90d" | "all" | "custom";

export interface MetricsDateRange {
  preset: MetricsRangePreset;
  fromIso: string | null;
  toIso: string | null;
  fromDateInput: string;
  toDateInput: string;
  label: string;
  weeksSpan: number;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

function toDateInput(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function parseStartOfUtcDay(dateStr: string): Date | null {
  if (!ISO_DATE_RE.test(dateStr)) return null;
  const d = new Date(`${dateStr}T00:00:00.000Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

function parseEndOfUtcDay(dateStr: string): Date | null {
  if (!ISO_DATE_RE.test(dateStr)) return null;
  const d = new Date(`${dateStr}T23:59:59.999Z`);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function resolveMetricsDateRange(
  params: { range?: string; from?: string; to?: string },
  now: Date = new Date()
): MetricsDateRange {
  const rawRange = (params.range ?? "").trim().toLowerCase();
  const rawFrom = (params.from ?? "").trim();
  const rawTo = (params.to ?? "").trim();

  if (rawRange === "all") {
    return {
      preset: "all",
      fromIso: null,
      toIso: null,
      fromDateInput: "",
      toDateInput: toDateInput(now),
      label: "All time",
      weeksSpan: 4,
    };
  }

  const customFrom = parseStartOfUtcDay(rawFrom);
  const customTo = parseEndOfUtcDay(rawTo);
  if (rawRange === "custom" || (customFrom && customTo)) {
    const start = customFrom ?? new Date(now.getTime() - 29 * DAY_MS);
    const end = customTo ?? now;
    const orderedStart = start.getTime() <= end.getTime() ? start : end;
    const orderedEnd = start.getTime() <= end.getTime() ? end : start;
    const days = Math.max(
      1,
      Math.ceil((orderedEnd.getTime() - orderedStart.getTime() + 1) / DAY_MS)
    );
    return {
      preset: "custom",
      fromIso: orderedStart.toISOString(),
      toIso: orderedEnd.toISOString(),
      fromDateInput: toDateInput(orderedStart),
      toDateInput: toDateInput(orderedEnd),
      label: `${toDateInput(orderedStart)} to ${toDateInput(orderedEnd)}`,
      weeksSpan: Math.max(1, days / 7),
    };
  }

  const days = rawRange === "7d" ? 7 : rawRange === "90d" ? 90 : 30;
  const preset: MetricsRangePreset =
    rawRange === "7d" ? "7d" : rawRange === "90d" ? "90d" : "30d";
  const end = parseEndOfUtcDay(toDateInput(now)) ?? now;
  const start = new Date(end.getTime() - days * DAY_MS + 1);
  const startDay = parseStartOfUtcDay(toDateInput(start)) ?? start;

  return {
    preset,
    fromIso: startDay.toISOString(),
    toIso: end.toISOString(),
    fromDateInput: toDateInput(startDay),
    toDateInput: toDateInput(end),
    label: `Last ${days} days`,
    weeksSpan: Math.max(1, days / 7),
  };
}

export function isWithinDateRange(
  isoTimestamp: string | null | undefined,
  range: MetricsDateRange
): boolean {
  if (!isoTimestamp) return range.preset === "all";
  const ms = Date.parse(isoTimestamp);
  if (!Number.isFinite(ms)) return false;
  if (range.fromIso) {
    const fromMs = Date.parse(range.fromIso);
    if (Number.isFinite(fromMs) && ms < fromMs) return false;
  }
  if (range.toIso) {
    const toMs = Date.parse(range.toIso);
    if (Number.isFinite(toMs) && ms > toMs) return false;
  }
  return true;
}

export interface ReviewFunnelStep {
  event:
    | "otp_request"
    | "otp_verify"
    | "review_start"
    | "review_submit"
    | "review_publish";
  label: string;
  count: number;
  stepConversionPct: number | null;
  overallConversionPct: number;
  dropOffCount: number;
  dropOffPct: number;
  note?: string;
}

const FUNNEL_ORDER: ReadonlyArray<{
  event: ReviewFunnelStep["event"];
  label: string;
}> = [
  { event: "otp_request", label: "OTP requested" },
  { event: "otp_verify", label: "OTP verified" },
  { event: "review_start", label: "Review started" },
  { event: "review_submit", label: "Review submitted" },
  { event: "review_publish", label: "Review published" },
];

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

export function computeReviewFunnel(
  eventCounts: Partial<Record<AnalyticsEventName, number>>
): ReviewFunnelStep[] {
  const firstCount = Math.max(0, eventCounts.otp_request ?? 0);

  return FUNNEL_ORDER.map((def, idx) => {
    const count = Math.max(0, eventCounts[def.event] ?? 0);
    const overallConversionPct =
      firstCount > 0 ? round1((count / firstCount) * 100) : 0;

    if (idx === 0) {
      return {
        event: def.event,
        label: def.label,
        count,
        stepConversionPct: null,
        overallConversionPct: firstCount > 0 ? 100 : 0,
        dropOffCount: 0,
        dropOffPct: 0,
      };
    }

    const prevDef = FUNNEL_ORDER[idx - 1]!;
    const prevCount = Math.max(0, eventCounts[prevDef.event] ?? 0);

    if (prevCount === 0) {
      return {
        event: def.event,
        label: def.label,
        count,
        stepConversionPct: 0,
        overallConversionPct,
        dropOffCount: 0,
        dropOffPct: 0,
        ...(count > 0 && def.event === "review_start"
          ? { note: "Includes returning verified reviewers" }
          : {}),
      };
    }

    const stepConversionPct = round1((count / prevCount) * 100);
    const dropOffCount = Math.max(0, prevCount - count);
    const dropOffPct =
      count >= prevCount ? 0 : round1(((prevCount - count) / prevCount) * 100);

    return {
      event: def.event,
      label: def.label,
      count,
      stepConversionPct,
      overallConversionPct,
      dropOffCount,
      dropOffPct,
      ...(count > prevCount && def.event === "review_start"
        ? { note: "Includes returning verified reviewers" }
        : {}),
    };
  });
}

export interface WeeklyPublishedPoint {
  weekStart: string;
  label: string;
  count: number;
}

function getIsoWeekStart(iso: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  const d = new Date(ms);
  const utcDay = d.getUTCDay(); // 0=Sun .. 6=Sat
  const diffToMonday = utcDay === 0 ? -6 : 1 - utcDay;
  d.setUTCDate(d.getUTCDate() + diffToMonday);
  d.setUTCHours(0, 0, 0, 0);
  return d.toISOString().slice(0, 10);
}

function formatWeekLabel(weekStart: string): string {
  const d = parseStartOfUtcDay(weekStart);
  if (!d) return weekStart;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });
}

export function computeWeeklyPublishedSeries(
  publishedTimestamps: ReadonlyArray<string>,
  range: MetricsDateRange
): { series: WeeklyPublishedPoint[]; effectiveWeeks: number } {
  const countsByWeek = new Map<string, number>();
  let minMs = Infinity;
  let maxMs = -Infinity;

  for (const ts of publishedTimestamps) {
    if (!isWithinDateRange(ts, range)) continue;
    const ms = Date.parse(ts);
    if (!Number.isFinite(ms)) continue;
    if (ms < minMs) minMs = ms;
    if (ms > maxMs) maxMs = ms;
    const weekStart = getIsoWeekStart(ts);
    if (!weekStart) continue;
    countsByWeek.set(weekStart, (countsByWeek.get(weekStart) ?? 0) + 1);
  }

  let effectiveWeeks = range.weeksSpan;
  if (range.preset === "all") {
    if (minMs !== Infinity && maxMs !== -Infinity) {
      effectiveWeeks = Math.max(1, (maxMs - minMs + DAY_MS) / WEEK_MS);
    } else {
      effectiveWeeks = 1;
    }
  }

  const series: WeeklyPublishedPoint[] = [];
  if (range.fromIso && range.toIso) {
    const firstWeek = getIsoWeekStart(range.fromIso);
    const lastWeek = getIsoWeekStart(range.toIso);
    if (firstWeek && lastWeek) {
      let cursor = parseStartOfUtcDay(firstWeek);
      const end = parseStartOfUtcDay(lastWeek);
      let guard = 0;
      while (cursor && end && cursor.getTime() <= end.getTime() && guard < 104) {
        const key = cursor.toISOString().slice(0, 10);
        series.push({
          weekStart: key,
          label: formatWeekLabel(key),
          count: countsByWeek.get(key) ?? 0,
        });
        cursor = new Date(cursor.getTime() + WEEK_MS);
        guard++;
      }
    }
  } else {
    const sorted = [...countsByWeek.keys()].sort();
    for (const key of sorted) {
      series.push({
        weekStart: key,
        label: formatWeekLabel(key),
        count: countsByWeek.get(key) ?? 0,
      });
    }
  }

  return { series, effectiveWeeks };
}

export interface AnalyticsEventRecordInput {
  name: string;
  createdAt: string;
}

export interface AdminMetricsSummaryInput {
  range: MetricsDateRange;
  totalPublishedSchools: number;
  schoolsWithFacts: number;
  schoolsWithOfficialScore: number;
  reviewsPending: number;
  publishedReviewTimestamps: ReadonlyArray<string>;
  flagsOpen: number;
  staleSchools: number;
  outdatedSchools: number;
  events: ReadonlyArray<AnalyticsEventRecordInput>;
}

export interface AdminMetricsSummary {
  range: MetricsDateRange;
  totalPublishedSchools: number;
  schoolsWithFacts: number;
  pctSchoolsWithFacts: number;
  schoolsWithOfficialScore: number;
  pctSchoolsWithOfficialScore: number;
  reviewsPending: number;
  reviewsPublishedInRange: number;
  publishedPerWeek: number;
  compareViews: number;
  compareAdds: number;
  compareUsageTotal: number;
  flagsOpen: number;
  staleSchools: number;
  outdatedSchools: number;
  totalEventsInRange: number;
  eventCounts: Record<AnalyticsEventName, number>;
  funnel: ReviewFunnelStep[];
  weeklyPublished: WeeklyPublishedPoint[];
}

export function computeAdminMetricsSummary(
  input: AdminMetricsSummaryInput
): AdminMetricsSummary {
  const eventCounts = Object.fromEntries(
    ANALYTICS_EVENT_NAMES.map((name) => [name, 0])
  ) as Record<AnalyticsEventName, number>;

  let totalEventsInRange = 0;
  for (const ev of input.events) {
    if (!isWithinDateRange(ev.createdAt, input.range)) continue;
    if (ev.name in eventCounts) {
      eventCounts[ev.name as AnalyticsEventName] += 1;
      totalEventsInRange += 1;
    }
  }

  const publishedInRange = input.publishedReviewTimestamps.filter((ts) =>
    isWithinDateRange(ts, input.range)
  );
  const { series: weeklyPublished, effectiveWeeks } =
    computeWeeklyPublishedSeries(input.publishedReviewTimestamps, input.range);

  const totalSchools = Math.max(0, input.totalPublishedSchools);
  const pctSchoolsWithFacts =
    totalSchools > 0 ? round1((input.schoolsWithFacts / totalSchools) * 100) : 0;
  const pctSchoolsWithOfficialScore =
    totalSchools > 0
      ? round1((input.schoolsWithOfficialScore / totalSchools) * 100)
      : 0;

  const publishedPerWeek = round1(
    publishedInRange.length / Math.max(1, effectiveWeeks)
  );

  return {
    range: input.range,
    totalPublishedSchools: totalSchools,
    schoolsWithFacts: input.schoolsWithFacts,
    pctSchoolsWithFacts,
    schoolsWithOfficialScore: input.schoolsWithOfficialScore,
    pctSchoolsWithOfficialScore,
    reviewsPending: input.reviewsPending,
    reviewsPublishedInRange: publishedInRange.length,
    publishedPerWeek,
    compareViews: eventCounts.compare_view,
    compareAdds: eventCounts.compare_add,
    compareUsageTotal: eventCounts.compare_view + eventCounts.compare_add,
    flagsOpen: input.flagsOpen,
    staleSchools: input.staleSchools,
    outdatedSchools: input.outdatedSchools,
    totalEventsInRange,
    eventCounts,
    funnel: computeReviewFunnel(eventCounts),
    weeklyPublished,
  };
}

/**
 * Escapes a single CSV cell and guards against spreadsheet formula injection.
 */
export function escapeCsvCell(value: string | number | boolean | null): string {
  const str = value === null || value === undefined ? "" : String(value);
  const formulaSafe = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}

export function buildMetricsCsv(summary: AdminMetricsSummary): string {
  const rows: Array<Array<string | number | null>> = [
    ["section", "metric", "value", "detail"],
    ["range", "date_range", summary.range.label, summary.range.preset],
    ["range", "from", summary.range.fromDateInput || "all", ""],
    ["range", "to", summary.range.toDateInput || "all", ""],
    ["kpi", "reviews_pending", summary.reviewsPending, "current_snapshot"],
    ["kpi", "reviews_published_in_range", summary.reviewsPublishedInRange, summary.range.label],
    ["kpi", "published_per_week", summary.publishedPerWeek, "avg_per_week"],
    ["kpi", "published_schools_total", summary.totalPublishedSchools, ""],
    ["kpi", "schools_with_facts_pct", summary.pctSchoolsWithFacts, `${summary.schoolsWithFacts} of ${summary.totalPublishedSchools}`],
    ["kpi", "schools_with_official_score_pct", summary.pctSchoolsWithOfficialScore, `${summary.schoolsWithOfficialScore} of ${summary.totalPublishedSchools}`],
    ["kpi", "compare_views", summary.compareViews, summary.range.label],
    ["kpi", "compare_adds", summary.compareAdds, summary.range.label],
    ["kpi", "flags_open", summary.flagsOpen, "open_or_in_review"],
    ["kpi", "stale_schools", summary.staleSchools, "older_than_12_months"],
    ["kpi", "outdated_schools", summary.outdatedSchools, "older_than_18_months"],
  ];

  for (const step of summary.funnel) {
    rows.push([
      "funnel",
      step.event,
      step.count,
      `step_conv_pct=${step.stepConversionPct ?? "n/a"};overall_conv_pct=${step.overallConversionPct};drop_off=${step.dropOffCount};drop_off_pct=${step.dropOffPct}`,
    ]);
  }

  for (const week of summary.weeklyPublished) {
    rows.push(["weekly_published", week.weekStart, week.count, week.label]);
  }

  for (const name of ANALYTICS_EVENT_NAMES) {
    rows.push(["event", name, summary.eventCounts[name], summary.range.label]);
  }

  return rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
}
