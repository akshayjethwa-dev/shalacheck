import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Table2 } from "lucide-react";
import { FeeCsvImporter } from "@/components/admin/fee-csv-importer";
import {
  getFeeScheduleByIdForAdmin,
  isAdminDbConfigured,
} from "@/lib/data/schools";
import { formatScheduleLabel } from "@/lib/schemas/fee-schedule";

export default async function FeeScheduleImportPage({
  params,
}: {
  params: Promise<{ id: string; scheduleId: string }>;
}) {
  const { id, scheduleId } = await params;
  const dbConfigured = isAdminDbConfigured();

  if (!dbConfigured) {
    notFound();
  }

  const record = await getFeeScheduleByIdForAdmin(id, scheduleId);
  if (!record) {
    notFound();
  }

  const { school, schedule } = record;
  const label = formatScheduleLabel(
    schedule.board,
    schedule.medium,
    schedule.stream
  );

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
              Step 2 of 2 · CSV Import
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
              Import CSV · {label}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Paste or upload a .csv, .tsv, or .xlsx fee table. Years and
              standard aliases are detected and normalized automatically.
            </p>
          </div>

          <Link
            href={`/admin/schools/${school.id}/fees/${schedule.id}`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
          >
            <Table2 className="size-4" aria-hidden="true" />
            <span>Open matrix view</span>
          </Link>
        </div>
      </div>

      <FeeCsvImporter
        mode="existing"
        school={school}
        schedule={schedule}
        dbConfigured={dbConfigured}
      />
    </div>
  );
}
