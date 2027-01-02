"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import {
  ANALYTICS_EVENT_NAMES,
  CLIENT_ALLOWED_EVENTS,
  type AnalyticsEventName,
} from "@/lib/analytics/events";
import type {
  AdminMetricsSummary,
  MetricsRangePreset,
} from "@/lib/analytics/metrics";

const CLIENT_EVENT_SET = new Set<string>(CLIENT_ALLOWED_EVENTS);

const EVENT_LABELS: Record<AnalyticsEventName, string> = {
  tab_view: "School tab viewed",
  review_start: "Review started",
  otp_request: "OTP requested",
  otp_verify: "OTP verified",
  review_submit: "Review submitted",
  review_publish: "Review published",
  compare_add: "School added to compare",
  compare_view: "Comparison viewed",
  fit_used: "School Fit finder used",
  flag_incorrect: "Data flag submitted",
  claim_click: "Claim profile clicked",
};

const PRESET_OPTIONS: ReadonlyArray<{ id: MetricsRangePreset; label: string }> = [
  { id: "7d", label: "7 days" },
  { id: "30d", label: "30 days" },
  { id: "90d", label: "90 days" },
  { id: "all", label: "All time" },
];

interface MetricsDashboardProps {
  dbConfigured: boolean;
  summary: AdminMetricsSummary;
}

