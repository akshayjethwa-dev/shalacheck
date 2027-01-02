// src/app/schools/[slug]/page.tsx
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  ArrowUpRight,
  Building2,
  ChevronDown,
  FileCheck2,
  Scale,
  ShieldCheck,
  Users,
} from "lucide-react";
import {
  getPublishedFeeSchedules,
  getPublishedSchools,
  getPublishedSchoolsWithFeeSummary,
  getSchoolBySlug,
  getVerifiedParentReportsForSchool,
} from "@/lib/data/schools";
import { getSchoolFactsForPublic } from "@/lib/data/school-facts";
import {
  getSchoolScoreForPublic,
  storedDocToOfficialScoreResult,
} from "@/lib/data/school-scores";
import { getPublishedReviewsForSchool } from "@/lib/data/public-reviews";
import { getReviewerSessionFromCookies } from "@/lib/reviewer/session";
import {
  groupSchoolFactsByYear,
  hasAnyFactField,
  type GroupedYearFacts,
} from "@/lib/schemas/school-facts";
import {
  computeScheduleGrouping,
  formatInrFee,
} from "@/lib/fees/grouping";
import { computeSchoolLatestFrcSummary } from "@/lib/fees/school-card-summary";
import { computeLastVerifiedDateLabel } from "@/lib/fees/trend";
import { TrackedClaimLink } from "@/components/public/tracked-claim-link";
import {
  computeFeeGap,
  pickPrimaryFrcReference,
} from "@/lib/fees/fee-gap";
import {
  FEE_SOURCE_TYPE_LABELS,
  formatScheduleLabel,
} from "@/lib/schemas/fee-schedule";
import {
  SCHOOL_TABS,
  buildSchoolTabHref,
  hasOfficialSchoolFacts,
  normalizeSchoolTab,
  type SchoolTabId,
} from "@/lib/schools/tabs";
import {
  MIN_REVIEWS_FOR_PARENT_SCORE,
  computeOfficialScoreFromFacts,
  computeParentScoreSummary,
} from "@/lib/schools/scores";
import {
  buildSchoolEducationalOrgJsonLd,
  buildSchoolFaqItems,
  buildSchoolFaqJsonLd,
  buildSchoolMetadata,
  getSiteUrl,
  serializeJsonLd,
} from "@/lib/seo";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { FeeTrendSparkline } from "@/components/public/fee-trend-sparkline";
import { FeeGapBlock } from "@/components/public/fee-gap-block";
import { BeyondTuitionBlock } from "@/components/public/beyond-tuition-block";
import { computeAncillaryCostsSummary } from "@/lib/fees/ancillary-costs";
import { CostEstimator } from "@/components/public/cost-estimator";
import { SchoolCompareTool } from "@/components/public/school-compare-tool";
import { SchoolFeedbackTrigger } from "@/components/public/school-feedback-trigger";
import { SchoolFactsDisplay } from "@/components/public/school-facts-display";
import { FactFreshnessMeta } from "@/components/public/fact-freshness-meta";
import { evaluateFactFreshness } from "@/lib/schools/freshness";
import { OfficialScorePanel } from "@/components/public/official-score-panel";
import { PublishedReviewsList } from "@/components/public/published-reviews-list";
import { ReviewScoreBreakdown } from "@/components/public/review-score-breakdown";
import { DayToDayRealityBlock } from "@/components/public/day-to-day-reality-block";
import { AddToCompareButton } from "@/components/public/add-to-compare-button";
import {
  computeReviewGroupAggregates,
  formatNotEnoughReviewsLabel,
  isCommunityRole,
} from "@/lib/reviews/bayesian-aggregate";
import { computeOperationalExperienceAggregate } from "@/lib/reviews/operational-aggregate";
import {
  CLASS_BAND_LABELS,
  ROLE_LABELS,
} from "@/lib/reviews/moderation";
import {
  computeSingleReviewAverage,
  parseReviewListQuery,
} from "@/lib/reviews/list-query";
import {
  SchoolDetailTabs,
  SchoolTabLink,
} from "@/components/public/school-detail-tabs";
import type { FeeSchedule, School, StoredSchoolScoreDoc } from "@/types";

type SchoolSearchParams = Promise<{
  tab?: string | string[];
  std?: string;
  schedule?: string;
  sort?: string | string[];
  role?: string | string[];
  classBand?: string | string[];
  rating?: string | string[];
  page?: string | string[];
}>;

export async function generateMetadata({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: SchoolSearchParams;
}): Promise<Metadata> {
  const [{ slug }, sp] = await Promise.all([params, searchParams]);
  const school = await getSchoolBySlug(slug);
  if (!school) {
    return {
      title: "School Not Found | ShalaCheck",
      description:
        "This school profile is unavailable. Explore Anand and Vallabh Vidyanagar schools by fees, infrastructure, and teacher-student ratio.",
      robots: { index: false, follow: false },
    };
  }
  const [schedules, verifiedReports, factRecords, storedScore] =
    await Promise.all([
      getPublishedFeeSchedules(school.id, school.slug),
      getVerifiedParentReportsForSchool(school.id, school.slug),
      getSchoolFactsForPublic(school.id, school.slug),
      getSchoolScoreForPublic(school.id, school.slug),
    ]);
  const latestFacts = groupSchoolFactsByYear(factRecords)[0]?.primary ?? null;
  const reviewCount = Math.max(
    verifiedReports.length,
    storedScore?.parent?.reviewCount ?? 0
  );
  const activeTab = normalizeSchoolTab(sp.tab);
  return buildSchoolMetadata(school, schedules, {
    reviewCount,
    ptr: latestFacts?.fields.ptr ?? null,
    tab: activeTab,
  });
}

