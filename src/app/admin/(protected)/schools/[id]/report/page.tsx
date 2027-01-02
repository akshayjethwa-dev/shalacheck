import Link from "next/link";
import { notFound } from "next/navigation";
import { io } from "next/cache";
import { ArrowLeft } from "lucide-react";
import { normalizeReportMonth } from "@/lib/analytics/school-report";
import { loadSchoolMonthlyReport } from "@/lib/analytics/school-report-data";
import { SchoolMonthlyReportView } from "@/components/admin/school-monthly-report-view";

type ReportSearchParams = Promise<{
  month?: string | string[];
}>;

function firstParam(val: string | string[] | undefined): string | undefined {
  return Array.isArray(val) ? val[0] : val;
}

export default async function AdminSchoolMonthlyReportPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: ReportSearchParams;
}) {
  await io();
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  const month = normalizeReportMonth(firstParam(sp.month));
  const result = await loadSchoolMonthlyReport(id, month);

  if (!result.dbConfigured) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link
          href={`/admin/schools/${id}/edit`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to school</span>
        </Link>
        <div className="rounded-lg border border-border bg-card p-6 space-y-1">
          <h1 className="text-lg font-semibold text-foreground">
            Firestore is not connected yet
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure Firebase Admin credentials from{" "}
            <code className="font-mono">.env.example</code> to generate monthly
            school analytics reports.
          </p>
        </div>
      </div>
    );
  }

  if (!result.schoolFound || !result.report) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <Link
          href={`/admin/schools/${id}/edit`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0 print:hidden"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to {result.report.schoolName}</span>
        </Link>

        <div>
          <p className="text-xs font-medium text-muted-foreground">
            {result.report.schoolName} · School Tools
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            Monthly School Analytics Report
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manual monthly engagement and review-theme report. Reviewer identities
            are never included, and themes remain hidden until at least 5 verified
            parent reviews exist.
          </p>
        </div>
      </div>

      <SchoolMonthlyReportView schoolId={id} report={result.report} />
    </div>
  );
}
