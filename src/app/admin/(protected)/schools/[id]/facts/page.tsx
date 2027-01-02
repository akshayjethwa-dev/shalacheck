import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSchoolByIdForAdmin, isAdminDbConfigured } from "@/lib/data/schools";
import { getSchoolFactsForAdmin } from "@/lib/data/school-facts";
import { SchoolFactsManager } from "@/components/admin/school-facts-manager";

export default async function AdminSchoolFactsPage({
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
            <code className="font-mono">.env.example</code> to manage official
            school facts.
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

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="space-y-2">
        <Link
          href={`/admin/schools/${record.school.id}/edit`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to {record.school.name}</span>
        </Link>

        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              {record.school.name} · Official School Facts
            </p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
              School Facts &amp; Disclosures
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Store UDISE+, CBSE disclosure, and school-submitted facts separately
              per academic year with source labels and version history.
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
          </div>
        </div>
      </div>

      <SchoolFactsManager
        schoolId={record.school.id}
        initialRecords={factRecords}
        dbConfigured={dbConfigured}
      />
    </div>
  );
}
