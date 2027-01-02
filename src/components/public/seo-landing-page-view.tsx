import Link from "next/link";
import { cacheLife, cacheTag } from "next/cache";
import { ArrowRight } from "lucide-react";
import { getPublishedSchoolsWithFeeSummary } from "@/lib/data/schools";
import { formatInrFee } from "@/lib/fees/grouping";
import {
  buildLandingIntroCopy,
  computeLandingCounts,
  filterSchoolsForLanding,
  type SeoLandingDefinition,
} from "@/lib/seo/landing-pages";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { AddToCompareButton } from "@/components/public/add-to-compare-button";
import { NoPaidEditsLink } from "@/components/public/no-paid-edits-link";

export async function generateLandingMetadata(def: SeoLandingDefinition) {
  const allSchools = await getPublishedSchoolsWithFeeSummary();
  const filtered = filterSchoolsForLanding(allSchools, def);
  const counts = computeLandingCounts(filtered);
  const description = buildLandingIntroCopy(def, counts).slice(0, 160);

  return {
    title: def.title,
    description,
    alternates: {
      canonical: def.path,
    },
    robots: {
      index: true,
      follow: true,
    },
    openGraph: {
      type: "website" as const,
      siteName: "ShalaCheck",
      title: def.title,
      description,
      url: def.path,
    },
    twitter: {
      card: "summary" as const,
      title: def.title,
      description,
    },
  };
}

export async function SeoLandingPageView({
  def,
}: {
  def: SeoLandingDefinition;
}) {
  "use cache";
  cacheLife("hours");
  cacheTag("schools");

  const allSchools = await getPublishedSchoolsWithFeeSummary();
  const schools = filterSchoolsForLanding(allSchools, def).sort((a, b) =>
    a.name.localeCompare(b.name)
  );
  const counts = computeLandingCounts(schools);
  const introCopy = buildLandingIntroCopy(def, counts);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10 space-y-10">
        <nav aria-label="Breadcrumb" className="text-xs text-muted-foreground">
          <Link href="/" className="hover:text-foreground underline-offset-4 hover:underline">
            Home
          </Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <Link href="/#directory" className="hover:text-foreground underline-offset-4 hover:underline">
            Schools
          </Link>
          <span className="mx-2" aria-hidden="true">/</span>
          <span className="text-foreground font-medium">{def.heading}</span>
        </nav>

        <header className="space-y-4 border-b border-border pb-8">
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
            {def.heading}
          </h1>
          <p className="max-w-3xl text-base leading-relaxed text-muted-foreground">
            {introCopy}
          </p>

          <dl className="grid grid-cols-2 gap-4 pt-2 sm:grid-cols-4">
            <div className="border border-border bg-card p-4">
              <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Published schools
              </dt>
              <dd className="mt-1 font-display text-2xl font-medium tabular-nums text-foreground">
                {counts.total}
              </dd>
            </div>
            <div className="border border-border bg-card p-4">
              <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                With official facts
              </dt>
              <dd className="mt-1 font-display text-2xl font-medium tabular-nums text-foreground">
                {counts.withOfficialFacts}
              </dd>
            </div>
            <div className="border border-border bg-card p-4">
              <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                With parent reviews
              </dt>
              <dd className="mt-1 font-display text-2xl font-medium tabular-nums text-foreground">
                {counts.withParentReviews}
              </dd>
            </div>
            <div className="border border-border bg-card p-4">
              <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                With fee data
              </dt>
              <dd className="mt-1 font-display text-2xl font-medium tabular-nums text-foreground">
                {counts.withFeeData}
              </dd>
            </div>
          </dl>

          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href={def.curatedCompareHref}
              className="inline-flex h-10 items-center gap-2 border border-foreground bg-foreground px-4 text-sm font-medium text-background transition-colors hover:bg-foreground/90"
            >
              <span>{def.curatedCompareLabel}</span>
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
            <Link
              href="/fit"
              className="inline-flex h-10 items-center border border-border bg-background px-4 text-sm font-medium text-foreground transition-colors hover:bg-muted"
            >
              Rank with Fit Finder
            </Link>
          </div>
        </header>

        <section aria-label={`${def.heading} directory`} className="space-y-4">
          {schools.length === 0 ? (
            <div className="border border-dashed border-border bg-card p-10 text-center space-y-3">
              <p className="text-sm font-medium text-foreground">
                No published {def.heading.toLowerCase()} yet
              </p>
              <p className="mx-auto max-w-md text-xs text-muted-foreground">
                We publish each school only after checking its address, fees, or
                official disclosures. Explore other pages below while records
                are verified.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
              {schools.map((school) => {
                const feeText = school.feeSummary
                  ? school.feeSummary.minFee === school.feeSummary.maxFee
                    ? formatInrFee(school.feeSummary.minFee)
                    : `${formatInrFee(school.feeSummary.minFee)}–${formatInrFee(school.feeSummary.maxFee)}`
                  : "Data not available";
                const officialText =
                  school.officialScore?.status === "scored" &&
                  school.officialScore.score !== null
                    ? `${school.officialScore.score}/100`
                    : "Data not available";
                const parentText =
                  school.parentScore?.kind === "score"
                    ? `${school.parentScore.average.toFixed(1)}/5 (n=${school.parentScore.reviewCount})`
                    : school.parentScore?.kind === "count_only"
                      ? `Not enough reviews (${school.parentScore.reviewCount} of 5)`
                      : "Data not available";

                return (
                  <article
                    key={school.id}
                    className="flex flex-col justify-between border border-border bg-card p-5 space-y-4"
                  >
                    <div className="space-y-2">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                        {school.board} · {school.medium} · {school.city}
                      </p>
                      <h2 className="font-display text-lg font-medium leading-snug text-foreground">
                        <Link
                          href={`/schools/${school.slug}`}
                          className="hover:underline underline-offset-4"
                        >
                          {school.name}
                        </Link>
                      </h2>

                      <dl className="grid grid-cols-2 gap-x-4 gap-y-2 pt-2 text-xs">
                        <div>
                          <dt className="text-muted-foreground">Annual fee</dt>
                          <dd className="font-mono font-medium tabular-nums text-foreground">
                            {feeText}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">PTR</dt>
                          <dd className="font-mono font-medium tabular-nums text-foreground">
                            {typeof school.ptr === "number"
                              ? `${school.ptr}:1`
                              : "Data not available"}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Official score</dt>
                          <dd className="font-mono font-medium tabular-nums text-foreground">
                            {officialText}
                          </dd>
                        </div>
                        <div>
                          <dt className="text-muted-foreground">Parent score</dt>
                          <dd className="font-mono font-medium tabular-nums text-foreground">
                            {parentText}
                          </dd>
                        </div>
                      </dl>
                    </div>

                    <div className="space-y-2.5 border-t border-border pt-3">
                      <div className="flex items-center justify-between gap-3">
                        <Link
                          href={`/schools/${school.slug}`}
                          className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                        >
                          View school profile
                        </Link>
                        <AddToCompareButton
                          schoolSlug={school.slug}
                          schoolName={school.name}
                          variant="card"
                        />
                      </div>
                      <NoPaidEditsLink />
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        <section className="border-t border-border pt-8 space-y-3">
          <h2 className="text-sm font-semibold text-foreground">
            Explore related pages
          </h2>
          <div className="flex flex-wrap gap-3">
            {def.relatedLinks.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className="inline-flex h-9 items-center border border-border bg-card px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted"
              >
                {link.label}
              </Link>
            ))}
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
