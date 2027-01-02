import { Suspense } from "react";
import type { Metadata } from "next";
import { getPublishedSchoolsWithFeeSummary } from "@/lib/data/schools";
import {
  MAX_COMPARE_SCHOOLS,
  parseCompareSlugsParam,
  resolveCompareSchools,
} from "@/lib/compare/compare-selection";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { SchoolCompareTool } from "@/components/public/school-compare-tool";
import { buildStaticPageMetadata } from "@/lib/seo";

type CompareSearchParams = Promise<{
  schools?: string | string[];
}>;

export async function generateMetadata({
  searchParams,
}: {
  searchParams: CompareSearchParams;
}): Promise<Metadata> {
  const sp = await searchParams;
  const slugs = parseCompareSlugsParam(sp.schools);
  const hasUserSelection = slugs.length > 0;

  return buildStaticPageMetadata({
    path: "/compare",
    title: "Compare Schools in Anand & Vallabh Vidyanagar | ShalaCheck",
    description:
      "Compare 2 to 4 schools in Anand and Vallabh Vidyanagar side by side on fees, PTR, teacher count, campus area, key facilities, official scores, and parent scores.",
    // User-generated `/compare?schools=...` pages are noindex to prevent thin-content indexing.
    // Curated comparison pages (Epic 13) use `buildCuratedCompareMetadata` and are indexable.
    robots: hasUserSelection
      ? { index: false, follow: true }
      : { index: true, follow: true },
  });
}

async function CompareContent({
  searchParamsPromise,
}: {
  searchParamsPromise: CompareSearchParams;
}) {
  const [schools, sp] = await Promise.all([
    getPublishedSchoolsWithFeeSummary(),
    searchParamsPromise,
  ]);
  const rawSlugs = parseCompareSlugsParam(sp.schools);
  const { validSchools, invalidSlugs } = resolveCompareSchools(
    rawSlugs,
    schools
  );

  return (
    <SchoolCompareTool
      schools={schools}
      initialSelectedSlugs={validSchools.map((s) => s.slug)}
      initialInvalidSlugs={invalidSlugs}
      syncUrl
    />
  );
}

export default function ComparePage({
  searchParams,
}: {
  searchParams: CompareSearchParams;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-12 space-y-8">
        <header className="max-w-3xl space-y-3 border-b border-border pb-6">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Side-by-side comparison
          </p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl text-balance">
            Compare up to {MAX_COMPARE_SCHOOLS} schools side by side.
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            Shortlist 2–{MAX_COMPARE_SCHOOLS} schools to compare board and
            medium, fees, fee gap, PTR, teacher count, campus area, key
            facilities, official score, parent score, and distance. Official and
            parent scores are always kept separate.
          </p>
        </header>

        <Suspense
          fallback={
            <div className="border border-border bg-card p-8 text-sm text-muted-foreground">
              Loading school comparison…
            </div>
          }
        >
          <CompareContent searchParamsPromise={searchParams} />
        </Suspense>
      </main>

      <SiteFooter />
    </div>
  );
}
