import { Suspense } from "react";
import type { Metadata } from "next";
import { getPublishedSchoolsWithFeeSummary } from "@/lib/data/schools";
import { parseFitProfileFromParams } from "@/lib/fit/fit-score";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { SchoolFitFinder } from "@/components/public/school-fit-finder";
import { buildStaticPageMetadata } from "@/lib/seo";

type FitSearchParams = Promise<Record<string, string | string[] | undefined>>;

export const metadata: Metadata = buildStaticPageMetadata({
  path: "/fit",
  title: "School Fit Finder — Rank Schools by Your Priorities | ShalaCheck",
  description:
    "Set priority weights for budget, teaching, safety, commute, activities, and low academic pressure to get a ranked shortlist with clear explanations.",
});

async function FitContent({
  searchParamsPromise,
}: {
  searchParamsPromise: FitSearchParams;
}) {
  const [schools, sp] = await Promise.all([
    getPublishedSchoolsWithFeeSummary(),
    searchParamsPromise,
  ]);
  const { profile, hasExplicitParams } = parseFitProfileFromParams(sp);

  return (
    <SchoolFitFinder
      schools={schools}
      initialProfile={profile}
      hasExplicitParams={hasExplicitParams}
    />
  );
}

export default function FitPage({
  searchParams,
}: {
  searchParams: FitSearchParams;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 space-y-8">
        <header className="max-w-3xl space-y-3 border-b border-border pb-6">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            School Fit · Priority Weights
          </p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl text-balance">
            Find schools that match what matters most to your family.
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Weight budget, teaching, safety, commute, activities, and low
            academic pressure from 0 to 5. Every missing factor is excluded
            rather than scored as zero, and every ranking explains why it
            matches.
          </p>
        </header>

        <Suspense
          fallback={
            <div className="border border-border bg-card p-8 text-sm text-muted-foreground">
              Loading School Fit Finder…
            </div>
          }
        >
          <FitContent searchParamsPromise={searchParams} />
        </Suspense>
      </main>

      <SiteFooter />
    </div>
  );
}
