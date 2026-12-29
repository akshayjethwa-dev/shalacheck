// src/app/schools/[slug]/page.tsx
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronDown, ShieldCheck, ArrowUpRight } from "lucide-react";
import {
  getPublishedFeeSchedules,
  getPublishedSchools,
  getSchoolBySlug,
  getVerifiedParentReportsForSchool,
} from "@/lib/data/schools";
import {
  computeScheduleGrouping,
  formatInrFee,
} from "@/lib/fees/grouping";
import { computeLastVerifiedDateLabel } from "@/lib/fees/trend";
import {
  computeFeeGap,
  pickPrimaryFrcReference,
} from "@/lib/fees/fee-gap";
import {
  FEE_SOURCE_TYPE_LABELS,
  formatScheduleLabel,
} from "@/lib/schemas/fee-schedule";
import { FeeTrendSparkline } from "@/components/public/fee-trend-sparkline";
import { FeeGapBlock } from "@/components/public/fee-gap-block";
import { CostEstimator } from "@/components/public/cost-estimator";
import {
  buildSchoolEducationalOrgJsonLd,
  buildSchoolMetadata,
  serializeJsonLd,
} from "@/lib/seo";
import type { FeeSchedule } from "@/types";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const school = await getSchoolBySlug(slug);
  if (!school) {
    return {
      title: "School Not Found | ShalaCheck",
      description:
        "This school profile is unpublished or unavailable. Browse published Gujarat schools and FRC fee records on ShalaCheck.",
      robots: { index: false, follow: false },
    };
  }
  const schedules = await getPublishedFeeSchedules(school.id, school.slug);
  return buildSchoolMetadata(school, schedules);
}

export async function generateStaticParams() {
  const schools = await getPublishedSchools();
  // Cache Components requires at least one param for build-time validation.
  // If no schools are published yet, return a placeholder slug so the
  // build can validate the route shape. Unlisted paths still render at
  // request time.
  if (schools.length === 0) {
    return [{ slug: "placeholder" }];
  }
  return schools.map((s) => ({ slug: s.slug }));
}

function getClaimBadgeText(claimStatus: "unclaimed" | "claimed" | "verified"): string {
  if (claimStatus === "claimed") {
    return "Claimed — school can reply with documentation";
  }
  if (claimStatus === "verified") {
    return "Verified school";
  }
  return "Unclaimed profile";
}

function getAcademicStartYearNow(): number {
  const now = new Date();
  // Indian academic year starts in April (month index 3)
  return now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
}

async function TrendAndEstimatorSlot({
  schedule,
  slug,
  sourceLabel,
  searchParamsPromise,
}: {
  schedule: FeeSchedule;
  slug: string;
  sourceLabel: string;
  searchParamsPromise: Promise<{ std?: string; schedule?: string }>;
}) {
  const sp = await searchParamsPromise;
  const selectedStd =
    sp.schedule === schedule.id || !sp.schedule ? sp.std ?? null : null;

  return (
    <FeeTrendSparkline
      schedule={schedule}
      scheduleSlug={slug}
      selectedStandardId={selectedStd}
      sourceLabel={sourceLabel}
    />
  );
}

async function DynamicCostEstimatorSlot({
  schedules,
  searchParamsPromise,
}: {
  schedules: FeeSchedule[];
  searchParamsPromise: Promise<{ std?: string; schedule?: string }>;
}) {
  // Reading searchParams places this dynamic time read outside static prerender
  await searchParamsPromise;
  return (
    <CostEstimator
      schedules={schedules}
      currentAcademicStartYear={getAcademicStartYearNow()}
    />
  );
}

function TrendSkeleton() {
  return (
    <div className="border border-border bg-card p-6 space-y-4">
      <div className="h-5 w-48 bg-muted/60" />
      <div className="h-44 w-full bg-muted/30" />
      <div className="h-4 w-3/4 bg-muted/40" />
    </div>
  );
}

