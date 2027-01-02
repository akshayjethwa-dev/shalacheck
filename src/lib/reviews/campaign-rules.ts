import type { ReviewerReviewRatings } from "@/types";

const DAY_MS = 24 * 60 * 60 * 1000;
const WEEK_MS = 7 * DAY_MS;

export const BURST_MIN_REVIEWS = 6; // "more than 5 reviews"
export const TEXT_SIMILARITY_THRESHOLD = 0.8; // "> 80%"
export const IDENTICAL_RATING_MIN_REVIEWS = 3;
const MIN_TEXT_LENGTH_FOR_SIMILARITY = 20;

const RATING_KEYS: (keyof ReviewerReviewRatings)[] = [
  "teachingQuality",
  "teacherAttention",
  "safety",
  "infrastructure",
  "administration",
  "valueForMoney",
  "activities",
  "transport",
];

export interface CampaignCandidateReview {
  id: string;
  schoolId: string;
  schoolSlug: string;
  schoolName: string;
  status: string;
  createdAt: string;
  authorCreatedAt?: string;
  worksWell: string;
  couldBeBetter: string;
  ratings: ReviewerReviewRatings;
}

export interface CampaignDetectionOutcome {
  flagged: boolean;
  reasons: string[];
  involvedReviewIds: string[];
  burstDetected: boolean;
  similarTextPairs: Array<[string, string, number]>;
  identicalRatingGroups: Array<{ signature: string; reviewIds: string[] }>;
  summary: string;
}

