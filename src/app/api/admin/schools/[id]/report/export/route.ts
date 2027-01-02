import { NextResponse } from "next/server";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import {
  buildSchoolMonthlyReportCsv,
  normalizeReportMonth,
} from "@/lib/analytics/school-report";
import { loadSchoolMonthlyReport } from "@/lib/analytics/school-report-data";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await verifyAdminSession();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Administrator session required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!isValidFirestoreDocId(id)) {
    return NextResponse.json(
      { ok: false, error: "Invalid school identifier." },
      { status: 400 }
    );
  }

  const { searchParams } = new URL(req.url);
  const month = normalizeReportMonth(searchParams.get("month") ?? undefined);

  try {
    const result = await loadSchoolMonthlyReport(id, month);
    if (!result.report) {
      return NextResponse.json(
        { ok: false, error: "School report unavailable." },
        { status: result.dbConfigured ? 404 : 503 }
      );
    }

    const csv = buildSchoolMonthlyReportCsv(result.report);
    const filename = `shalacheck-report-${result.report.schoolSlug}-${result.report.month}.csv`;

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
    console.error("[ShalaCheck] Failed to export school monthly report:", err);
    return NextResponse.json(
      { ok: false, error: "Could not export monthly report." },
      { status: 500 }
    );
  }
}