export async function generateStaticParams() {
  const schools = await getPublishedSchools();
  if (schools.length === 0) {
    return [{ slug: "placeholder" }];
  }
  return schools.map((s) => ({ slug: s.slug }));
}

function getClaimBadgeText(
  claimStatus: "unclaimed" | "claimed" | "verified"
): string {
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
  return now.getUTCMonth() >= 3
    ? now.getUTCFullYear()
    : now.getUTCFullYear() - 1;
}

function formatHeadlineFee(
  school: School,
  schedules: FeeSchedule[]
): { headline: string; caption: string } {
  if (school.frcNotApplicable) {
    return {
      headline: "FRC not applicable",
      caption: school.frcNotApplicableReason || "Exempted from FRC orders",
    };
  }
  const summary = computeSchoolLatestFrcSummary(schedules);
  if (!summary) {
    return {
      headline: "Fee data not available",
      caption: `No published FRC order for ${school.board} (${school.medium}) yet`,
    };
  }
  const range =
    summary.minFee === summary.maxFee
      ? formatInrFee(summary.minFee)
      : `${formatInrFee(summary.minFee)} – ${formatInrFee(summary.maxFee)}`;
  return {
    headline: range,
    caption: `Latest FRC-approved tuition (${summary.year})`,
  };
}


