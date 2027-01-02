"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download, Printer, ShieldCheck } from "lucide-react";
import type { SchoolMonthlyReport } from "@/lib/analytics/school-report";

const TAB_LABELS: ReadonlyArray<{
  key: keyof SchoolMonthlyReport["tabViewsByTab"];
  label: string;
}> = [
  { key: "overview", label: "Overview" },
  { key: "fees", label: "Fees" },
  { key: "facts", label: "Official facts" },
  { key: "parent-experience", label: "Parent experience" },
  { key: "compare", label: "Compare" },
];

export function SchoolMonthlyReportView({
  schoolId,
  report,
}: {
  schoolId: string;
  report: SchoolMonthlyReport;
}) {
  const router = useRouter();
  const [selectedMonth, setSelectedMonth] = useState(report.month);

  const maxTabViews = Math.max(
    1,
    ...TAB_LABELS.map((tab) => report.tabViewsByTab[tab.key])
  );

  function handleApply(e: React.FormEvent) {
    e.preventDefault();
    const safeMonth = selectedMonth.trim() || report.month;
    router.push(`/admin/schools/${schoolId}/report?month=${encodeURIComponent(safeMonth)}`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4 rounded-lg border border-border bg-card p-4 print:hidden">
        <form onSubmit={handleApply} className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label
              htmlFor="report-month"
              className="block text-xs font-medium text-muted-foreground"
            >
              Reporting month
            </label>
            <input
              id="report-month"
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="h-9 rounded-md border border-border bg-background px-3 font-mono text-sm text-foreground tabular-nums focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <button
            type="submit"
            className="inline-flex h-9 items-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap shrink-0"
          >
            Apply
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/admin/schools/${encodeURIComponent(schoolId)}/report/export?month=${encodeURIComponent(report.month)}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
          >
            <Download className="size-4" aria-hidden="true" />
            <span>Export CSV</span>
          </a>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
          >
            <Printer className="size-4" aria-hidden="true" />
            <span>Print report</span>
          </button>
        </div>
      </div>

      <section className="rounded-lg border border-border bg-card p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Planned paid feature · Manual monthly report preview
            </p>
            <h2 className="mt-1 text-xl font-semibold tracking-tight text-foreground">
              {report.schoolName} — {report.monthLabel}
            </h2>
          </div>
          <p className="font-mono text-xs text-muted-foreground tabular-nums">
            {report.month}
          </p>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-background p-4">
            <p className="text-xs font-medium text-muted-foreground">Profile views</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
              {report.profileViews.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Overview tab opens</p>
          </div>
          <div className="rounded-lg border border-border bg-background p-4">
            <p className="text-xs font-medium text-muted-foreground">Total tab views</p>
            <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
              {report.tabViewsTotal.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Across all profile tabs</p>
          </div>
          <div className="rounded-lg border border-border bg-background p-4">
            <p className="text-xs font-medium text-muted-foreground">
              Compare appearances
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
              {report.compareAppearances.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">Added to side-by-side</p>
          </div>
          <div className="rounded-lg border border-border bg-background p-4">
            <p className="text-xs font-medium text-muted-foreground">
              Verified parent reviews
            </p>
            <p className="mt-2 font-mono text-2xl font-semibold text-foreground tabular-nums">
              {report.verifiedParentReviewCount.toLocaleString("en-IN")}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {report.themesEligible ? "Themes unlocked" : "5 needed for themes"}
            </p>
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-lg border border-border bg-card p-6">
          <div className="border-b border-border pb-3">
            <h3 className="text-base font-semibold text-foreground">
              Tab views breakdown
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              How families explored each section during {report.monthLabel}.
            </p>
          </div>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                  <th className="py-2 pr-3 font-medium">Section</th>
                  <th className="w-full py-2 pr-3 font-medium">Share</th>
                  <th className="py-2 text-right font-medium">Views</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {TAB_LABELS.map((tab) => {
                  const count = report.tabViewsByTab[tab.key];
                  const widthPct =
                    count > 0 ? Math.max(4, Math.round((count / maxTabViews) * 100)) : 0;
                  return (
                    <tr key={tab.key}>
                      <td className="py-3 pr-3 text-foreground whitespace-nowrap">
                        {tab.label}
                      </td>
                      <td className="py-3 pr-3">
                        <div className="h-2 w-full overflow-hidden rounded-sm bg-muted">
                          <div
                            className="h-full rounded-sm bg-primary transition-all"
                            style={{ width: `${widthPct}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 text-right font-mono text-foreground tabular-nums">
                        {count.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-4 border-t border-border pt-4 text-sm">
            <div>
              <p className="text-xs text-muted-foreground">Claim clicks</p>
              <p className="mt-1 font-mono text-base font-medium text-foreground tabular-nums">
                {report.claimClicks.toLocaleString("en-IN")}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Data flags submitted</p>
              <p className="mt-1 font-mono text-base font-medium text-foreground tabular-nums">
                {report.flagsSubmitted.toLocaleString("en-IN")}
              </p>
            </div>
          </div>
        </section>

        <section className="rounded-lg border border-border bg-card p-6">
          <div className="border-b border-border pb-3">
            <h3 className="text-base font-semibold text-foreground">
              Aggregated review themes
            </h3>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Theme summaries require at least 5 verified parent reviews and never
              include reviewer identities or quotes.
            </p>
          </div>

          {report.themesEligible ? (
            <div className="mt-4 space-y-4">
              {report.wouldRecommendPct !== null && (
                <div className="flex items-baseline justify-between rounded-md border border-border bg-background px-4 py-3">
                  <span className="text-sm font-medium text-foreground">
                    Would recommend to other parents
                  </span>
                  <span className="font-mono text-lg font-semibold text-foreground tabular-nums">
                    {report.wouldRecommendPct}%{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      (n={report.verifiedParentReviewCount})
                    </span>
                  </span>
                </div>
              )}

              {report.themes.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead>
                      <tr className="border-b border-border text-left text-xs font-medium text-muted-foreground">
                        <th className="py-2 pr-3 font-medium">Theme</th>
                        <th className="py-2 pr-3 text-right font-medium">Average</th>
                        <th className="py-2 pr-3 text-right font-medium">n</th>
                        <th className="py-2 text-right font-medium">Signal</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {report.themes.map((theme) => (
                        <tr key={theme.key}>
                          <td className="py-3 pr-3 text-foreground">{theme.label}</td>
                          <td className="py-3 pr-3 text-right font-mono font-medium text-foreground tabular-nums">
                            {theme.average.toFixed(1)} / 5
                          </td>
                          <td className="py-3 pr-3 text-right font-mono text-muted-foreground tabular-nums">
                            {theme.count}
                          </td>
                          <td className="py-3 text-right text-xs font-medium text-muted-foreground whitespace-nowrap">
                            {theme.sentiment}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-md border border-border bg-background p-4 text-sm text-muted-foreground">
                  No individual rating themes have reached 5 verified parent ratings
                  yet.
                </p>
              )}

              <p className="flex items-start gap-2 text-xs text-muted-foreground">
                <ShieldCheck className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                <span>{report.themesStatusMessage}</span>
              </p>
            </div>
          ) : (
            <div className="mt-4 space-y-3 rounded-md border border-border bg-background p-5">
              <p className="text-sm font-medium text-foreground">
                {report.themesStatusMessage}
              </p>
              <p className="text-xs text-muted-foreground">
                To protect parent privacy, theme averages and recommendation
                percentages stay hidden until at least 5 verified parent reviews are
                published. Community reviews are tracked separately and do not unlock
                parent themes.
              </p>
              <p className="font-mono text-xs text-muted-foreground tabular-nums">
                Verified parent reviews: {report.verifiedParentReviewCount} ·
                Community reviews: {report.verifiedCommunityReviewCount}
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
