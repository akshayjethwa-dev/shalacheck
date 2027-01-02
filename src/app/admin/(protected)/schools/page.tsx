import Link from "next/link";
import { Plus } from "lucide-react";
import { getAllSchoolsForAdmin, isAdminDbConfigured } from "@/lib/data/schools";
import { SchoolsTable } from "@/components/admin/schools-table";

export default async function AdminSchoolsPage() {
  const schools = await getAllSchoolsForAdmin();
  const dbConfigured = isAdminDbConfigured();
  const lowFactsCount = schools.filter((s) => s.factCompleteness.isLow).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Schools
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track profile readiness and official facts completeness across all
            schools.
            {schools.length > 0 && lowFactsCount > 0 && (
              <span className="ml-1.5 font-medium text-amber-800 dark:text-amber-400">
                {lowFactsCount} school{lowFactsCount === 1 ? "" : "s"} below 40%
                key facts.
              </span>
            )}
          </p>
        </div>

        <Link
          href="/admin/schools/new"
          className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap shrink-0"
        >
          <Plus className="size-4" aria-hidden="true" />
          <span>Add school</span>
        </Link>
      </div>

      <SchoolsTable schools={schools} dbConfigured={dbConfigured} />
    </div>
  );
}
