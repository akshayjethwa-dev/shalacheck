import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getAllSchoolsForAdmin, isAdminDbConfigured } from "@/lib/data/schools";
import { UdiseCsvImporter } from "@/components/admin/udise-csv-importer";
import type { UdiseSchoolDirectoryEntry } from "@/lib/facts/udise-csv-import";

export default async function AdminFactsImportPage() {
  const schools = await getAllSchoolsForAdmin();
  const dbConfigured = isAdminDbConfigured();

  const directoryEntries: UdiseSchoolDirectoryEntry[] = schools.map((s) => ({
    id: s.id,
    name: s.name,
    slug: s.slug,
    udiseCode: s.udiseCode,
  }));

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link
            href="/admin"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            <span>Back to Admin Overview</span>
          </Link>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight text-foreground">
            UDISE+ CSV Import
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Bulk-import official UDISE+ fact fields across schools by matching
            UDISE codes, previewing the first 10 rows, and logging every upsert
            to the audit log.
          </p>
        </div>
      </div>

      <UdiseCsvImporter
        schools={directoryEntries}
        dbConfigured={dbConfigured}
      />
    </div>
  );
}
