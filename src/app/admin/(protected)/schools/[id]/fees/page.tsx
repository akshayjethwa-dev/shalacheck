import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Plus } from "lucide-react";
import { SchoolSchedulesManager } from "@/components/admin/school-schedules-manager";
import {
  getParentReportIdsBySchedule,
  getSchoolByIdForAdmin,
  isAdminDbConfigured,
} from "@/lib/data/schools";

export default async function SchoolSchedulesListPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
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
            <code className="font-mono">.env.example</code> to manage fee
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

  const { school, feeSchedules } = record;
  const reportIdsByScheduleId = await getParentReportIdsBySchedule(
    school.id,
    feeSchedules
  );
  const isArchived = school.status === "archived";

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <Link
          href={`/admin/schools/${school.id}/edit`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to {school.name}</span>
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              {school.name} · {school.location.city || school.board}
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
              Fee Schedules
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Manage independent fee schedules per board, medium, and optional
              stream.
            </p>
          </div>

          {isArchived ? (
            <button
              type="button"
              disabled
              title="Un-archive this school before adding new schedules"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground opacity-50 cursor-not-allowed whitespace-nowrap shrink-0"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add schedule</span>
            </button>
          ) : (
            <Link
              href={`/admin/schools/${school.id}/fees/new`}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap shrink-0"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add schedule</span>
            </Link>
          )}
        </div>
      </div>

      <SchoolSchedulesManager
        school={{
          id: school.id,
          name: school.name,
          slug: school.slug,
          status: school.status,
        }}
        initialSchedules={feeSchedules}
        reportIdsByScheduleId={reportIdsByScheduleId}
        dbConfigured={dbConfigured}
      />
    </div>
  );
}
