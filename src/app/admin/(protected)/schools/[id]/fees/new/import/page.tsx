import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, SlidersHorizontal } from "lucide-react";
import { FeeCsvImporter } from "@/components/admin/fee-csv-importer";
import {
  getSchoolByIdForAdmin,
  isAdminDbConfigured,
} from "@/lib/data/schools";

export default async function NewFeeScheduleImportPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const dbConfigured = isAdminDbConfigured();

  if (!dbConfigured) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link
          href={`/admin/schools/${id}/edit`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to school</span>
        </Link>
        <div className="rounded-lg border border-border bg-card p-6">
          <h1 className="text-lg font-semibold text-foreground">
            Firestore is not connected yet
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Configure the Firebase Admin environment variables from{" "}
            <code className="font-mono">.env.example</code> to import and save
            fee schedules.
          </p>
        </div>
      </div>
    );
  }

  const record = await getSchoolByIdForAdmin(id);
  if (!record) {
    notFound();
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <Link
          href={`/admin/schools/${record.school.id}/edit`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to {record.school.name}</span>
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              {record.school.name} · Quick CSV Import
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
              Import Fee Schedule from CSV
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Paste or upload a .csv, .tsv, or .xlsx file. We will detect the
              schema, normalize years and standards, and create the schedule.
            </p>
          </div>

          <Link
            href={`/admin/schools/${record.school.id}/fees/new`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="size-4" aria-hidden="true" />
            <span>Define identity first</span>
          </Link>
        </div>
      </div>

      <FeeCsvImporter
        mode="create"
        school={record.school}
        dbConfigured={dbConfigured}
      />
    </div>
  );
}
