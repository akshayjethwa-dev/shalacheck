import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight, ShieldCheck } from "lucide-react";
import { getPublishedSchools } from "@/lib/data/schools";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { buildStaticPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildStaticPageMetadata({
  path: "/claim",
  title: "Claim Your School Profile | ShalaCheck",
  description:
    "Claim your school profile on ShalaCheck to share verified fees, infrastructure, teacher-student ratio, and official disclosures alongside public records.",
});

export default async function ClaimDirectoryPage() {
  const schools = await getPublishedSchools();
  const unclaimedSchools = schools.filter((s) => s.claimStatus === "unclaimed");

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12 space-y-10">
        <header className="max-w-3xl space-y-3 border-b border-border pb-6">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            School right-of-reply
          </p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl text-balance">
            Claim your school profile on ShalaCheck.
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Authorized school representatives can verify ownership to submit
            official disclosures, infrastructure updates, teacher counts, and
            fee circulars as an attributed{" "}
            <span className="font-medium text-foreground">School Submitted</span>{" "}
            layer alongside public records.
          </p>
        </header>

        <section className="flex items-start gap-3 border border-border bg-muted/15 p-5 text-sm">
          <ShieldCheck
            className="mt-0.5 h-4 w-4 shrink-0 text-foreground"
            aria-hidden="true"
          />
          <p className="leading-relaxed text-muted-foreground">
            Under our{" "}
            <Link
              href="/how-we-verify"
              className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
            >
              no-pay-to-delete rule
            </Link>
            , claiming a profile lets you add official context and documents —
            it never removes historical regulatory orders or verified parent
            records.
          </p>
        </section>

        <section aria-labelledby="unclaimed-heading" className="space-y-4">
          <h2
            id="unclaimed-heading"
            className="font-display text-2xl font-medium text-foreground"
          >
            Select your school to submit a claim
          </h2>

          {unclaimedSchools.length === 0 ? (
            <div className="border border-dashed border-border bg-card px-6 py-12 text-center space-y-2">
              <p className="font-display text-lg font-medium text-foreground">
                No unclaimed published profiles right now
              </p>
              <p className="mx-auto max-w-md text-sm text-muted-foreground">
                When unclaimed school profiles are published in Anand and
                Vallabh Vidyanagar, they will appear here with a direct claim
                link.
              </p>
              <div className="pt-3">
                <Link
                  href="/#directory"
                  className="text-sm font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
                >
                  Browse schools directory
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              {unclaimedSchools.map((school) => (
                <Link
                  key={school.id}
                  href={`/schools/${school.slug}/claim`}
                  className="group flex items-start justify-between gap-4 border border-border bg-card p-5 transition-colors hover:border-foreground/40"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="font-display text-lg font-medium text-foreground group-hover:underline underline-offset-4">
                      {school.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {school.board} · {school.medium}
                      {school.location.city ? ` · ${school.location.city}` : ""}
                    </p>
                  </div>
                  <ArrowUpRight
                    className="mt-1 h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          )}
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