async function TrendSlot({
  schedule,
  slug,
  sourceLabel,
  searchParamsPromise,
}: {
  schedule: FeeSchedule;
  slug: string;
  sourceLabel: string;
  searchParamsPromise: SchoolSearchParams;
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
  searchParamsPromise: SchoolSearchParams;
}) {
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

async function SchoolTabsSlot({
  school,
  feeSchedules,
  verifiedReportsCount,
  feeGap,
  ancillaryCosts,
  frcScheduleLabel,
  allSchools,
  groupedFacts,
  storedScore,
  searchParamsPromise,
}: {
  school: School;
  feeSchedules: FeeSchedule[];
  verifiedReportsCount: number;
  feeGap: ReturnType<typeof computeFeeGap>;
  ancillaryCosts: ReturnType<typeof computeAncillaryCostsSummary>;
  frcScheduleLabel: string | null;
  allSchools: Awaited<ReturnType<typeof getPublishedSchoolsWithFeeSummary>>;
  groupedFacts: GroupedYearFacts[];
  storedScore: StoredSchoolScoreDoc | null;
  searchParamsPromise: SchoolSearchParams;
}) {
  const sp = await searchParamsPromise;
  const initialTab = normalizeSchoolTab(sp.tab);
  const initialReviewQuery = parseReviewListQuery(sp);
  const siteUrl = getSiteUrl();
  const now = new Date();
  const reviewerSession = await getReviewerSessionFromCookies();
  const publishedReviews = await getPublishedReviewsForSchool(
    school.id,
    school.slug,
    reviewerSession.authenticated ? reviewerSession.reviewerId : undefined
  );
  const combinedExperienceCount = verifiedReportsCount + publishedReviews.length;

  const tabMeta = SCHOOL_TABS.reduce(
    (acc, tab) => {
      const metadata = buildSchoolMetadata(school, feeSchedules, {
        reviewCount: combinedExperienceCount,
        tab: tab.id,
      });
      acc[tab.id] = {
        title: String(metadata.title ?? `${school.name} | ShalaCheck`),
        canonicalUrl: `${siteUrl}${buildSchoolTabHref(school.slug, tab.id)}`,
      };
      return acc;
    },
    {} as Record<SchoolTabId, { title: string; canonicalUrl: string }>
  );

  const latestPrimaryFacts = groupedFacts[0]?.primary ?? null;
  const overviewTeachers =
    latestPrimaryFacts?.fields.teachersTotal ??
    school.infrastructure.totalTeachers;
  const overviewCampusSqm =
    latestPrimaryFacts?.fields.campusAreaSqm ??
    school.infrastructure.campusAreaSqm;
  const overviewPtr = latestPrimaryFacts?.fields.ptr;

  const feeHeadline = formatHeadlineFee(school, feeSchedules);
  const hasStructuredFacts = groupedFacts.some((g) => hasAnyFactField(g.primary));
  const hasFacts = hasStructuredFacts || hasOfficialSchoolFacts(school);
  const allFactRecords = groupedFacts.flatMap((g) => [
    g.primary,
    ...g.alternates,
  ]);
  const officialScore = storedScore
    ? storedDocToOfficialScoreResult(storedScore)
    : computeOfficialScoreFromFacts(allFactRecords);
  const latestOfficialRecord =
    allFactRecords.find(
      (rec) =>
        (rec.source === "UDISE+" || rec.source === "CBSE_DISCLOSURE") &&
        (!officialScore.academicYear ||
          rec.academicYear === officialScore.academicYear) &&
        (!officialScore.source || rec.source === officialScore.source)
    ) ??
    allFactRecords.find(
      (rec) => rec.source === "UDISE+" || rec.source === "CBSE_DISCLOSURE"
    ) ??
    null;
  const scoreRetrievedAt =
    storedScore?.official.retrievedAt ?? latestOfficialRecord?.retrievedAt;
  const scoreLastVerifiedAt =
    storedScore?.official.lastVerifiedAt ?? latestOfficialRecord?.lastVerifiedAt;
  const scoreSourceUrl =
    storedScore?.official.sourceUrl ?? latestOfficialRecord?.sourceUrl;
  const { parent: parentAggregate, community: communityAggregate } =
    computeReviewGroupAggregates(publishedReviews, now.toISOString(), {
      treatAllAsVerified: true,
      referenceMs: now.getTime(),
    });
  const parentScore = computeParentScoreSummary({
    reviewCount: parentAggregate.reviewCount,
    averageRating: parentAggregate.averageRating,
  });
  const operationalAggregate = computeOperationalExperienceAggregate(
    publishedReviews,
    { treatAllAsVerified: true, parentsOnly: true }
  );

  const peerSlug = allSchools.find((s) => s.slug !== school.slug)?.slug;
  const initialCompareSlugs = peerSlug
    ? [school.slug, peerSlug]
    : [school.slug];

  const overviewPanel = (
    <div className="space-y-8">
      {/* Fee headline + 3 key facts */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <div className="border border-border bg-card p-5 md:col-span-2">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Fee headline
          </p>
          <p className="mt-2 font-mono text-2xl font-medium tracking-tight text-foreground tabular-nums">
            {feeHeadline.headline}
          </p>
          <p className="mt-1.5 text-xs text-muted-foreground">
            {feeHeadline.caption}
          </p>
        </div>

        <div className="border border-border bg-card p-5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            PTR (student–teacher)
          </p>
          <p className="mt-2 font-mono text-lg font-medium text-foreground tabular-nums">
            {typeof overviewPtr === "number"
              ? `${overviewPtr}:1`
              : "Not yet reported"}
          </p>
          <div className="mt-1.5 text-xs text-muted-foreground">
            {typeof overviewPtr === "number" && latestPrimaryFacts ? (
              <FactFreshnessMeta
                source={
                  latestPrimaryFacts.fieldSources?.ptr ??
                  latestPrimaryFacts.source
                }
                academicYear={latestPrimaryFacts.academicYear}
                retrievedAt={latestPrimaryFacts.retrievedAt}
                lastVerifiedAt={latestPrimaryFacts.lastVerifiedAt}
                sourceUrl={
                  latestPrimaryFacts.fieldSourceUrls?.ptr ??
                  latestPrimaryFacts.sourceUrl
                }
                nowIso={now.toISOString()}
                compact
              />
            ) : (
              <span>Needs verified enrolment &amp; teacher count</span>
            )}
          </div>
        </div>

        <div className="border border-border bg-card p-5 space-y-3">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Teacher count
            </p>
            <p className="mt-1 font-mono text-lg font-medium text-foreground tabular-nums">
              {typeof overviewTeachers === "number" && overviewTeachers > 0
                ? overviewTeachers.toLocaleString("en-IN")
                : "Not reported"}
            </p>
          </div>
          <div className="border-t border-border pt-2.5">
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Campus area
            </p>
            <p className="mt-1 font-mono text-lg font-medium text-foreground tabular-nums">
              {typeof overviewCampusSqm === "number" && overviewCampusSqm > 0
                ? `${overviewCampusSqm.toLocaleString("en-IN")} sq m`
                : "Not reported"}
            </p>
          </div>
        </div>
      </div>

      {/* Eligibility cards for Official Score & Parent Score */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <div className="border border-border bg-card p-6 space-y-3">
          <div className="flex items-center justify-between gap-2 text-muted-foreground">
            <span className="font-mono text-[11px] uppercase tracking-wider">
              {officialScore.displayLabel}
            </span>
            <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
          </div>

          {officialScore.status === "scored" && officialScore.score !== null ? (
            <>
              <div className="flex items-baseline gap-2">
                <p className="font-mono text-3xl font-medium tracking-tight text-foreground tabular-nums">
                  {officialScore.score}
                  <span className="text-base text-muted-foreground">/100</span>
                </p>
                <span className="font-mono text-[11px] text-muted-foreground">
                  v{officialScore.methodologyVersion}
                  {officialScore.academicYear
                    ? ` · ${officialScore.academicYear}`
                    : ""}
                </span>
              </div>

              <div className="space-y-2 border-t border-border pt-3">
                {officialScore.components.map((comp) => (
                  <div
                    key={comp.id}
                    className="flex items-center justify-between gap-3 text-xs"
                  >
                    <span className="text-muted-foreground">{comp.title}</span>
                    <span className="font-mono font-medium text-foreground tabular-nums">
                      {comp.points !== null ? comp.points.toFixed(1) : "—"}/
                      {comp.weight}
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : officialScore.status === "insufficient_data" ? (
            <>
              <p className="font-display text-xl font-medium text-foreground">
                Insufficient official data
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Not computed because more than 50% of required fields are
                missing in:{" "}
                <span className="font-medium text-foreground">
                  {officialScore.insufficientComponents.join(", ")}
                </span>
                . Missing fields are never imputed as zero.
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-xl font-medium text-foreground">
                No official score yet
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                No UDISE+ or CBSE disclosure facts have been added for this
                school yet. Scores are never derived from parent reviews.
              </p>
            </>
          )}

          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs text-muted-foreground">
            {officialScore.status !== "no_official_facts" && (
              <SchoolTabLink
                tab="facts"
                className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
              >
                View full breakdown
              </SchoolTabLink>
            )}
            <Link
              href="/how-we-score"
              className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              Read scoring methodology (v{officialScore.methodologyVersion})
            </Link>
          </div>
        </div>

        <div className="border-2 border-border bg-card p-6 space-y-2.5">
          <div className="flex items-center justify-between gap-2 text-muted-foreground">
            <span className="font-mono text-[11px] uppercase tracking-wider">
              Parent-reported — not official
            </span>
            <Users className="h-4 w-4 shrink-0" aria-hidden="true" />
          </div>
          {parentScore.kind === "score" && parentAggregate.averageRating !== null ? (
            <>
              <div className="flex flex-wrap items-baseline gap-x-5 gap-y-2">
                <div className="flex items-baseline gap-2">
                  <p className="font-mono text-3xl font-medium tracking-tight text-foreground tabular-nums">
                    {parentAggregate.averageRating.toFixed(2)}
                    <span className="text-base text-muted-foreground">/5</span>
                  </p>
                  <span className="font-mono text-xs text-muted-foreground tabular-nums">
                    (n = {parentAggregate.reviewCount})
                  </span>
                </div>
                {parentAggregate.wouldRecommendPct !== null && (
                  <div className="border-l border-border pl-4">
                    <p className="font-mono text-xl font-medium text-foreground tabular-nums">
                      {parentAggregate.wouldRecommendPct}%
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      would recommend
                    </p>
                  </div>
                )}
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Verified parent reviews only · Bayesian adjusted (m=5, prior=3.5).
                Kept strictly separate from the Official Score.
              </p>
            </>
          ) : (
            <>
              <p className="font-display text-xl font-medium text-foreground">
                {formatNotEnoughReviewsLabel(parentAggregate.reviewCount)}
              </p>
              <p className="text-xs leading-relaxed text-muted-foreground">
                At least {MIN_REVIEWS_FOR_PARENT_SCORE} verified parent reviews
                are required before displaying a numeric Parent Score.
              </p>
            </>
          )}
          {communityAggregate.reviewCount > 0 && (
            <p className="pt-2 border-t border-border text-xs text-muted-foreground tabular-nums">
              Community Score (student, alumni &amp; teacher):{" "}
              {communityAggregate.reviewCount >= MIN_REVIEWS_FOR_PARENT_SCORE &&
              communityAggregate.averageRating !== null
                ? `${communityAggregate.averageRating.toFixed(2)}/5 (n = ${communityAggregate.reviewCount})`
                : formatNotEnoughReviewsLabel(communityAggregate.reviewCount)}
            </p>
          )}
          <div className="flex flex-wrap items-center gap-4 pt-1 text-xs">
            <SchoolTabLink
              tab="parent-experience"
              className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              View Parent Experience
            </SchoolTabLink>
            <Link
              href="/how-we-score#parent-score"
              className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
            >
              How Parent Score works
            </Link>
          </div>
        </div>
      </div>

      {/* Recent parent & community reviews preview on main school page */}
      {publishedReviews.length > 0 && (
        <section
          aria-labelledby="overview-recent-reviews-heading"
          className="space-y-3"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="space-y-0.5">
              <h2
                id="overview-recent-reviews-heading"
                className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
              >
                Recent reviews · Parent-reported — not official
              </h2>
            </div>
            <SchoolTabLink
              tab="parent-experience"
              className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              See all {publishedReviews.length}{" "}
              {publishedReviews.length === 1 ? "review" : "reviews"} &amp; filters
            </SchoolTabLink>
          </div>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            {publishedReviews.slice(0, 2).map((rev) => {
              const avg = computeSingleReviewAverage(rev.ratings);
              const excerpt = (rev.worksWell || rev.couldBeBetter).trim();
              const isComm = isCommunityRole(rev.role);
              return (
                <article
                  key={rev.id}
                  className="border border-border bg-card p-5 space-y-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">
                        {ROLE_LABELS[rev.role]}
                      </span>
                      {!isComm && (
                        <span className="border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                          Verified parent
                        </span>
                      )}
                      <span className="text-muted-foreground">
                        · {CLASS_BAND_LABELS[rev.childClassBand]}
                      </span>
                    </div>
                    {avg !== null && (
                      <span className="font-mono font-semibold tabular-nums text-foreground">
                        {avg.toFixed(1)}/5
                      </span>
                    )}
                  </div>
                  {excerpt && (
                    <p className="text-sm leading-relaxed text-muted-foreground line-clamp-3">
                      {excerpt}
                    </p>
                  )}
                  <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      {new Intl.DateTimeFormat("en-IN", {
                        day: "numeric",
                        month: "short",
                        year: "numeric",
                      }).format(new Date(rev.createdAt))}
                    </span>
                    <span>Helpful ({rev.helpfulCount})</span>
                  </div>
                </article>
              );
            })}
          </div>
        </section>
      )}

      {/* CTA buttons to full tabs */}
      <section aria-label="Explore school sections" className="space-y-3">
        <h2 className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
          Jump to full sections
        </h2>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <SchoolTabLink
            tab="fees"
            className="group flex items-center justify-between border border-border bg-card px-4 py-3.5 text-sm font-medium text-foreground transition-colors hover:border-foreground/50 hover:bg-muted/20"
          >
            <span className="inline-flex items-center gap-2">
              <FileCheck2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Fees
            </span>
            <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </SchoolTabLink>

          <SchoolTabLink
            tab="facts"
            className="group flex items-center justify-between border border-border bg-card px-4 py-3.5 text-sm font-medium text-foreground transition-colors hover:border-foreground/50 hover:bg-muted/20"
          >
            <span className="inline-flex items-center gap-2">
              <Building2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              School Facts
            </span>
            <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </SchoolTabLink>

          <SchoolTabLink
            tab="parent-experience"
            className="group flex items-center justify-between border border-border bg-card px-4 py-3.5 text-sm font-medium text-foreground transition-colors hover:border-foreground/50 hover:bg-muted/20"
          >
            <span className="inline-flex items-center gap-2">
              <Users className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Parent Experience
            </span>
            <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </SchoolTabLink>

          <SchoolTabLink
            tab="compare"
            className="group flex items-center justify-between border border-border bg-card px-4 py-3.5 text-sm font-medium text-foreground transition-colors hover:border-foreground/50 hover:bg-muted/20"
          >
            <span className="inline-flex items-center gap-2">
              <Scale className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
              Compare
            </span>
            <ArrowRight className="h-4 w-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </SchoolTabLink>
        </div>
      </section>

      {/* Claim CTA */}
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
                Claiming lets you publish official clarifications, campus facts,
                and circulars alongside public records.
              </p>
            </div>
            <TrackedClaimLink
              href={`/schools/${school.slug}/claim`}
              schoolSlug={school.slug}
              source="profile_banner"
              className="mt-4 inline-flex h-10 shrink-0 items-center justify-center gap-1.5 border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap sm:mt-0"
            >
              Claim this profile
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </TrackedClaimLink>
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
                Authorized school representatives can respond with documentary
                proof. Historical records remain public under the
                no-pay-to-delete rule.
              </p>
            </div>
          </div>
        )}
      </section>

      <section
        aria-labelledby="school-faq-heading"
        className="border border-border bg-card p-6 space-y-4"
      >
        <h2
          id="school-faq-heading"
          className="font-display text-xl font-medium text-foreground"
        >
          Frequently asked questions
        </h2>
        <dl className="divide-y divide-border">
          {buildSchoolFaqItems({
            school,
            schedules: feeSchedules,
            ptr: overviewPtr ?? null,
            teachersTotal: overviewTeachers ?? null,
            enrolmentTotal: latestPrimaryFacts?.fields.enrolmentTotal ?? null,
            factsSource: latestPrimaryFacts?.source ?? null,
            factsYear: latestPrimaryFacts?.academicYear ?? null,
          }).map((item) => (
            <div key={item.question} className="py-3.5 first:pt-0 last:pb-0">
              <dt className="text-sm font-medium text-foreground">
                {item.question}
              </dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                {item.answer}
              </dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );

  const feesPanel = (
    <div className="space-y-10">
      {school.frcNotApplicable ? (
        <section className="border border-border bg-card p-6 space-y-4">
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
          <div className="pt-1">
            <SchoolFeedbackTrigger
              schoolSlug={school.slug}
              schoolName={school.name}
              section="fees"
              mode="flag"
              label="We don’t have this yet — flag incorrect data"
            />
          </div>
        </section>
      ) : feeSchedules.length === 0 ? (
        <section className="border border-dashed border-border bg-card p-8 sm:p-10 text-center space-y-4">
          <h2 className="font-display text-2xl font-medium text-foreground">
            FRC data not available for this board/medium
          </h2>
          <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground">
            We do not yet have a published Fee Regulatory Committee (FRC) order
            for {school.name} ({school.board}, {school.medium}). Some boards,
            newly established campuses, or exempted categories may not appear in
            the latest public FRC order cycle. Official school facts and
            disclosures remain available in the{" "}
            <SchoolTabLink
              tab="facts"
              className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              School Facts
            </SchoolTabLink>{" "}
            tab.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
            <SchoolFeedbackTrigger
              schoolSlug={school.slug}
              schoolName={school.name}
              section="fees"
              mode="flag"
              label="We don’t have this yet — flag incorrect data"
              variant="primary"
            />
            <TrackedClaimLink
              href={`/schools/${school.slug}/claim`}
              schoolSlug={school.slug}
              source="fees_empty"
              className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              Submit official fee circular
            </TrackedClaimLink>
          </div>
        </section>
      ) : (
        <>
          {feeSchedules.map((schedule) => {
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

            const feeFreshness = evaluateFactFreshness({
              retrievedAt: schedule.source.retrievedAt,
              lastVerifiedAt: schedule.updatedAt,
            });

            return (
              <section key={schedule.id} className="space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                  <div className="space-y-1">
                    <h2 className="font-display text-2xl font-medium tracking-tight text-foreground">
                      {label}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono text-xs text-muted-foreground">
                      <span>Source: {sourceLabel}</span>
                      {feeFreshness.verifiedLabel && (
                        <span>· Last verified {feeFreshness.verifiedLabel}</span>
                      )}
                      {feeFreshness.status === "stale" && (
                        <span className="border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-900">
                          Stale
                        </span>
                      )}
                      {feeFreshness.status === "outdated" && (
                        <span className="border border-red-300 bg-red-50 px-1.5 py-0.5 text-[10px] font-medium text-red-900">
                          May be outdated
                        </span>
                      )}
                    </div>
                  </div>
                  <SchoolFeedbackTrigger
                    schoolSlug={school.slug}
                    schoolName={school.name}
                    section="fees"
                    mode="flag"
                    variant="link"
                    blockRef={`${label} (${sourceLabel})`}
                    label="Flag incorrect data"
                  />
                </div>

                {/* View A — Current year grouped table */}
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

                {/* View B — Fee trend sparkline */}
                <Suspense fallback={<TrendSkeleton />}>
                  <TrendSlot
                    schedule={schedule}
                    slug={school.slug}
                    sourceLabel={sourceLabel}
                    searchParamsPromise={searchParamsPromise}
                  />
                </Suspense>

                {/* View C — Collapsed full matrix */}
                {schedule.years.length > 0 && schedule.standards.length > 0 && (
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
                          All amounts in INR per academic year. Blank orders are
                          listed as &ldquo;Not yet approved.&rdquo;
                        </span>
                        <span className="font-mono">Source: {sourceLabel}</span>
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
                              <tr key={std.id} className="hover:bg-muted/20">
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
          })}

          <FeeGapBlock result={feeGap} scheduleLabel={frcScheduleLabel} />

          <BeyondTuitionBlock summary={ancillaryCosts} />

          <Suspense fallback={null}>
            <DynamicCostEstimatorSlot
              schedules={feeSchedules}
              searchParamsPromise={searchParamsPromise}
            />
          </Suspense>

          <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5 text-xs text-muted-foreground">
            <span>See an outdated order or missing standard in this fee table?</span>
            <SchoolFeedbackTrigger
              schoolSlug={school.slug}
              schoolName={school.name}
              section="fees"
              mode="flag"
              label="Flag incorrect fee data"
            />
          </div>
        </>
      )}
    </div>
  );

  const factsPanel = !hasFacts ? (
    <section className="border border-dashed border-border bg-card p-8 sm:p-10 text-center space-y-4">
      <h2 className="font-display text-2xl font-medium text-foreground">
        Official school facts not yet added
      </h2>
      <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground">
        Verified campus area, teacher count, sanitation counts, and board
        disclosure links for {school.name} have not been added yet. Parents or
        school representatives can flag missing details with an official UDISE+
        or disclosure link.
      </p>
      <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
        <SchoolFeedbackTrigger
          schoolSlug={school.slug}
          schoolName={school.name}
          section="facts"
          mode="flag"
          label="We don’t have this yet — flag incorrect data"
          variant="primary"
        />
        <TrackedClaimLink
          href={`/schools/${school.slug}/claim`}
          schoolSlug={school.slug}
          source="facts_empty"
          className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
        >
          Claim this school
        </TrackedClaimLink>
      </div>
    </section>
  ) : hasStructuredFacts ? (
    <div className="space-y-6">
      <OfficialScorePanel
        score={officialScore}
        retrievedAt={scoreRetrievedAt}
        lastVerifiedAt={scoreLastVerifiedAt}
        sourceUrl={scoreSourceUrl}
        nowIso={now.toISOString()}
      />
      <SchoolFactsDisplay
        groupedYears={groupedFacts}
        nowIso={now.toISOString()}
        schoolSlug={school.slug}
        schoolName={school.name}
      />
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4 text-xs text-muted-foreground">
        <span>Notice outdated infrastructure or staffing numbers?</span>
        <SchoolFeedbackTrigger
          schoolSlug={school.slug}
          schoolName={school.name}
          section="facts"
          mode="flag"
          label="Flag incorrect data"
        />
      </div>
    </div>
  ) : (
    <section className="border border-border bg-card p-6 space-y-6">
      <div className="space-y-2.5 border-b border-border pb-4">
        <h2 className="font-display text-2xl font-medium tracking-tight text-foreground">
          School facts &amp; infrastructure
        </h2>
        {school.updatedAt ? (
          <FactFreshnessMeta
            source={
              school.infrastructure.udiseUrl
                ? "UDISE+"
                : school.infrastructure.disclosureUrl
                  ? "CBSE_DISCLOSURE"
                  : "SCHOOL_SUBMITTED"
            }
            retrievedAt={school.updatedAt}
            sourceUrl={
              school.infrastructure.udiseUrl ??
              school.infrastructure.disclosureUrl
            }
            nowIso={now.toISOString()}
          />
        ) : (
          <p className="font-mono text-xs text-muted-foreground">
            {school.infrastructure.udiseUrl
              ? "UDISE+ record"
              : school.infrastructure.disclosureUrl
                ? "CBSE disclosure"
                : "Official disclosures"}
          </p>
        )}
      </div>

      <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3 text-sm">
        <div className="border-t border-border pt-3">
          <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Campus area
          </dt>
          <dd className="mt-1 font-mono font-medium text-foreground tabular-nums">
            {school.infrastructure.campusAreaSqm
              ? `${school.infrastructure.campusAreaSqm.toLocaleString("en-IN")} sq m`
              : "Not yet reported"}
          </dd>
        </div>

        <div className="border-t border-border pt-3">
          <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Total teachers
          </dt>
          <dd className="mt-1 font-mono font-medium text-foreground tabular-nums">
            {school.infrastructure.totalTeachers
              ? school.infrastructure.totalTeachers.toLocaleString("en-IN")
              : "Not yet reported"}
          </dd>
        </div>

        <div className="border-t border-border pt-3">
          <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            PTR (student–teacher ratio)
          </dt>
          <dd className="mt-1 font-mono font-medium text-foreground">
            Not yet reported
          </dd>
        </div>

        {typeof school.infrastructure.toiletsBoys === "number" && (
          <div className="border-t border-border pt-3">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Boys toilets
            </dt>
            <dd className="mt-1 font-mono font-medium text-foreground tabular-nums">
              {school.infrastructure.toiletsBoys}
            </dd>
          </div>
        )}

        {typeof school.infrastructure.toiletsGirls === "number" && (
          <div className="border-t border-border pt-3">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Girls toilets
            </dt>
            <dd className="mt-1 font-mono font-medium text-foreground tabular-nums">
              {school.infrastructure.toiletsGirls}
            </dd>
          </div>
        )}

        {typeof school.infrastructure.toiletsCWSN === "number" && (
          <div className="border-t border-border pt-3">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              CWSN-accessible toilets
            </dt>
            <dd className="mt-1 font-mono font-medium text-foreground tabular-nums">
              {school.infrastructure.toiletsCWSN}
            </dd>
          </div>
        )}

        {school.udiseCode && (
          <div className="border-t border-border pt-3">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              UDISE code
            </dt>
            <dd className="mt-1 font-mono font-medium text-foreground tabular-nums">
              {school.udiseCode}
            </dd>
          </div>
        )}

        {school.cbseAffiliationNo && (
          <div className="border-t border-border pt-3">
            <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              CBSE affiliation
            </dt>
            <dd className="mt-1 font-mono font-medium text-foreground tabular-nums">
              {school.cbseAffiliationNo}
            </dd>
          </div>
        )}
      </dl>

      {school.infrastructure.facilities.length > 0 && (
        <div className="space-y-2 border-t border-border pt-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Facilities reported
          </p>
          <div className="flex flex-wrap gap-2">
            {school.infrastructure.facilities.map((facility) => (
              <span
                key={facility}
                className="inline-flex items-center border border-border bg-muted/30 px-2.5 py-1 text-xs text-foreground"
              >
                {facility}
              </span>
            ))}
          </div>
        </div>
      )}

      {(school.infrastructure.disclosureUrl || school.infrastructure.udiseUrl) && (
        <div className="flex flex-wrap items-center gap-5 border-t border-border pt-4 text-xs">
          {school.infrastructure.disclosureUrl && (
            <a
              href={school.infrastructure.disclosureUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              Official disclosure document
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
          {school.infrastructure.udiseUrl && (
            <a
              href={school.infrastructure.udiseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              UDISE+ record
              <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
            </a>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-4 text-xs text-muted-foreground">
        <span>Notice outdated infrastructure or staffing numbers?</span>
        <SchoolFeedbackTrigger
          schoolSlug={school.slug}
          schoolName={school.name}
          section="facts"
          mode="flag"
          label="Flag incorrect data"
        />
      </div>
    </section>
  );

  const parentExperiencePanel =
    combinedExperienceCount === 0 ? (
      <section className="border border-dashed border-border bg-card p-8 sm:p-10 text-center space-y-4">
        <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
          Parent experience
        </p>
        <h2 className="font-display text-2xl font-medium text-foreground">
          Parent experience — not yet available
        </h2>
        <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground">
          We don&apos;t have verified parent reviews or receipt-backed reports
          for {school.name} yet. Ratings stay hidden until enough verified
          submissions are collected so families never see misleading scores.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <Link
            href={`/write-review?school=${encodeURIComponent(school.slug)}`}
            className="inline-flex h-10 items-center justify-center border border-foreground bg-foreground px-4 text-sm font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap"
          >
            Be the first to write a review
          </Link>
          <SchoolFeedbackTrigger
            schoolSlug={school.slug}
            schoolName={school.name}
            section="parent-experience"
            mode="flag"
            label="We don’t have this yet — flag incorrect data"
          />
        </div>
      </section>
    ) : (
      <div className="space-y-6">
        <section className="border border-border bg-card p-6 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
            <h2 className="font-display text-2xl font-medium text-foreground">
              Verified parent experience
            </h2>
            <p className="font-mono text-xs text-muted-foreground">
              {publishedReviews.length} published{" "}
              {publishedReviews.length === 1 ? "review" : "reviews"}
              {verifiedReportsCount > 0
                ? ` · ${verifiedReportsCount} fee ${verifiedReportsCount === 1 ? "report" : "reports"}`
                : ""}
            </p>
          </div>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Parent-submitted records are kept separate from official FRC orders
            and school disclosures. Under the{" "}
            <Link
              href="/how-we-verify#no-pay-to-delete"
              className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              no-pay-to-delete rule
            </Link>
            , no school can delete or change the status of a review.
          </p>
          <div className="flex flex-wrap items-center gap-4 pt-1">
            <Link
              href={`/write-review?school=${encodeURIComponent(school.slug)}`}
              className="inline-flex h-9 items-center justify-center border border-foreground bg-foreground px-3.5 text-xs font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap"
            >
              Share your experience
            </Link>
            <SchoolFeedbackTrigger
              schoolSlug={school.slug}
              schoolName={school.name}
              section="parent-experience"
              mode="flag"
              label="Flag incorrect data"
            />
          </div>
        </section>

        {officialScore.status === "scored" && officialScore.score !== null && (
          <div className="flex flex-wrap items-center justify-between gap-3 border border-border bg-muted/20 px-5 py-3.5 text-xs">
            <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
              <ShieldCheck
                className="size-4 text-foreground shrink-0"
                aria-hidden="true"
              />
              <span className="font-medium text-foreground">
                {officialScore.displayLabel}:
              </span>
              <span className="font-mono font-semibold text-foreground tabular-nums">
                {officialScore.score}/100
              </span>
              <span>(Separate block — never blended with Parent Score)</span>
            </div>
            <SchoolTabLink
              tab="facts"
              className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground whitespace-nowrap"
            >
              View Official breakdown
            </SchoolTabLink>
          </div>
        )}

        <ReviewScoreBreakdown
          parent={parentAggregate}
          community={communityAggregate}
          schoolSlug={school.slug}
        />

        <DayToDayRealityBlock
          aggregate={operationalAggregate}
          schoolSlug={school.slug}
        />

        {publishedReviews.length > 0 && (
          <PublishedReviewsList
            schoolSlug={school.slug}
            schoolName={school.name}
            initialReviews={publishedReviews}
            initialQuery={initialReviewQuery}
            referenceMs={now.getTime()}
          />
        )}

        {verifiedReportsCount > 0 && (
          <FeeGapBlock result={feeGap} scheduleLabel={frcScheduleLabel} />
        )}
      </div>
    );

  const comparePanel =
    allSchools.length <= 1 ? (
      <section className="border border-dashed border-border bg-card p-8 sm:p-10 text-center space-y-4">
        <h2 className="font-display text-2xl font-medium text-foreground">
          Add another school to compare
        </h2>
        <p className="mx-auto max-w-xl text-sm leading-relaxed text-muted-foreground">
          We don&apos;t have additional published schools available for
          side-by-side comparison yet. Flag a school you would like ShalaCheck
          to add next.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-4 pt-2">
          <SchoolFeedbackTrigger
            schoolSlug={school.slug}
            schoolName={school.name}
            section="compare"
            mode="flag"
            label="We don’t have this yet — flag incorrect data"
            variant="primary"
          />
          <Link
            href="/compare"
            className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
          >
            Open full compare page
          </Link>
        </div>
      </section>
    ) : (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            Compare {school.name} side by side with up to two other schools.
          </p>
          <Link
            href="/compare"
            className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground whitespace-nowrap"
          >
            Open full compare page
          </Link>
        </div>
        <SchoolCompareTool
          schools={allSchools}
          initialSelectedSlugs={initialCompareSlugs}
        />
      </div>
    );

  return (
    <SchoolDetailTabs
      schoolSlug={school.slug}
      initialTab={initialTab}
      tabMeta={tabMeta}
      panels={{
        overview: overviewPanel,
        fees: feesPanel,
        facts: factsPanel,
        "parent-experience": parentExperiencePanel,
        compare: comparePanel,
      }}
    />
  );
}

export default async function SchoolPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: SchoolSearchParams;
}) {
  const { slug } = await params;
  const school = await getSchoolBySlug(slug);
  if (!school) notFound();

  const [feeSchedules, verifiedReports, allSchools, factRecords, storedScore] =
    await Promise.all([
      getPublishedFeeSchedules(school.id, school.slug),
      getVerifiedParentReportsForSchool(school.id, school.slug),
      getPublishedSchoolsWithFeeSummary(),
      getSchoolFactsForPublic(school.id, school.slug),
      getSchoolScoreForPublic(school.id, school.slug),
    ]);
  const groupedFacts = groupSchoolFactsByYear(factRecords);

  const titleHeading = school.location.city
    ? `${school.name}, ${school.location.city}`
    : school.name;

  const lastVerifiedLabel = computeLastVerifiedDateLabel(
    school.updatedAt,
    feeSchedules
  );

  const frcReference = pickPrimaryFrcReference(feeSchedules);
  const feeGap = computeFeeGap(verifiedReports, frcReference);
  const ancillaryCosts = computeAncillaryCostsSummary(verifiedReports);
  const latestPrimaryForSeo = groupedFacts[0]?.primary ?? null;
  const faqItems = buildSchoolFaqItems({
    school,
    schedules: feeSchedules,
    ptr: latestPrimaryForSeo?.fields.ptr ?? null,
    teachersTotal:
      latestPrimaryForSeo?.fields.teachersTotal ??
      school.infrastructure.totalTeachers ??
      null,
    enrolmentTotal: latestPrimaryForSeo?.fields.enrolmentTotal ?? null,
    factsSource: latestPrimaryForSeo?.source ?? null,
    factsYear: latestPrimaryForSeo?.academicYear ?? null,
  });
  const jsonLd = buildSchoolEducationalOrgJsonLd(school);
  const faqJsonLd = buildSchoolFaqJsonLd(faqItems);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
      />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: serializeJsonLd(faqJsonLd) }}
      />
      <SiteHeader />

      <div className="border-b border-border bg-muted/15">
        <nav
          aria-label="Breadcrumb"
          className="mx-auto flex h-10 max-w-5xl items-center justify-between gap-4 px-6 text-xs"
        >
          <Link
            href="/#directory"
            className="font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            ← Back to schools
          </Link>
          <Link
            href="/how-we-verify"
            className="text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            How we verify
          </Link>
        </nav>
      </div>

      <article className="mx-auto w-full max-w-5xl flex-1 px-6 py-8 sm:py-10 space-y-8">
        <header className="space-y-4">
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
            <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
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
            <AddToCompareButton
              schoolSlug={school.slug}
              schoolName={school.name}
              variant="page"
            />
          </div>
        </header>

        <Suspense
          fallback={
            <div className="space-y-6">
              <div className="h-12 border-b border-border bg-muted/20" />
              <div className="h-44 border border-border bg-muted/10" />
            </div>
          }
        >
          <SchoolTabsSlot
            school={school}
            feeSchedules={feeSchedules}
            verifiedReportsCount={verifiedReports.length}
            feeGap={feeGap}
            ancillaryCosts={ancillaryCosts}
            frcScheduleLabel={frcReference?.scheduleLabel ?? null}
            allSchools={allSchools}
            groupedFacts={groupedFacts}
            storedScore={storedScore}
            searchParamsPromise={searchParams}
          />
        </Suspense>

        <div className="border-t border-border pt-6 text-xs text-muted-foreground">
          <p>
            School records separate official FRC orders, campus disclosures and
            infrastructure facts, and parent-reported data. Read our{" "}
            <Link
              href="/how-we-verify"
              className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
            >
              verification guide
            </Link>{" "}
            and{" "}
            <Link
              href="/how-we-score"
              className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
            >
              scoring methodology
            </Link>
            .
          </p>
        </div>
      </article>

      <SiteFooter />
    </div>
  );
}