export function MetricsDashboard({
  dbConfigured,
  summary,
}: MetricsDashboardProps) {
  const router = useRouter();
  const [fromDate, setFromDate] = useState(summary.range.fromDateInput);
  const [toDate, setToDate] = useState(summary.range.toDateInput);

  const exportParams = new URLSearchParams();
  exportParams.set("range", summary.range.preset);
  if (summary.range.preset === "custom" && summary.range.fromDateInput && summary.range.toDateInput) {
    exportParams.set("from", summary.range.fromDateInput);
    exportParams.set("to", summary.range.toDateInput);
  }
  const exportHref = `/api/admin/metrics/export?${exportParams.toString()}`;

  const handlePresetClick = (preset: MetricsRangePreset) => {
    router.push(`/admin/metrics?range=${preset}`);
  };

  const handleCustomSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!fromDate || !toDate) return;
    const qs = new URLSearchParams({
      range: "custom",
      from: fromDate,
      to: toDate,
    });
    router.push(`/admin/metrics?${qs.toString()}`);
  };

  const maxFunnelCount = Math.max(
    1,
    ...summary.funnel.map((step) => step.count)
  );
  const maxWeeklyCount = Math.max(
    1,
    ...summary.weeklyPublished.map((w) => w.count)
  );

  return (
    <div className="space-y-8">
      {/* Date filter & CSV export toolbar */}
      <section
        aria-label="Date range and export controls"
        className="flex flex-wrap items-end justify-between gap-4 border border-border bg-card p-4"
      >
        <div className="flex flex-wrap items-end gap-4">
          <div className="space-y-1.5">
            <span className="block text-xs font-medium text-muted-foreground">
              Range
            </span>
            <div className="inline-flex border border-border bg-muted/40 p-0.5">
              {PRESET_OPTIONS.map((opt) => {
                const active = summary.range.preset === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => handlePresetClick(opt.id)}
                    aria-pressed={active}
                    className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      active
                        ? "bg-background text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <form
            onSubmit={handleCustomSubmit}
            className="flex flex-wrap items-end gap-2"
          >
            <div className="space-y-1">
              <label
                htmlFor="metrics-from-date"
                className="block text-xs font-medium text-muted-foreground"
              >
                From
              </label>
              <input
                id="metrics-from-date"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
                className="h-9 border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
            </div>
            <div className="space-y-1">
              <label
                htmlFor="metrics-to-date"
                className="block text-xs font-medium text-muted-foreground"
              >
                To
              </label>
              <input
                id="metrics-to-date"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
                className="h-9 border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
            </div>
            <button
              type="submit"
              disabled={!fromDate || !toDate}
              className="h-9 border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Apply
            </button>
          </form>
        </div>

        <a
          href={exportHref}
          download
          className="inline-flex h-9 items-center gap-1.5 border border-foreground bg-foreground px-4 text-xs font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap shrink-0"
        >
          <Download className="size-3.5" aria-hidden="true" />
          <span>Export CSV</span>
        </a>
      </section>

      {!dbConfigured && (
        <div className="border border-border bg-card px-5 py-6 text-center">
          <p className="text-sm font-medium text-foreground">
            Firestore is not connected yet
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Connect Firebase Admin credentials from{" "}
            <code className="font-mono">.env.example</code> to view live event
            counts, coverage percentages, and review funnel rates.
          </p>
        </div>
      )}

      {/* S14.2 KPI grid */}
      <section aria-label="Key product metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Reviews pending
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
            {summary.reviewsPending.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Current moderation queue ·{" "}
            <Link
              href="/admin/reviews"
              className="underline underline-offset-4 hover:text-foreground"
            >
              Open queue
            </Link>
          </p>
        </div>

        <div className="border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Published per week
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
            {summary.publishedPerWeek.toFixed(1)}
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {summary.reviewsPublishedInRange} published · {summary.range.label}
          </p>
        </div>

        <div className="border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Schools with facts
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
            {summary.pctSchoolsWithFacts.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {summary.schoolsWithFacts} of {summary.totalPublishedSchools} published
          </p>
        </div>

        <div className="border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            With official score
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
            {summary.pctSchoolsWithOfficialScore.toFixed(1)}%
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {summary.schoolsWithOfficialScore} of {summary.totalPublishedSchools} published
          </p>
        </div>

        <div className="border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Compare usage
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
            {summary.compareUsageTotal.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {summary.compareViews} views · {summary.compareAdds} adds
          </p>
        </div>

        <div className="border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Flags open
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
            {summary.flagsOpen.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Open or in review ·{" "}
            <Link
              href="/admin/flags"
              className="underline underline-offset-4 hover:text-foreground"
            >
              Review flags
            </Link>
          </p>
        </div>

        <div className="border border-border bg-card p-5 sm:col-span-2">
          <p className="text-xs font-medium text-muted-foreground">
            Stale schools
          </p>
          <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
            {summary.staleSchools.toLocaleString("en-IN")}
          </p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            {summary.outdatedSchools} older than 18 months (&ldquo;may be outdated&rdquo;) ·{" "}
            <Link
              href="/admin"
              className="underline underline-offset-4 hover:text-foreground"
            >
              View list
            </Link>
          </p>
        </div>
      </section>

      {/* S14.3 Review funnel */}
      <section aria-label="Review submission funnel" className="border border-border bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Review funnel
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              OTP requested → verified → review started → submitted → published ({summary.range.label})
            </p>
          </div>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            Overall publish rate:{" "}
            {(summary.funnel[summary.funnel.length - 1]?.overallConversionPct ?? 0).toFixed(1)}%
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] border-collapse text-left text-xs">
            <thead className="border-b border-border bg-muted/30 font-medium text-muted-foreground">
              <tr>
                <th className="px-5 py-2.5">Step</th>
                <th className="px-5 py-2.5 w-[28%]">Volume</th>
                <th className="px-5 py-2.5 text-right">Count</th>
                <th className="px-5 py-2.5 text-right">Step conv.</th>
                <th className="px-5 py-2.5 text-right">Drop-off</th>
                <th className="px-5 py-2.5 text-right">From OTP req.</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {summary.funnel.map((step, idx) => {
                const widthPct =
                  step.count > 0 ? Math.max(4, Math.round((step.count / maxFunnelCount) * 100)) : 0;
                return (
                  <tr key={step.event} className="hover:bg-muted/20">
                    <td className="px-5 py-3.5 font-medium text-foreground">
                      <span>
                        {idx + 1}. {step.label}
                      </span>
                      {step.note && (
                        <p className="mt-0.5 text-[11px] font-normal text-muted-foreground">
                          {step.note}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5">
                      <div className="h-2.5 w-full bg-muted">
                        <div
                          className="h-2.5 bg-foreground"
                          style={{ width: `${widthPct}%` }}
                        />
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono font-medium text-foreground tabular-nums">
                      {step.count.toLocaleString("en-IN")}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-foreground tabular-nums">
                      {step.stepConversionPct === null
                        ? "—"
                        : `${step.stepConversionPct.toFixed(1)}%`}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-muted-foreground tabular-nums">
                      {idx === 0
                        ? "—"
                        : step.dropOffCount > 0
                          ? `-${step.dropOffCount} (${step.dropOffPct.toFixed(1)}%)`
                          : "0 (0.0%)"}
                    </td>
                    <td className="px-5 py-3.5 text-right font-mono text-foreground tabular-nums">
                      {step.overallConversionPct.toFixed(1)}%
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Weekly published reviews */}
      <section aria-label="Published reviews per week" className="border border-border bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold text-foreground">
            Reviews published by week
          </h2>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {summary.reviewsPublishedInRange} total · avg {summary.publishedPerWeek.toFixed(1)}/week
          </span>
        </div>
        {summary.weeklyPublished.length === 0 ? (
          <p className="px-5 py-8 text-center text-xs text-muted-foreground">
            No published reviews recorded in this date range.
          </p>
        ) : (
          <div className="overflow-x-auto px-5 py-5">
            <div className="flex min-w-[420px] items-end gap-2">
              {summary.weeklyPublished.map((week) => {
                const heightPx =
                  week.count > 0
                    ? Math.max(8, Math.round((week.count / maxWeeklyCount) * 96))
                    : 2;
                return (
                  <div
                    key={week.weekStart}
                    className="flex flex-1 flex-col items-center gap-1.5"
                    title={`Week of ${week.label}: ${week.count} published`}
                  >
                    <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                      {week.count}
                    </span>
                    <div className="flex h-24 w-full items-end justify-center bg-muted/30">
                      <div
                        className={`w-full max-w-[36px] ${
                          week.count > 0 ? "bg-foreground" : "bg-border"
                        }`}
                        style={{ height: `${heightPx}px` }}
                      />
                    </div>
                    <span className="text-[10px] text-muted-foreground whitespace-nowrap">
                      {week.label}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Full event taxonomy breakdown */}
      <section aria-label="Event counts by taxonomy" className="border border-border bg-card">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border px-5 py-4">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Event taxonomy breakdown
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              All payloads exclude PII and enforce per-event allowlists.
            </p>
          </div>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {summary.totalEventsInRange.toLocaleString("en-IN")} total events
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[480px] border-collapse text-left text-xs">
            <thead className="border-b border-border bg-muted/30 font-medium text-muted-foreground">
              <tr>
                <th className="px-5 py-2.5">Event</th>
                <th className="px-5 py-2.5">Description</th>
                <th className="px-5 py-2.5">Source</th>
                <th className="px-5 py-2.5 text-right">Count</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {ANALYTICS_EVENT_NAMES.map((name) => (
                <tr key={name} className="hover:bg-muted/20">
                  <td className="px-5 py-2.5 font-mono text-foreground">
                    {name}
                  </td>
                  <td className="px-5 py-2.5 text-muted-foreground">
                    {EVENT_LABELS[name]}
                  </td>
                  <td className="px-5 py-2.5 text-muted-foreground">
                    {CLIENT_EVENT_SET.has(name) ? "Client" : "Server"}
                  </td>
                  <td className="px-5 py-2.5 text-right font-mono font-medium text-foreground tabular-nums">
                    {summary.eventCounts[name].toLocaleString("en-IN")}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
