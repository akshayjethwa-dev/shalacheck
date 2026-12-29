import Link from "next/link";
import { ArrowRight, Plus } from "lucide-react";
import { getAllSchoolsForAdmin, isAdminDbConfigured } from "@/lib/data/schools";

export default async function AdminOverviewPage() {
  const schools = await getAllSchoolsForAdmin();
  const dbConfigured = isAdminDbConfigured();

  const publishedCount = schools.filter((s) => s.status === "published").length;
  const draftCount = schools.filter((s) => s.status === "draft").length;
  const readyCount = schools.filter(
    (s) => s.status === "draft" && s.completeness.canPublish
  ).length;

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Admin Overview
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Manage school records, verify fee disclosures, and enforce publish
            readiness.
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

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-4">
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Total schools
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {schools.length}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">Published</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {publishedCount}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">Drafts</p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {draftCount}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Ready to publish
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {readyCount}
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between gap-4 border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">Schools</h2>
          <Link
            href="/admin/schools"
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            <span>Manage all schools</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>

        {!dbConfigured ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              Firestore is not connected yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Add your Firebase Admin credentials from{" "}
              <code className="font-mono">.env.example</code> to manage live
              school records.
            </p>
          </div>
        ) : schools.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              No schools yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Create your first draft school to begin completing its fee and
              infrastructure disclosures.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/30 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">School</th>
                  <th className="px-5 py-2.5">Board</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Completeness</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {schools.slice(0, 8).map((school) => (
                  <tr
                    key={school.id}
                    className="transition-colors hover:bg-muted/25"
                  >
                    <td className="px-5 py-3 font-medium text-foreground">
                      <Link
                        href={`/admin/schools/${school.id}/edit`}
                        className="hover:underline underline-offset-4"
                      >
                        {school.name}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {school.board}
                    </td>
                    <td className="px-5 py-3 capitalize text-muted-foreground">
                      {school.status}
                    </td>
                    <td className="px-5 py-3 text-foreground tabular-nums">
                      {school.completeness.percentage}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