function normalizeForSimilarity(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function buildBigrams(normalized: string): Map<string, number> {
  const counts = new Map<string, number>();
  if (normalized.length < 2) return counts;
  const compact = normalized.replace(/\s+/g, " ");
  for (let i = 0; i < compact.length - 1; i++) {
    const bg = compact.slice(i, i + 2);
    counts.set(bg, (counts.get(bg) ?? 0) + 1);
  }
  return counts;
}

/**
 * Computes Dice coefficient similarity over character bigrams (0..1).
 * Works cleanly across English, Hindi, and Gujarati without translation.
 */
export function computeTextSimilarity(a: string, b: string): number {
  const normA = normalizeForSimilarity(a);
  const normB = normalizeForSimilarity(b);
  if (
    normA.length < MIN_TEXT_LENGTH_FOR_SIMILARITY ||
    normB.length < MIN_TEXT_LENGTH_FOR_SIMILARITY
  ) {
    return 0;
  }
  if (normA === normB) return 1;

  const bgA = buildBigrams(normA);
  const bgB = buildBigrams(normB);
  let totalA = 0;
  let totalB = 0;
  let overlap = 0;

  for (const [bg, countA] of bgA.entries()) {
    totalA += countA;
    const countB = bgB.get(bg) ?? 0;
    overlap += Math.min(countA, countB);
  }
  for (const countB of bgB.values()) {
    totalB += countB;
  }

  if (totalA + totalB === 0) return 0;
  return (2 * overlap) / (totalA + totalB);
}

function buildRatingSignature(ratings: ReviewerReviewRatings): string | null {
  const parts: string[] = [];
  let ratedCount = 0;
  for (const key of RATING_KEYS) {
    const val = ratings[key];
    if (typeof val === "number" && val >= 1 && val <= 5) {
      parts.push(`${key}:${val}`);
      ratedCount += 1;
    }
  }
  if (ratedCount < 4) return null;
  return parts.join("|");
}

function parseMs(iso: string | undefined): number | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

/**
 * Pure deterministic coordinated-campaign detector for a single school's reviews.
 * Triggers when ANY of these hold:
 * 1. > 5 reviews within 24 hours from accounts created within the same 7-day week.
 * 2. Text similarity > 80% between two or more reviews.
 * 3. Identical rating pattern across >= 3 reviews (with >= 4 rated dimensions).
 *
 * Never deletes reviews automatically — only returns alert signals so reviews
 * remain held in `pending` for human moderation.
 */
export function detectCoordinatedCampaign(
  reviews: CampaignCandidateReview[]
): CampaignDetectionOutcome {
  const active = reviews.filter((r) => r.status !== "deleted");
  const reasons: string[] = [];
  const involved = new Set<string>();
  let burstDetected = false;
  const similarTextPairs: Array<[string, string, number]> = [];
  const identicalRatingGroups: Array<{ signature: string; reviewIds: string[] }> =
    [];

  // Rule 1: > 5 reviews within 24 hours from accounts created in the same week
  const withTimes = active
    .map((r) => ({
      id: r.id,
      reviewMs: parseMs(r.createdAt),
      accountMs: parseMs(r.authorCreatedAt),
    }))
    .filter(
      (item): item is { id: string; reviewMs: number; accountMs: number } =>
        item.reviewMs !== null && item.accountMs !== null
    )
    .sort((a, b) => a.reviewMs - b.reviewMs);

  let maxBurstIds: string[] = [];
  for (let i = 0; i < withTimes.length; i++) {
    const start = withTimes[i]!;
    const windowReviews = withTimes.filter(
      (item) =>
        item.reviewMs >= start.reviewMs &&
        item.reviewMs <= start.reviewMs + DAY_MS
    );
    if (windowReviews.length < BURST_MIN_REVIEWS) continue;

    for (let j = 0; j < windowReviews.length; j++) {
      const anchor = windowReviews[j]!;
      const sameWeekAccounts = windowReviews.filter(
        (item) => Math.abs(item.accountMs - anchor.accountMs) <= WEEK_MS
      );
      if (
        sameWeekAccounts.length >= BURST_MIN_REVIEWS &&
        sameWeekAccounts.length > maxBurstIds.length
      ) {
        maxBurstIds = sameWeekAccounts.map((item) => item.id);
      }
    }
  }

  if (maxBurstIds.length >= BURST_MIN_REVIEWS) {
    burstDetected = true;
    for (const id of maxBurstIds) involved.add(id);
    reasons.push(
      `Burst of ${maxBurstIds.length} reviews within 24 hours from accounts created in the same week`
    );
  }

  // Rule 2: Text similarity > 80%
  for (let i = 0; i < active.length; i++) {
    const a = active[i]!;
    const textA = `${a.worksWell} ${a.couldBeBetter}`.trim();
    if (textA.length < MIN_TEXT_LENGTH_FOR_SIMILARITY) continue;

    for (let j = i + 1; j < active.length; j++) {
      const b = active[j]!;
      const textB = `${b.worksWell} ${b.couldBeBetter}`.trim();
      if (textB.length < MIN_TEXT_LENGTH_FOR_SIMILARITY) continue;

      const sim = computeTextSimilarity(textA, textB);
      if (sim > TEXT_SIMILARITY_THRESHOLD) {
        similarTextPairs.push([a.id, b.id, Math.round(sim * 100)]);
        involved.add(a.id);
        involved.add(b.id);
      }
    }
  }

  if (similarTextPairs.length > 0) {
    const maxPct = Math.max(...similarTextPairs.map((p) => p[2]));
    reasons.push(
      `Near-duplicate review text detected (${similarTextPairs.length} ${
        similarTextPairs.length === 1 ? "pair" : "pairs"
      }, up to ${maxPct}% similarity)`
    );
  }

  // Rule 3: Identical rating patterns (>= 3 reviews with same >=4 dimension ratings)
  const bySignature = new Map<string, string[]>();
  for (const r of active) {
    const sig = buildRatingSignature(r.ratings);
    if (!sig) continue;
    const list = bySignature.get(sig) ?? [];
    list.push(r.id);
    bySignature.set(sig, list);
  }

  for (const [signature, reviewIds] of bySignature.entries()) {
    if (reviewIds.length >= IDENTICAL_RATING_MIN_REVIEWS) {
      identicalRatingGroups.push({ signature, reviewIds });
      for (const id of reviewIds) involved.add(id);
    }
  }

  if (identicalRatingGroups.length > 0) {
    const largest = Math.max(
      ...identicalRatingGroups.map((g) => g.reviewIds.length)
    );
    reasons.push(`Identical rating pattern across ${largest} reviews`);
  }

  const involvedReviewIds = Array.from(involved);
  const flagged = reasons.length > 0;
  const summary = flagged
    ? `${reasons.join(" · ")}. No automatic deletion — held for human review.`
    : "No coordinated campaign patterns detected.";

  return {
    flagged,
    reasons,
    involvedReviewIds,
    burstDetected,
    similarTextPairs,
    identicalRatingGroups,
    summary,
  };
}
