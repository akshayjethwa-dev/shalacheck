import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { SchoolForm } from "@/components/admin/school-form";
import { isAdminDbConfigured } from "@/lib/data/schools";

export default function NewSchoolPage() {
  const dbConfigured = isAdminDbConfigured();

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

        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            New School
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Save a new school as a draft record. Slugs are auto-generated from
            the school name and city, and collisions automatically append -2.
          </p>
        </div>
      </div>

      <SchoolForm mode="create" dbConfigured={dbConfigured} />
    </div>
  );
}
