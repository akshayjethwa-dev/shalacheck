import Link from "next/link";
import { io } from "next/cache";
import { ArrowLeft } from "lucide-react";
import { resolveMetricsDateRange } from "@/lib/analytics/metrics";
import { loadAdminMetricsDashboard } from "@/lib/analytics/metrics-data";
import { MetricsDashboard } from "@/components/admin/metrics-dashboard";

type MetricsSearchParams = Promise<{
  range?: string | string[];
  from?: string | string[];
  to?: string | string[];
}>;

function firstParam(val: string | string[] | undefined): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export default async function AdminMetricsPage({
  searchParams,
}: {
  searchParams: MetricsSearchParams;
}) {
  await io();
  const sp = await searchParams;
  const range = resolveMetricsDateRange({
    range: firstParam(sp.range),
    from: firstParam(sp.from),
    to: firstParam(sp.to),
  });
  const { dbConfigured, summary } = await loadAdminMetricsDashboard(range);

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to Admin Overview</span>
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Metrics &amp; Review Funnel
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track school data coverage, weekly published reviews, comparison
            usage, open flags, stale sources, and reviewer conversion drop-off.
          </p>
        </div>
      </div>

      <MetricsDashboard dbConfigured={dbConfigured} summary={summary} />
    </div>
  );
}