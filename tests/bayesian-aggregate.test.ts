import assert from "node:assert/strict";
import {
  BAYESIAN_PRIOR_MEAN,
  BAYESIAN_PRIOR_WEIGHT_M,
  computeBayesianAverage,
  computeReviewGroupAggregates,
  formatNotEnoughReviewsLabel,
  isOlderReview,
} from "../src/lib/reviews/bayesian-aggregate";
import { computeParentScoreSummary } from "../src/lib/schools/scores";

const NOW_ISO = "2027-01-01T00:00:00.000Z";
const NOW_MS = Date.parse(NOW_ISO);

// 1. Exact Bayesian formula: (sum + m * prior) / (n + m), m=5, prior=3.5
assert.equal(BAYESIAN_PRIOR_WEIGHT_M, 5);
assert.equal(BAYESIAN_PRIOR_MEAN, 3.5);
assert.equal(computeBayesianAverage(10, 2), 3.93); // (10 + 17.5) / 7 = 3.9285 -> 3.93
assert.equal(computeBayesianAverage(25, 5), 4.25); // (25 + 17.5) / 10 = 4.25
assert.equal(computeBayesianAverage(5, 5), 2.25); // (5 + 17.5) / 10 = 2.25
assert.equal(computeBayesianAverage(100, 20), 4.7); // (100 + 17.5) / 25 = 4.7

// 2. Minimum threshold n < 5 hides numeric parent score and shows exact label
assert.equal(formatNotEnoughReviewsLabel(0), "Not enough reviews yet (0 of 5)");
assert.equal(formatNotEnoughReviewsLabel(3), "Not enough reviews yet (3 of 5)");
const cardSummaryLow = computeParentScoreSummary({ reviewCount: 3, averageRating: 4.9 });
assert.equal(cardSummaryLow.kind, "count_only");
assert.equal(cardSummaryLow.average, null);
assert.equal(cardSummaryLow.label, "Not enough reviews yet (3 of 5)");

// 3. Per-dimension distribution, role separation, deleted exclusion, older review marking
const sampleReviews = [
  // 5 verified parent reviews (one is > 3 years old)
  {
    status: "verified",
    role: "parent",
    createdAt: "2026-06-01T00:00:00.000Z",
    wouldRecommend: "yes",
    academicPressure: 5, // preference only — must be ignored
    ratings: { teachingQuality: 5, safety: 4, infrastructure: 5, administration: 4 },
  },
  {
    status: "verified",
    role: "parent",
    createdAt: "2026-05-01T00:00:00.000Z",
    wouldRecommend: "yes",
    ratings: { teachingQuality: 5, safety: 4, infrastructure: 4, administration: 3 },
  },
  {
    status: "verified",
    role: "parent",
    createdAt: "2025-09-01T00:00:00.000Z",
    wouldRecommend: "no",
    ratings: { teachingQuality: 4, safety: 2, infrastructure: 3, administration: 2 },
  },
  {
    status: "verified",
    role: "parent",
    createdAt: "2025-01-01T00:00:00.000Z",
    wouldRecommend: "yes",
    ratings: { teachingQuality: 4, safety: 5, infrastructure: 4, administration: 4 },
  },
  {
    status: "verified",
    role: "parent",
    createdAt: "2023-06-01T00:00:00.000Z", // > 3 years old relative to 2027-01-01
    wouldRecommend: "yes",
    ratings: { teachingQuality: 2, safety: 3, infrastructure: 4, administration: 3 },
  },
  // Community reviews (student, alumni, teacher) — MUST NOT affect Parent Score
  {
    status: "verified",
    role: "student",
    createdAt: "2026-10-01T00:00:00.000Z",
    wouldRecommend: "no",
    ratings: { teachingQuality: 1, safety: 1, infrastructure: 1, administration: 1 },
  },
  {
    status: "verified",
    role: "alumni",
    createdAt: "2026-10-01T00:00:00.000Z",
    wouldRecommend: "no",
    ratings: { teachingQuality: 1, safety: 1, infrastructure: 1, administration: 1 },
  },
  {
    status: "verified",
    role: "teacher",
    createdAt: "2026-10-01T00:00:00.000Z",
    wouldRecommend: "yes",
    ratings: { teachingQuality: 5, safety: 5, infrastructure: 5, administration: 5 },
  },
  // Non-verified reviews — MUST be excluded from both
  {
    status: "deleted",
    role: "parent",
    createdAt: "2026-11-01T00:00:00.000Z",
    wouldRecommend: "no",
    ratings: { teachingQuality: 1, safety: 1, infrastructure: 1, administration: 1 },
  },
  {
    status: "pending",
    role: "parent",
    createdAt: "2026-11-01T00:00:00.000Z",
    wouldRecommend: "yes",
    ratings: { teachingQuality: 5, safety: 5, infrastructure: 5, administration: 5 },
  },
  {
    status: "rejected",
    role: "alumni",
    createdAt: "2026-11-01T00:00:00.000Z",
    wouldRecommend: "no",
    ratings: { teachingQuality: 1, safety: 1, infrastructure: 1, administration: 1 },
  },
];

const { parent, community } = computeReviewGroupAggregates(sampleReviews, NOW_ISO, {
  referenceMs: NOW_MS,
});

// Parent Score has strictly 5 verified parent reviews
assert.equal(parent.reviewCount, 5);
assert.equal(parent.eligible, true);
assert.equal(parent.olderReviewCount, 1);
assert.equal(parent.wouldRecommendPct, 80);
assert.equal(parent.dimensions?.teachingQuality?.n, 5);
assert.equal(parent.dimensions?.teachingQuality?.sum, 20); // 5+5+4+4+2
assert.equal(parent.dimensions?.teachingQuality?.rawAverage, 4);
assert.equal(parent.dimensions?.teachingQuality?.average, 3.75); // (20 + 17.5) / 10
assert.deepEqual(parent.dimensions?.teachingQuality?.distribution, {
  1: 0,
  2: 1,
  3: 0,
  4: 2,
  5: 2,
});
assert.equal("academicPressure" in (parent.dimensions ?? {}), false);

// Community Score has strictly 3 verified non-parent reviews, numeric score withheld (< 5)
assert.equal(community.reviewCount, 3);
assert.equal(community.eligible, false);
assert.equal(community.averageRating, null);
assert.equal(community.score, null);
assert.equal(community.dimensions?.teachingQuality?.n, 3);
assert.equal(community.dimensions?.teachingQuality?.sum, 7); // 1+1+5
assert.equal(community.dimensions?.teachingQuality?.average, 3.06); // (7 + 17.5) / 8 = 3.0625

// Soft-deleting one parent review drops Parent Score below 5 and hides numeric headline score
const afterDelete = sampleReviews.map((r, i) =>
  i === 0 ? { ...r, status: "deleted" } : r
);
const recomputed = computeReviewGroupAggregates(afterDelete, NOW_ISO, {
  referenceMs: NOW_MS,
});
assert.equal(recomputed.parent.reviewCount, 4);
assert.equal(recomputed.parent.eligible, false);
assert.equal(recomputed.parent.averageRating, null);
assert.equal(recomputed.parent.dimensions?.teachingQuality?.n, 4);

// Older review detection (> 3 years)
assert.equal(isOlderReview("2023-06-01T00:00:00.000Z", NOW_MS), true);
assert.equal(isOlderReview("2024-06-01T00:00:00.000Z", NOW_MS), false);

console.log("bayesian-aggregate.test.ts passed");
