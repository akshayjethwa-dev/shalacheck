import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { NewFeeScheduleForm } from "@/components/admin/new-fee-schedule-form";
import {
  getSchoolByIdForAdmin,
  isAdminDbConfigured,
} from "@/lib/data/schools";

import { FEE_SOURCE_TYPE_OPTIONS } from "@/lib/schemas/fee-schedule";
import type { FeeSchedule } from "@/types";

export default async function NewFeeSchedulePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ sourceType?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;
  const defaultSourceType: FeeSchedule["source"]["type"] =
    sp.sourceType &&
    FEE_SOURCE_TYPE_OPTIONS.includes(
      sp.sourceType as FeeSchedule["source"]["type"]
    )
      ? (sp.sourceType as FeeSchedule["source"]["type"])
      : "FRC";
  const dbConfigured = isAdminDbConfigured();

  if (!dbConfigured) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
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
            <code className="font-mono">.env.example</code> to create fee
            schedules.
          </p>
        </div>
      </div>
    );
  }

  const record = await getSchoolByIdForAdmin(id);
  if (!record) {
    notFound();
  }

  if (record.school.status === "archived") {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href={`/admin/schools/${record.school.id}/fees`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to schedules</span>
        </Link>
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-6 space-y-2 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
          <h1 className="text-lg font-semibold">
            School is archived
          </h1>
          <p className="text-sm">
            Archived schools cannot have new fee schedules added. Un-archive{" "}
            <span className="font-medium">{record.school.name}</span> from the{" "}
            <Link
              href={`/admin/schools/${record.school.id}/edit`}
              className="underline underline-offset-4 font-medium"
            >
              school edit page
            </Link>{" "}
            first.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <Link
          href={`/admin/schools/${record.school.id}/fees`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to schedules</span>
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Step 1 of 2 · Define schedule shape
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
              New Fee Schedule
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Choose the board, medium, optional stream, and academic year range
              before entering or importing fee numbers for{" "}
              <span className="font-medium text-foreground">
                {record.school.name}
              </span>
              .
            </p>
          </div>

          <Link
            href={`/admin/schools/${record.school.id}/fees/new/import`}
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
          >
            <span>Quick CSV import</span>
          </Link>
        </div>
      </div>

      <NewFeeScheduleForm
        school={record.school}
        existingSchedules={record.feeSchedules}
        dbConfigured={dbConfigured}
        defaultSourceType={defaultSourceType}
      />
    </div>
  );
}
