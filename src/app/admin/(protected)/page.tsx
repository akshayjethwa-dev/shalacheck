import Link from "next/link";
import { io } from "next/cache";
import { ArrowRight, Plus, Upload } from "lucide-react";
import { getAllSchoolsForAdmin, isAdminDbConfigured } from "@/lib/data/schools";
import { getSchoolsNeedingReverification } from "@/lib/schools/staleness-job";
import { FactCompletenessCell } from "@/components/admin/fact-completeness-cell";

export default async function AdminOverviewPage() {
  await io();
  const [schools, needingReverification] = await Promise.all([
    getAllSchoolsForAdmin(),
    getSchoolsNeedingReverification(),
  ]);
  const dbConfigured = isAdminDbConfigured();

  const publishedCount = schools.filter((s) => s.status === "published").length;
  const draftCount = schools.filter((s) => s.status === "draft").length;
  const readyCount = schools.filter(
    (s) => s.status === "draft" && s.completeness.canPublish
  ).length;
  const lowFactsCount = schools.filter((s) => s.factCompleteness.isLow).length;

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

        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/admin/facts-import"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
          >
            <Upload className="size-4" aria-hidden="true" />
            <span>Import UDISE+ CSV</span>
          </Link>
          <Link
            href="/admin/schools/new"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap shrink-0"
          >
            <Plus className="size-4" aria-hidden="true" />
            <span>Add school</span>
          </Link>
        </div>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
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
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Low facts (&lt; 40%)
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-amber-800 dark:text-amber-400 tabular-nums">
            {lowFactsCount}
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              Schools needing re-verification
            </h2>
            <p className="text-xs text-muted-foreground">
              Sources older than 12 months are marked stale; older than 18
              months are marked &ldquo;May be outdated&rdquo;.
            </p>
          </div>
          <span className="text-xs font-medium tabular-nums text-muted-foreground">
            {needingReverification.length}{" "}
            {needingReverification.length === 1 ? "school" : "schools"}
          </span>
        </div>

        {!dbConfigured ? (
          <div className="px-5 py-6 text-center text-xs text-muted-foreground">
            Connect Firestore to monitor stale school sources.
          </div>
        ) : needingReverification.length === 0 ? (
          <div className="px-5 py-6 text-center text-xs text-muted-foreground">
            All school sources have been verified within the last 12 months.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/30 font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">School</th>
                  <th className="px-5 py-2.5">Status</th>
                  <th className="px-5 py-2.5">Oldest sources</th>
                  <th className="px-5 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {needingReverification.slice(0, 10).map((item) => (
                  <tr key={item.schoolId} className="hover:bg-muted/20">
                    <td className="px-5 py-3 font-medium text-foreground">
                      {item.schoolName}
                    </td>
                    <td className="px-5 py-3">
                      <span
                        className={`inline-flex rounded border px-2 py-0.5 text-[11px] font-medium ${
                          item.worstStatus === "outdated"
                            ? "border-red-300 bg-red-50 text-red-900 dark:border-red-800 dark:bg-red-950/40 dark:text-red-300"
                            : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                        }`}
                      >
                        {item.worstStatus === "outdated"
                          ? "May be outdated"
                          : "Stale"}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {item.sources
                        .slice(0, 2)
                        .map(
                          (s) =>
                            `${s.label}${s.verifiedLabel ? ` (${s.verifiedLabel})` : ""}`
                        )
                        .join(" · ")}
                      {item.sources.length > 2
                        ? ` +${item.sources.length - 2} more`
                        : ""}
                    </td>
                    <td className="px-5 py-3 text-right whitespace-nowrap space-x-3">
                      <Link
                        href={`/admin/schools/${item.schoolId}/facts`}
                        className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                      >
                        Verify facts
                      </Link>
                      <Link
                        href={`/admin/schools/${item.schoolId}/fees`}
                        className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
                      >
                        Fees
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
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
                  <th className="px-5 py-2.5">Profile</th>
                  <th className="px-5 py-2.5">Facts</th>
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
                    <td className="px-5 py-3">
                      <FactCompletenessCell
                        schoolId={school.id}
                        factCompleteness={school.factCompleteness}
                      />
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
