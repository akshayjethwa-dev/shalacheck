import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CheckCircle2 } from "lucide-react";
import { SchoolForm } from "@/components/admin/school-form";
import {
  getSchoolByIdForAdmin,
  isAdminDbConfigured,
} from "@/lib/data/schools";
import { getSchoolFactsForAdmin } from "@/lib/data/school-facts";
import { evaluateFactCompleteness } from "@/lib/schools/fact-completeness";

type SearchParams = Promise<{ saved?: string | string[] }>;

export default async function EditSchoolPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: SearchParams;
}) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const dbConfigured = isAdminDbConfigured();

  if (!dbConfigured) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/admin/schools"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to schools</span>
        </Link>
        <div className="rounded-lg border border-border bg-card p-6">
          <h1 className="text-lg font-semibold text-foreground">
            Firestore is not connected yet
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Configure the Firebase Admin environment variables from{" "}
            <code className="font-mono">.env.example</code> to load and edit
            school records.
          </p>
        </div>
      </div>
    );
  }

  const [record, factRecords] = await Promise.all([
    getSchoolByIdForAdmin(id),
    getSchoolFactsForAdmin(id),
  ]);
  if (!record) {
    notFound();
  }

  const factCompleteness = evaluateFactCompleteness(
    factRecords,
    record.school.infrastructure
  );

  const savedFlag = Array.isArray(query.saved) ? query.saved[0] : query.saved;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <Link
          href="/admin/schools"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to schools</span>
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              {record.school.name}
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              {record.school.board} · {record.school.medium} ·{" "}
              {record.school.location.city}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href={`/admin/schools/${record.school.id}/cbse-disclosure`}
              className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
            >
              CBSE disclosure entry
            </Link>
            <Link
              href={`/admin/schools/${record.school.id}/facts`}
              className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
            >
              Manage official facts
            </Link>
            <Link
              href={`/admin/schools/${record.school.id}/school-submitted`}
              className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
            >
              School-submitted facts
            </Link>
            <Link
              href={`/admin/schools/${record.school.id}/responses`}
              className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
            >
              School responses
            </Link>
            <Link
              href={`/admin/schools/${record.school.id}/report`}
              className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
            >
              Monthly report
            </Link>
          </div>
        </div>
      </div>

      {savedFlag === "created" && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            Draft school saved and recorded in{" "}
            <code className="font-mono text-xs">auditLog</code>. Complete the
            publish checklist below whenever you are ready to publish.
          </span>
        </div>
      )}

      <SchoolForm
        mode="edit"
        initialSchool={record.school}
        initialFeeSchedules={record.feeSchedules}
        factCompleteness={factCompleteness}
        dbConfigured={dbConfigured}
      />
    </div>
  );
}
