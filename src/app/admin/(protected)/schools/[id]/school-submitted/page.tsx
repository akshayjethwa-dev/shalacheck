import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSchoolByIdForAdmin, isAdminDbConfigured } from "@/lib/data/schools";
import { getSchoolFactsForAdmin } from "@/lib/data/school-facts";
import { SchoolSubmittedFactsManager } from "@/components/admin/school-submitted-facts-manager";

export default async function AdminSchoolSubmittedFactsPage({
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
          href={`/admin/schools/${id}/facts`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to facts</span>
        </Link>
        <div className="border border-border bg-card p-6 space-y-1">
          <h1 className="text-lg font-semibold text-foreground">
            Firestore is not connected yet
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure Firebase Admin credentials from{" "}
            <code className="font-mono">.env.example</code> to review
            school-submitted facts.
          </p>
        </div>
      </div>
    );
  }

  const [record, allFacts] = await Promise.all([
    getSchoolByIdForAdmin(id),
    getSchoolFactsForAdmin(id),
  ]);
  if (!record) notFound();

  const schoolSubmitted = allFacts.filter((f) => f.source === "SCHOOL_SUBMITTED");

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <Link
          href={`/admin/schools/${record.school.id}/facts`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to {record.school.name} facts</span>
        </Link>
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            {record.school.name} · Claim status: {record.school.claimStatus}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            School-Submitted Facts &amp; Approval
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Upload facts submitted by a claimed school with supporting evidence.
            Approved items display alongside official UDISE+ and CBSE records
            without overwriting them.
          </p>
        </div>
      </div>

      <SchoolSubmittedFactsManager
        school={record.school}
        initialSubmittedRecords={schoolSubmitted}
      />
    </div>
  );
}
