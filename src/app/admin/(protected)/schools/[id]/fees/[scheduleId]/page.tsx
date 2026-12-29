import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2, FileSpreadsheet } from "lucide-react";
import {
  getFeeScheduleByIdForAdmin,
  getParentReportRefsForSchedule,
  isAdminDbConfigured,
} from "@/lib/data/schools";
import { FeeMatrixEditor } from "@/components/admin/fee-matrix-editor";
import {
  FEE_SOURCE_TYPE_LABELS,
  formatScheduleLabel,
} from "@/lib/schemas/fee-schedule";

type SearchParams = Promise<{
  imported?: string | string[];
  mode?: string | string[];
  unlinked?: string | string[];
}>;

export default async function FeeScheduleMatrixPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string; scheduleId: string }>;
  searchParams: SearchParams;
}) {
  const [{ id, scheduleId }, query] = await Promise.all([params, searchParams]);
  const dbConfigured = isAdminDbConfigured();

  if (!dbConfigured) {
    notFound();
  }

  const [record, reportRefs] = await Promise.all([
    getFeeScheduleByIdForAdmin(id, scheduleId),
    getParentReportRefsForSchedule(id, scheduleId),
  ]);
  if (!record) {
    notFound();
  }

  const { school, schedule } = record;
  const label = formatScheduleLabel(
    schedule.board,
    schedule.medium,
    schedule.stream
  );
  const importedFlag = Array.isArray(query.imported)
    ? query.imported[0]
    : query.imported;
  const importModeFlag = Array.isArray(query.mode) ? query.mode[0] : query.mode;
  const unlinkedFlag = Array.isArray(query.unlinked)
    ? query.unlinked[0]
    : query.unlinked;
  const unlinkedCount = unlinkedFlag ? Number(unlinkedFlag) : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <Link
          href={`/admin/schools/${school.id}/fees`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to {school.name} schedules</span>
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              {school.name} · Fee Schedule
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
              {label}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Source: {FEE_SOURCE_TYPE_LABELS[schedule.source.type]}
            </p>
          </div>

          <Link
            href={`/admin/schools/${school.id}/fees/${schedule.id}/import`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
          >
            <FileSpreadsheet className="size-4" aria-hidden="true" />
            <span>Import CSV</span>
          </Link>
        </div>
      </div>

      {importedFlag === "1" && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            {importModeFlag === "merge"
              ? "Merged CSV data into this schedule: "
              : importModeFlag === "replace"
                ? "Replaced schedule data from CSV: "
                : "Imported "}
            {schedule.standards.length} standard
            {schedule.standards.length === 1 ? "" : "s"} across{" "}
            {schedule.years.length} canonical year
            {schedule.years.length === 1 ? "" : "s"} and logged to{" "}
            <code className="font-mono text-xs">auditLog</code>.
            {unlinkedCount > 0 && (
              <>
                {" "}
                {unlinkedCount} parent report
                {unlinkedCount === 1 ? " was" : "s were"} preserved and marked
                as unlinked (&ldquo;linked to a removed standard/year&rdquo;).
              </>
            )}
          </span>
        </div>
      )}

      <FeeMatrixEditor
        schoolId={school.id}
        initialSchedule={schedule}
        reportRefs={reportRefs}
        dbConfigured={dbConfigured}
      />
    </div>
  );
}