export default async function SchoolPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ std?: string; schedule?: string }>;
}) {
  const { slug } = await params;
  const school = await getSchoolBySlug(slug);
  if (!school) notFound();

  const [feeSchedules, verifiedReports] = await Promise.all([
    getPublishedFeeSchedules(school.id, school.slug),
    getVerifiedParentReportsForSchool(school.id, school.slug),
  ]);

  const titleHeading = school.location.city
    ? `${school.name}, ${school.location.city}`
    : school.name;

  const lastVerifiedLabel = computeLastVerifiedDateLabel(
    school.updatedAt,
    feeSchedules
  );

  const frcReference = pickPrimaryFrcReference(feeSchedules);
  const feeGap = computeFeeGap(verifiedReports, frcReference);
  const jsonLd = buildSchoolEducationalOrgJsonLd(school);

  return (
    <div className="min-h-screen bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <header className="border-b border-border bg-background">
        <nav
          aria-label="Page navigation"
          className="mx-auto flex h-14 max-w-5xl items-center justify-between gap-4 px-6 text-xs"
        >
          <Link
            href="/"
            className="font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            ← Back to directory
          </Link>
          <div className="flex items-center gap-6">
            <Link
              href="/#how-we-verify"
              className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground whitespace-nowrap shrink-0"
            >
              How we verify
            </Link>
          </div>
        </nav>
      </header>

      <article className="mx-auto max-w-5xl px-6 py-10 space-y-10">
        {/* S5.1 Header with source labels */}
        <header className="space-y-4 border-b border-border pb-8">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center border border-border bg-muted/40 px-2.5 py-0.5 font-medium text-foreground">
              {school.board}
            </span>
            <span className="inline-flex items-center border border-border bg-muted/40 px-2.5 py-0.5 font-medium text-foreground">
              {school.medium}
            </span>
            <span
              className={`inline-flex items-center gap-1.5 border px-2.5 py-0.5 font-medium ${
                school.claimStatus === "claimed" ||
                school.claimStatus === "verified"
                  ? "border-foreground/30 bg-foreground/5 text-foreground"
                  : "border-border bg-background text-muted-foreground"
              }`}
            >
              {(school.claimStatus === "claimed" ||
                school.claimStatus === "verified") && (
                <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {getClaimBadgeText(school.claimStatus)}
            </span>
          </div>

          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl text-balance">
            {titleHeading}
          </h1>

          {school.address && (
            <p className="text-sm text-muted-foreground">{school.address}</p>
          )}

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1 text-xs text-muted-foreground">
            <p className="font-mono">
              Last verified:{" "}
              <span className="text-foreground">
                {lastVerifiedLabel ?? "Not yet recorded"}
              </span>
            </p>
            <p className="font-mono">
              Source: Official school profile &amp; published disclosures
            </p>
          </div>
        </header>

        {/* Quick in-page jump links */}
        {!school.frcNotApplicable && feeSchedules.length > 0 && (
          <nav
            aria-label="On this page"
            className="flex flex-wrap items-center gap-x-6 gap-y-2 border-b border-border pb-4 text-xs text-muted-foreground"
          >
            <a
              href="#current-fees"
              className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              Current year fees
            </a>
            <a
              href="#fee-gap"
              className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              Fee gap
            </a>
            <a
              href="#cost-estimator"
              className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              Cost estimator
            </a>
          </nav>
        )}

        {/* Fee schedules: View A (default), View B (trend), View C (collapsed full matrix) */}
        <div id="current-fees" className="scroll-mt-20 space-y-12">
          {school.frcNotApplicable ? (
            <section className="border border-border bg-card p-6 space-y-2">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="font-display text-xl font-medium text-foreground">
                  FRC fee schedule not applicable
                </h2>
                <p className="font-mono text-[11px] text-muted-foreground">
                  Source: Admin-verified exemption record
                </p>
              </div>
              {school.frcNotApplicableReason && (
                <p className="text-sm text-muted-foreground">
                  {school.frcNotApplicableReason}
                </p>
              )}
            </section>
          ) : feeSchedules.length === 0 ? (
            <section className="border border-dashed border-border bg-card p-8 text-center space-y-2">
              <h2 className="font-display text-lg font-medium text-foreground">
                No fee schedules published yet
              </h2>
              <p className="text-sm text-muted-foreground">
                Fee data for this school has not been published yet.
              </p>
              <p className="font-mono text-[11px] text-muted-foreground pt-1">
                Source: ShalaCheck public ledger
              </p>
            </section>
          ) : (
            feeSchedules.map((schedule) => {
              const label = formatScheduleLabel(
                schedule.board,
                schedule.medium,
                schedule.stream
              );
              const sourceLabel = FEE_SOURCE_TYPE_LABELS[schedule.source.type];
              const grouping = computeScheduleGrouping(
                schedule.years,
                schedule.standards
              );

              return (
                <section key={schedule.id} className="space-y-6">
                  <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
                    <h2 className="font-display text-2xl font-medium tracking-tight text-foreground">
                      {label}
                    </h2>
                    <p className="font-mono text-xs text-muted-foreground">
                      Source: {sourceLabel}
                    </p>
                  </div>

                  {/* S5.2 View A — Current year grouped table (Default) */}
                  <div className="border border-border bg-card">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border bg-muted/20 px-5 py-3.5">
                      <h3 className="text-sm font-semibold text-foreground">
                        {grouping.effectiveYear
                          ? grouping.usedFallback
                            ? `Latest approved year: ${grouping.effectiveYear}`
                            : `Approved fees — ${grouping.effectiveYear}`
                          : "Current year approved fees"}
                      </h3>
                      {grouping.usedFallback && grouping.declaredLatestYear && (
                        <p className="text-xs text-muted-foreground">
                          {grouping.declaredLatestYear} is not yet approved for
                          all standards
                        </p>
                      )}
                    </div>

                    {grouping.status === "grouped" &&
                    grouping.groups.length > 0 ? (
                      <div className="overflow-x-auto">
                        <table className="w-full border-collapse text-left text-sm">
                          <caption className="sr-only">
                            Grouped fee table for {label} (
                            {grouping.effectiveYear})
                          </caption>
                          <thead className="border-b border-border bg-muted/10 text-xs text-muted-foreground">
                            <tr>
                              <th scope="col" className="px-5 py-3 font-medium">
                                Standards group
                              </th>
                              <th
                                scope="col"
                                className="px-5 py-3 font-medium text-right whitespace-nowrap"
                              >
                                Annual tuition ({grouping.effectiveYear})
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border">
                            {grouping.groups.map((group) => (
                              <tr key={group.key}>
                                <th
                                  scope="row"
                                  className="px-5 py-3.5 font-normal text-foreground align-top"
                                >
                                  <span className="font-medium">
                                    {group.standardsLabel}
                                  </span>{" "}
                                  <span className="text-xs text-muted-foreground">
                                    ({group.standards.length}{" "}
                                    {group.standards.length === 1
                                      ? "standard"
                                      : "standards"}
                                    )
                                  </span>
                                  {group.historyNote && (
                                    <p className="mt-1 text-xs text-muted-foreground">
                                      {group.historyNote}
                                    </p>
                                  )}
                                </th>
                                <td className="px-5 py-3.5 text-right font-mono font-medium text-foreground whitespace-nowrap tabular-nums align-top">
                                  {formatInrFee(group.value)}
                                </td>
                              </tr>
                            ))}
                            {grouping.pending.length > 0 && (
                              <tr className="bg-muted/10">
                                <th
                                  scope="row"
                                  className="px-5 py-3.5 font-normal text-muted-foreground"
                                >
                                  {grouping.pending
                                    .map((p) => p.standard.name)
                                    .join(", ")}
                                </th>
                                <td className="px-5 py-3.5 text-right text-xs text-muted-foreground whitespace-nowrap">
                                  Not yet approved for {grouping.effectiveYear}
                                </td>
                              </tr>
                            )}
                          </tbody>
                        </table>
                      </div>
                    ) : grouping.status === "single" &&
                      grouping.singleStandard ? (
                      <div className="flex flex-wrap items-center justify-between gap-4 px-5 py-4">
                        <div>
                          <p className="text-sm font-medium text-foreground">
                            {grouping.singleStandard.standard.name}
                          </p>
                          {grouping.singleStandard.notYetApprovedFor && (
                            <p className="text-xs text-muted-foreground">
                              Not yet approved for{" "}
                              {grouping.singleStandard.notYetApprovedFor}
                            </p>
                          )}
                        </div>
                        <p className="font-mono text-lg font-medium text-foreground tabular-nums">
                          {grouping.singleStandard.value !== null
                            ? formatInrFee(grouping.singleStandard.value)
                            : "Not yet approved"}
                        </p>
                      </div>
                    ) : (
                      <p className="px-5 py-6 text-sm text-muted-foreground">
                        Fee values have not yet been approved for this schedule.
                      </p>
                    )}

                    <div className="border-t border-border bg-muted/10 px-5 py-3.5 space-y-2">
                      <p className="text-xs font-medium text-foreground">
                        FRC-approved tuition ceiling only. Transport, uniform,
                        books, activity and exam fees are NOT included.
                      </p>
                      {schedule.notes.length > 0 && (
                        <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground">
                          {schedule.notes.map((note, idx) => (
                            <li key={`${schedule.id}-note-${idx}`}>{note}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </div>

                  {/* S5.3 View B — Fee trend (Server-rendered SVG sparkline, zero client JS) */}
                  <Suspense fallback={<TrendSkeleton />}>
                    <TrendAndEstimatorSlot
                      schedule={schedule}
                      slug={school.slug}
                      sourceLabel={sourceLabel}
                      searchParamsPromise={searchParams}
                    />
                  </Suspense>

                  {/* S5.4 View C — Full matrix (Collapsed <details>, crawlable by Google) */}
                  {schedule.years.length > 0 &&
                    schedule.standards.length > 0 && (
                      <details className="group border border-border bg-card">
                        <summary className="flex cursor-pointer list-none items-center justify-between gap-4 px-5 py-4 text-sm font-medium text-foreground transition-colors hover:bg-muted/20">
                          <span>
                            View full {schedule.years.length}-year fee matrix (
                            {schedule.standards.length}{" "}
                            {schedule.standards.length === 1
                              ? "standard"
                              : "standards"}
                            )
                          </span>
                          <ChevronDown
                            className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
                            aria-hidden="true"
                          />
                        </summary>
                        <div className="border-t border-border">
                          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/10 px-5 py-2.5 text-[11px] text-muted-foreground">
                            <span>
                              All amounts in INR per academic year. Blank orders
                              are listed as &ldquo;Not yet approved.&rdquo;
                            </span>
                            <span className="font-mono">
                              Source: {sourceLabel}
                            </span>
                          </div>
                          <div className="overflow-x-auto">
                            <table className="w-full border-collapse text-left text-xs">
                              <caption className="sr-only">
                                Full historical fee matrix for {label} across{" "}
                                {schedule.years.join(", ")}
                              </caption>
                              <thead className="border-b border-border bg-muted/30 text-muted-foreground">
                                <tr>
                                  <th
                                    scope="col"
                                    className="sticky left-0 bg-muted/30 px-4 py-3 font-medium whitespace-nowrap"
                                  >
                                    Standard
                                  </th>
                                  {schedule.years.map((year) => (
                                    <th
                                      key={year}
                                      scope="col"
                                      className="px-3 py-3 text-right font-mono font-medium whitespace-nowrap tabular-nums"
                                    >
                                      {year}
                                    </th>
                                  ))}
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border">
                                {schedule.standards.map((std) => (
                                  <tr
                                    key={std.id}
                                    className="hover:bg-muted/20"
                                  >
                                    <th
                                      scope="row"
                                      className="sticky left-0 bg-card px-4 py-2.5 font-medium text-foreground whitespace-nowrap"
                                    >
                                      {std.name}
                                    </th>
                                    {schedule.years.map((year, colIdx) => {
                                      const cell = std.fees[colIdx] ?? null;
                                      return (
                                        <td
                                          key={`${std.id}-${year}`}
                                          className={`px-3 py-2.5 text-right whitespace-nowrap ${
                                            cell === null
                                              ? "text-[11px] text-muted-foreground"
                                              : "font-mono text-foreground tabular-nums"
                                          }`}
                                        >
                                          {cell === null
                                            ? "Not yet approved"
                                            : formatInrFee(cell)}
                                        </td>
                                      );
                                    })}
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        </div>
                      </details>
                    )}
                </section>
              );
            })
          )}
        </div>

        {/* S5.5 The Fee Gap Block */}
        <FeeGapBlock
          result={feeGap}
          scheduleLabel={frcReference?.scheduleLabel ?? null}
        />

        {/* S5.6 Cost estimator (client-side only) */}
        {!school.frcNotApplicable && feeSchedules.length > 0 && (
          <Suspense fallback={null}>
            <DynamicCostEstimatorSlot
              schedules={feeSchedules}
              searchParamsPromise={searchParams}
            />
          </Suspense>
        )}

        {/* S5.7 Claim CTA */}
        <section
          aria-label="School profile ownership"
          className="border border-border bg-muted/15 p-6 sm:flex sm:items-center sm:justify-between sm:gap-6"
        >
          {school.claimStatus === "unclaimed" ? (
            <>
              <div className="space-y-1">
                <h2 className="font-display text-lg font-medium text-foreground">
                  Represent this school?
                </h2>
                <p className="text-sm text-muted-foreground">
                  Claiming lets you publish official clarifications alongside
                  historical FRC orders and parent reports.
                </p>
              </div>
              <Link
                href={`/schools/${school.slug}/claim`}
                className="mt-4 inline-flex h-10 shrink-0 items-center justify-center gap-1.5 border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap sm:mt-0"
              >
                Is this your school? Claim this profile
                <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </>
          ) : (
            <div className="flex items-start gap-3">
              <ShieldCheck
                className="mt-0.5 h-5 w-5 shrink-0 text-foreground"
                aria-hidden="true"
              />
              <div className="space-y-1">
                <h2 className="font-display text-lg font-medium text-foreground">
                  {getClaimBadgeText(school.claimStatus)}
                </h2>
                <p className="text-sm text-muted-foreground">
                  Authorized school representatives can respond to reported fee
                  gaps with documentary proof. Historical records remain public
                  under the no-pay-to-delete rule.
                </p>
              </div>
            </div>
          )}
        </section>

        <footer className="border-t border-border pt-6 text-xs text-muted-foreground">
          <p>
            Fee records are separated into official FRC orders, school-submitted
            disclosures, and parent-reported data. Read about our 3 data layers
            and the no-pay-to-delete rule in{" "}
            <Link
              href="/#how-we-verify"
              className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
            >
              How we verify
            </Link>
            .
          </p>
        </footer>
      </article>
    </div>
  );
}