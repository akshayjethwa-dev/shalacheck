import type {
  BayesianDimensionAggregate,
  RatingDistribution,
  ReviewerReviewRatings,
  StoredParentScoreAggregate,
} from "@/types";

/** Bayesian prior pseudo-count (m). */
export const BAYESIAN_PRIOR_WEIGHT_M = 5;

/** Bayesian prior mean (global neutral-positive baseline on 1–5 scale). */
export const BAYESIAN_PRIOR_MEAN = 3.5;

/** Minimum verified reviews required before displaying a numeric Parent or Community score. */
export const MIN_REVIEWS_FOR_BAYESIAN_SCORE = 5;

/**
 * Age threshold for older reviews.
 * Rule chosen: reviews older than 3 years are MARKED "Older review" (not down-weighted),
 * keeping integer 1–5 counts, sample size n, and Bayesian math fully transparent and auditable.
 */
export const OLDER_REVIEW_YEARS = 3;
export const OLDER_REVIEW_THRESHOLD_MS =
  OLDER_REVIEW_YEARS * 365.25 * 24 * 60 * 60 * 1000;

export const REVIEW_DIMENSION_KEYS: ReadonlyArray<keyof ReviewerReviewRatings> =
  [
    "teachingQuality",
    "teacherAttention",
    "safety",
    "infrastructure",
    "administration",
    "valueForMoney",
    "activities",
    "transport",
  ];

export const COMMUNITY_REVIEW_ROLES = new Set(["student", "alumni", "teacher"]);

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/**
 * Exact Bayesian shrinkage formula:
 *   score = (sum + m * prior) / (n + m)
 * with m = 5, prior = 3.5.
 */
export function computeBayesianAverage(
  sum: number,
  n: number,
  m: number = BAYESIAN_PRIOR_WEIGHT_M,
  prior: number = BAYESIAN_PRIOR_MEAN
): number {
  return round2((sum + m * prior) / (n + m));
}

export function isCommunityRole(role: unknown): boolean {
  return typeof role === "string" && COMMUNITY_REVIEW_ROLES.has(role);
}

/**
 * Returns true if the review's createdAt timestamp is older than 3 years
 * relative to referenceMs (defaults to current time).
 */
export function isOlderReview(
  createdAt: string | undefined | null,
  referenceMs: number = Date.now()
): boolean {
  if (!createdAt || typeof createdAt !== "string") return false;
  const createdMs = Date.parse(createdAt);
  if (!Number.isFinite(createdMs) || createdMs <= 0) return false;
  return referenceMs - createdMs > OLDER_REVIEW_THRESHOLD_MS;
}

export function formatNotEnoughReviewsLabel(
  n: number,
  minimum: number = MIN_REVIEWS_FOR_BAYESIAN_SCORE
): string {
  const safeN = Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  return `Not enough reviews yet (${safeN} of ${minimum})`;
}

