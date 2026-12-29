import Link from "next/link";
import { getPublishedSchools } from "@/lib/data/schools";

export default async function AdminOverviewPage() {
  const schools = await getPublishedSchools();

  return (
    <div className="mx-auto max-w-5xl space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Admin Overview
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Manage published school fee records and verify institutional
          disclosures.
        </p>
      </div>

      <section className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Published schools
          </p>
          <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">
            {schools.length}
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Access enforcement
          </p>
          <p className="mt-2 text-sm font-semibold text-foreground">
            Live admin claim check
          </p>
        </div>
        <div className="rounded-lg border border-border bg-card p-5">
          <p className="text-xs font-medium text-muted-foreground">
            Session policy
          </p>
          <p className="mt-2 text-sm font-semibold text-foreground">
            HttpOnly cookie · 5 days
          </p>
        </div>
      </section>

      <section className="rounded-lg border border-border bg-card">
        <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            Published schools
          </h2>
          <Link
            href="/"
            className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            View public listing
          </Link>
        </div>

        {schools.length === 0 ? (
          <div className="px-5 py-10 text-center">
            <p className="text-sm font-medium text-foreground">
              No published schools yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Once schools are published in Firestore, they will appear here for
              review and disclosure verification.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/30 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-2.5">School</th>
                  <th className="px-5 py-2.5">Board</th>
                  <th className="px-5 py-2.5">Medium</th>
                  <th className="px-5 py-2.5">City</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {schools.map((school) => (
                  <tr
                    key={school.id}
                    className="transition-colors hover:bg-muted/25"
                  >
                    <td className="px-5 py-3 font-medium text-foreground">
                      <Link
                        href={`/schools/${school.slug}`}
                        className="hover:underline underline-offset-4"
                      >
                        {school.name}
                      </Link>
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {school.board}
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {school.medium}
                    </td>
                    <td className="px-5 py-3 text-muted-foreground">
                      {school.location?.city ?? "—"}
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
