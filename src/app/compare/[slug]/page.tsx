import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { cacheLife, cacheTag } from "next/cache";
import { ArrowRight } from "lucide-react";
import { getPublishedSchoolsWithFeeSummary } from "@/lib/data/schools";
import { formatInrFee } from "@/lib/fees/grouping";
import { buildCuratedCompareMetadata } from "@/lib/seo";
import { buildCompareUrl } from "@/lib/compare/compare-selection";
import {
  CURATED_COMPARE_PAGES,
  getCuratedCompareBySlug,
  selectCuratedCompareSchools,
  type CuratedCompareDefinition,
} from "@/lib/seo/curated-compares";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { CuratedCompareViewTracker } from "@/components/public/curated-compare-view-tracker";

export function generateStaticParams() {
  return CURATED_COMPARE_PAGES.map((c) => ({ slug: c.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const def = getCuratedCompareBySlug(slug);
  if (!def) {
    return {
      title: "Comparison Not Found | ShalaCheck",
      robots: { index: false, follow: false },
    };
  }
  return buildCuratedCompareMetadata({
    slug: def.slug,
    title: def.title,
    description: def.description,
  });
}

function formatBoolCell(val: boolean | undefined): string {
  if (val === true) return "Yes";
  if (val === false) return "No";
  return "Data not available";
}

async function CuratedCompareView({ def }: { def: CuratedCompareDefinition }) {
  "use cache";
  cacheLife("hours");
  cacheTag("schools");

  const allSchools = await getPublishedSchoolsWithFeeSummary();
  const schools = selectCuratedCompareSchools(allSchools, def);
  const interactiveHref = buildCompareUrl(schools.slice(0, 4).map((s) => s.slug));

  const otherCurated = CURATED_COMPARE_PAGES.filter((c) => c.slug !== def.slug);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <CuratedCompareViewTracker
        curatedSlug={def.slug}
        schoolCount={schools.length}
      />
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 space-y-8">
        <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground underline-offset-4 hover:underline">
            Home
          </Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <Link href="/compare" className="hover:text-foreground underline-offset-4 hover:underline">
            Compare
          </Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <span className="font-medium text-foreground">{def.heading}</span>
        </nav>

        <header className="space-y-4 border-b border-border pb-6">
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
            {def.heading}
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-muted-foreground">
            {def.intro}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-1">
            {schools.length >= 2 && (
              <Link
                href={interactiveHref}
                className="inline-flex h-10 items-center gap-2 border border-foreground bg-foreground px-4 text-sm font-medium text-background transition-colors hover:bg-foreground/90"
              >
                <span>Customize in interactive compare</span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            )}
            <Link
              href={def.parentLandingHref}
              className="inline-flex h-10 items-center border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              {def.parentLandingLabel}
            </Link>
          </div>
        </header>

        {schools.length === 0 ? (
          <div className="border border-dashed border-border bg-card p-10 text-center space-y-3">
            <p className="text-sm font-medium text-foreground">
              Not enough published schools with verified data yet
            </p>
            <p className="mx-auto max-w-md text-xs text-muted-foreground">
              This comparison updates automatically once published schools in
              this category have verified fee schedules or official UDISE+/CBSE
              disclosures.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto border border-border bg-card">
            <table className="w-full min-w-[640px] border-collapse text-left text-xs">
              <caption className="sr-only">{def.heading}</caption>
              <thead className="border-b border-border bg-muted/30">
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-10 min-w-[160px] border-r border-border bg-muted/30 px-4 py-3 font-mono text-[10px] uppercase tracking-wider text-muted-foreground"
                  >
                    Metric
                  </th>
                  {schools.map((school) => (
                    <th
                      key={school.id}
                      scope="col"
                      className="min-w-[170px] px-4 py-3 align-top"
                    >
                      <Link
                        href={`/schools/${school.slug}`}
                        className="font-display text-sm font-medium text-foreground underline-offset-4 hover:underline"
                      >
                        {school.name}
                      </Link>
                      <p className="mt-0.5 font-mono text-[10px] font-normal text-muted-foreground">
                        {school.city}
                      </p>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 border-r border-border bg-card px-4 py-3 font-medium text-foreground"
                  >
                    Board / medium
                  </th>
                  {schools.map((s) => (
                    <td key={s.id} className="px-4 py-3 text-muted-foreground">
                      {s.board} · {s.medium}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 border-r border-border bg-card px-4 py-3 font-medium text-foreground"
                  >
                    Fee headline
                  </th>
                  {schools.map((s) => (
                    <td
                      key={s.id}
                      className="px-4 py-3 font-mono tabular-nums text-foreground"
                    >
                      {s.feeSummary
                        ? s.feeSummary.minFee === s.feeSummary.maxFee
                          ? `${formatInrFee(s.feeSummary.minFee)} (${s.feeSummary.year})`
                          : `${formatInrFee(s.feeSummary.minFee)}–${formatInrFee(s.feeSummary.maxFee)} (${s.feeSummary.year})`
                        : "Data not available"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 border-r border-border bg-card px-4 py-3 font-medium text-foreground"
                  >
                    Fee gap (parent-reported)
                  </th>
                  {schools.map((s) => (
                    <td key={s.id} className="px-4 py-3 text-muted-foreground">
                      {s.feeGapSummary || "Data not available"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 border-r border-border bg-card px-4 py-3 font-medium text-foreground"
                  >
                    PTR
                  </th>
                  {schools.map((s) => (
                    <td
                      key={s.id}
                      className="px-4 py-3 font-mono tabular-nums text-foreground"
                    >
                      {typeof s.ptr === "number"
                        ? `${s.ptr}:1`
                        : "Data not available"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 border-r border-border bg-card px-4 py-3 font-medium text-foreground"
                  >
                    Teachers
                  </th>
                  {schools.map((s) => (
                    <td
                      key={s.id}
                      className="px-4 py-3 font-mono tabular-nums text-foreground"
                    >
                      {typeof s.totalTeachers === "number"
                        ? s.totalTeachers.toLocaleString("en-IN")
                        : "Data not available"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 border-r border-border bg-card px-4 py-3 font-medium text-foreground"
                  >
                    Campus area
                  </th>
                  {schools.map((s) => (
                    <td
                      key={s.id}
                      className="px-4 py-3 font-mono tabular-nums text-foreground"
                    >
                      {typeof s.campusAreaSqm === "number"
                        ? `${s.campusAreaSqm.toLocaleString("en-IN")} sq m`
                        : "Data not available"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 border-r border-border bg-card px-4 py-3 font-medium text-foreground"
                  >
                    Library / playground / CCTV
                  </th>
                  {schools.map((s) => (
                    <td key={s.id} className="px-4 py-3 text-muted-foreground">
                      Lib: {formatBoolCell(s.keyFacilities?.library)} · Play:{" "}
                      {formatBoolCell(s.keyFacilities?.playground)} · CCTV:{" "}
                      {formatBoolCell(s.keyFacilities?.cctv)}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 border-r border-border bg-card px-4 py-3 font-medium text-foreground"
                  >
                    Official score
                  </th>
                  {schools.map((s) => (
                    <td
                      key={s.id}
                      className="px-4 py-3 font-mono tabular-nums text-foreground"
                    >
                      {s.officialScore?.status === "scored" &&
                      s.officialScore.score !== null
                        ? `${s.officialScore.score}/100`
                        : "Data not available"}
                    </td>
                  ))}
                </tr>
                <tr>
                  <th
                    scope="row"
                    className="sticky left-0 border-r border-border bg-card px-4 py-3 font-medium text-foreground"
                  >
                    Parent score (not official)
                  </th>
                  {schools.map((s) => (
                    <td
                      key={s.id}
                      className="px-4 py-3 font-mono tabular-nums text-foreground"
                    >
                      {s.parentScore?.kind === "score"
                        ? `${s.parentScore.average.toFixed(1)}/5 (n=${s.parentScore.reviewCount})`
                        : s.parentScore?.kind === "count_only"
                          ? `Not enough reviews yet (${s.parentScore.reviewCount} of 5)`
                          : "Data not available"}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
          </div>
        )}

        <section className="border-t border-border pt-8 space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            More curated comparisons
          </h2>
          <div className="flex flex-wrap gap-3">
            {otherCurated.map((c) => (
              <Link
                key={c.slug}
                href={`/compare/${c.slug}`}
                className="inline-flex h-9 items-center border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                {c.heading.replace(" — Side-by-Side Comparison", "")}
              </Link>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}

export default async function CuratedComparePage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const def = getCuratedCompareBySlug(slug);
  if (!def) notFound();
  return <CuratedCompareView def={def} />;
}
