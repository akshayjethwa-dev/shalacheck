import { NextResponse } from "next/server";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import {
  buildMetricsCsv,
  resolveMetricsDateRange,
} from "@/lib/analytics/metrics";
import { loadAdminMetricsDashboard } from "@/lib/analytics/metrics-data";

export async function GET(req: Request) {
  try {
    await verifyAdminSession();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Administrator session required." },
      { status: 401 }
    );
  }

  const { searchParams } = new URL(req.url);
  const range = resolveMetricsDateRange({
    range: searchParams.get("range") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
  });

  try {
    const { summary } = await loadAdminMetricsDashboard(range);
    const csv = buildMetricsCsv(summary);
    const safeFileRange =
      range.preset === "custom"
        ? `${range.fromDateInput}_${range.toDateInput}`
        : range.preset;
    const filename = `shalacheck-metrics-${safeFileRange}.csv`;

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[ShalaCheck] Failed to export metrics CSV:", err);
    return NextResponse.json(
      { ok: false, error: "Could not export metrics CSV right now." },
      { status: 500 }
    );
  }
}