export function emptyDistribution(): RatingDistribution {
  return { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
}

export interface ReviewAggregateInput {
  status?: unknown;
  role?: unknown;
  ratings?: unknown;
  wouldRecommend?: unknown;
  createdAt?: unknown;
}

/**
 * Computes a Bayesian aggregate for a single filtered group of verified reviews.
 * - Excludes `academicPressure` (preference only, never scored).
 * - Preserves full integer 1–5 counts per dimension.
 * - Marks reviews older than 3 years via `olderReviewCount` (full weight = 1).
 * - Withholds numeric headline `averageRating` / `score` when `reviewCount < 5`.
 */
export function computeGroupBayesianAggregate(
  reviews: ReadonlyArray<ReviewAggregateInput>,
  computedAt: string = new Date().toISOString(),
  referenceMs?: number
): StoredParentScoreAggregate {
  const refMs =
    typeof referenceMs === "number" && Number.isFinite(referenceMs)
      ? referenceMs
      : Date.parse(computedAt) || Date.now();

  const reviewCount = reviews.length;
  let olderReviewCount = 0;

  const dimAccum = new Map<
    keyof ReviewerReviewRatings,
    { sum: number; n: number; distribution: RatingDistribution }
  >();

  let overallMeanSum = 0;
  let overallMeanCount = 0;
  let recommendYes = 0;
  let recommendTotal = 0;

  for (const rev of reviews) {
    if (isOlderReview(typeof rev.createdAt === "string" ? rev.createdAt : undefined, refMs)) {
      olderReviewCount += 1;
    }

    const ratingsObj =
      rev.ratings && typeof rev.ratings === "object"
        ? (rev.ratings as Record<string, unknown>)
        : {};

    let revSum = 0;
    let revDimCount = 0;

    for (const key of REVIEW_DIMENSION_KEYS) {
      const val = ratingsObj[key];
      if (
        typeof val === "number" &&
        Number.isFinite(val) &&
        val >= 1 &&
        val <= 5
      ) {
        const star = Math.round(val) as 1 | 2 | 3 | 4 | 5;
        revSum += val;
        revDimCount += 1;

        const curr = dimAccum.get(key) ?? {
          sum: 0,
          n: 0,
          distribution: emptyDistribution(),
        };
        curr.sum += val;
        curr.n += 1;
        curr.distribution[star] += 1;
        dimAccum.set(key, curr);
      }
    }

    if (revDimCount > 0) {
      overallMeanSum += revSum / revDimCount;
      overallMeanCount += 1;
    }

    if (rev.wouldRecommend === "yes") {
      recommendYes += 1;
      recommendTotal += 1;
    } else if (rev.wouldRecommend === "no") {
      recommendTotal += 1;
    }
  }

  const dimensions: Partial<
    Record<keyof ReviewerReviewRatings, BayesianDimensionAggregate>
  > = {};
  const dimensionAverages: Partial<Record<keyof ReviewerReviewRatings, number>> =
    {};

  for (const key of REVIEW_DIMENSION_KEYS) {
    const acc = dimAccum.get(key);
    if (!acc || acc.n === 0) continue;
    const bayesianAvg = computeBayesianAverage(acc.sum, acc.n);
    const rawAvg = round2(acc.sum / acc.n);
    dimensions[key] = {
      average: bayesianAvg,
      rawAverage: rawAvg,
      sum: acc.sum,
      n: acc.n,
      distribution: acc.distribution,
    };
    dimensionAverages[key] = bayesianAvg;
  }

  const eligible = reviewCount >= MIN_REVIEWS_FOR_BAYESIAN_SCORE;
  const averageRating =
    eligible && overallMeanCount > 0
      ? computeBayesianAverage(overallMeanSum, overallMeanCount)
      : null;
  const score =
    averageRating !== null ? Math.round((averageRating / 5) * 100) : null;
  const wouldRecommendPct =
    eligible && recommendTotal > 0
      ? Math.round((recommendYes / recommendTotal) * 100)
      : null;

  return {
    reviewCount,
    olderReviewCount,
    eligible,
    averageRating,
    score,
    wouldRecommendPct,
    dimensionAverages,
    dimensions,
    priorWeightM: BAYESIAN_PRIOR_WEIGHT_M,
    priorMean: BAYESIAN_PRIOR_MEAN,
    computedAt,
  };
}

/**
 * Splits verified reviews into Parent Score (role === "parent") and
 * Community Score (student, alumni, teacher). Excludes pending, rejected, and deleted reviews.
 * Note: For public review arrays returned from `getPublishedReviewsForSchool` (which omit `status`),
 * pass `treatAllAsVerified: true`.
 */
export function computeReviewGroupAggregates(
  reviews: ReadonlyArray<ReviewAggregateInput>,
  computedAt: string = new Date().toISOString(),
  options?: { treatAllAsVerified?: boolean; referenceMs?: number }
): {
  parent: StoredParentScoreAggregate;
  community: StoredParentScoreAggregate;
} {
  const verified = options?.treatAllAsVerified
    ? reviews.filter((r) => r.status !== "deleted" && r.status !== "rejected" && r.status !== "pending")
    : reviews.filter((r) => r.status === "verified");

  const parentReviews: ReviewAggregateInput[] = [];
  const communityReviews: ReviewAggregateInput[] = [];

  for (const rev of verified) {
    if (isCommunityRole(rev.role)) {
      communityReviews.push(rev);
    } else {
      parentReviews.push(rev);
    }
  }

  return {
    parent: computeGroupBayesianAggregate(
      parentReviews,
      computedAt,
      options?.referenceMs
    ),
    community: computeGroupBayesianAggregate(
      communityReviews,
      computedAt,
      options?.referenceMs
    ),
  };
}
