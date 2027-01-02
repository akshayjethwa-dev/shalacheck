import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { normalizeSchoolFactsDoc } from "@/lib/data/school-facts";
import { groupSchoolFactsByYear } from "@/lib/schemas/school-facts";
import { isValidFirestoreDocId, stripUndefinedDeep } from "@/lib/schemas/school";
import {
  METHODOLOGY_VERSION,
  OFFICIAL_SCORE_DISPLAY_LABEL,
  computeOfficialScoreFromFacts,
  type OfficialScoreResult,
} from "@/lib/schools/scores";
import {
  BAYESIAN_PRIOR_MEAN,
  BAYESIAN_PRIOR_WEIGHT_M,
  REVIEW_DIMENSION_KEYS,
  computeReviewGroupAggregates,
} from "@/lib/reviews/bayesian-aggregate";
import type {
  BayesianDimensionAggregate,
  RatingDistribution,
  ReviewerReviewRatings,
  SchoolFactsRecord,
  StoredOfficialScoreComponent,
  StoredParentScoreAggregate,
  StoredSchoolScoreDoc,
} from "@/types";

export interface RecomputeTriggerOptions {
  trigger: "facts_save" | "nightly_cron" | "manual";
  actorUid?: string | null;
  actorEmail?: string | null;
}

/**
 * Pure deterministic builder for `schoolScores/{schoolId}`.
 * Same factRecords always produce the exact same score, components, and missingFields.
 */
export function buildStoredSchoolScoreDoc(
  schoolId: string,
  factRecords: SchoolFactsRecord[],
  computedAt: string = new Date().toISOString()
): StoredSchoolScoreDoc {
  const result = computeOfficialScoreFromFacts(factRecords);
  const officialOnly = factRecords.filter(
    (rec): rec is SchoolFactsRecord & { source: "UDISE+" | "CBSE_DISCLOSURE" } =>
      rec.source === "UDISE+" || rec.source === "CBSE_DISCLOSURE"
  );
  const primary =
    officialOnly.length > 0
      ? groupSchoolFactsByYear(officialOnly)[0]?.primary
      : undefined;

  const missingSet = new Set<string>();
  for (const comp of result.components) {
    for (const field of comp.missingFields) {
      missingSet.add(field);
    }
  }

  return {
    schoolId,
    official: {
      status: result.status,
      score: result.score,
      components: result.components,
      missingFields: Array.from(missingSet),
      insufficientComponents: result.insufficientComponents,
      ...(result.academicYear ? { academicYear: result.academicYear } : {}),
      ...(result.source ? { source: result.source } : {}),
      ...(primary?.retrievedAt ? { retrievedAt: primary.retrievedAt } : {}),
      ...(primary?.lastVerifiedAt
        ? { lastVerifiedAt: primary.lastVerifiedAt }
        : {}),
      ...(primary?.sourceUrl ? { sourceUrl: primary.sourceUrl } : {}),
      computedAt,
      displayLabel: OFFICIAL_SCORE_DISPLAY_LABEL,
    },
    methodologyVersion: METHODOLOGY_VERSION,
  };
}

export function normalizeStoredSchoolScoreDoc(
  id: string,
  data: Record<string, unknown>
): StoredSchoolScoreDoc | null {
  const officialRaw =
    data.official && typeof data.official === "object"
      ? (data.official as Record<string, unknown>)
      : null;
  if (!officialRaw) return null;

  const statusRaw = officialRaw.status;
  const status: StoredSchoolScoreDoc["official"]["status"] =
    statusRaw === "scored" ||
    statusRaw === "insufficient_data" ||
    statusRaw === "no_official_facts"
      ? statusRaw
      : "no_official_facts";

  const scoreRaw = officialRaw.score;
  const score =
    typeof scoreRaw === "number" && Number.isFinite(scoreRaw)
      ? Math.max(0, Math.min(100, Math.round(scoreRaw)))
      : null;

  const components: StoredOfficialScoreComponent[] = Array.isArray(
    officialRaw.components
  )
    ? officialRaw.components
        .filter(
          (item): item is Record<string, unknown> =>
            Boolean(item) && typeof item === "object"
        )
        .map((c) => ({
          id: String(c.id ?? "teachers_staffing") as StoredOfficialScoreComponent["id"],
          title: String(c.title ?? ""),
          weight: typeof c.weight === "number" ? c.weight : 0,
          points:
            typeof c.points === "number" && Number.isFinite(c.points)
              ? c.points
              : null,
          normalizedPct:
            typeof c.normalizedPct === "number" &&
            Number.isFinite(c.normalizedPct)
              ? c.normalizedPct
              : null,
          presentCount:
            typeof c.presentCount === "number" ? c.presentCount : 0,
          requiredCount:
            typeof c.requiredCount === "number" ? c.requiredCount : 0,
          missingFields: Array.isArray(c.missingFields)
            ? c.missingFields.filter((f): f is string => typeof f === "string")
            : [],
          insufficient: c.insufficient === true,
        }))
    : [];

  const source =
    officialRaw.source === "UDISE+" || officialRaw.source === "CBSE_DISCLOSURE"
      ? officialRaw.source
      : undefined;

  return {
    schoolId: String(data.schoolId ?? id),
    official: {
      status,
      score,
      components,
      missingFields: Array.isArray(officialRaw.missingFields)
        ? officialRaw.missingFields.filter(
            (f): f is string => typeof f === "string"
          )
        : [],
      insufficientComponents: Array.isArray(officialRaw.insufficientComponents)
        ? officialRaw.insufficientComponents.filter(
            (f): f is string => typeof f === "string"
          )
        : [],
      ...(typeof officialRaw.academicYear === "string"
        ? { academicYear: officialRaw.academicYear }
        : {}),
      ...(source ? { source } : {}),
      ...(typeof officialRaw.retrievedAt === "string"
        ? { retrievedAt: officialRaw.retrievedAt }
        : {}),
      ...(typeof officialRaw.lastVerifiedAt === "string"
        ? { lastVerifiedAt: officialRaw.lastVerifiedAt }
        : {}),
      ...(typeof officialRaw.sourceUrl === "string"
        ? { sourceUrl: officialRaw.sourceUrl }
        : {}),
      computedAt:
        typeof officialRaw.computedAt === "string"
          ? officialRaw.computedAt
          : new Date(0).toISOString(),
      displayLabel:
        typeof officialRaw.displayLabel === "string"
          ? officialRaw.displayLabel
          : OFFICIAL_SCORE_DISPLAY_LABEL,
    },
    ...(normalizeParentAggregate(data.parent)
      ? { parent: normalizeParentAggregate(data.parent)! }
      : {}),
    ...(normalizeParentAggregate(data.community)
      ? { community: normalizeParentAggregate(data.community)! }
      : {}),
    methodologyVersion:
      typeof data.methodologyVersion === "string"
        ? data.methodologyVersion
        : "",
  };
}

function normalizeDistribution(raw: unknown): RatingDistribution {
  const obj = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const count = (key: string) => {
    const val = obj[key];
    return typeof val === "number" && Number.isFinite(val) && val > 0
      ? Math.floor(val)
      : 0;
  };
  return {
    1: count("1"),
    2: count("2"),
    3: count("3"),
    4: count("4"),
    5: count("5"),
  };
}

function normalizeParentAggregate(
  raw: unknown
): StoredParentScoreAggregate | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Record<string, unknown>;
  const reviewCount =
    typeof p.reviewCount === "number" && Number.isFinite(p.reviewCount)
      ? Math.max(0, Math.floor(p.reviewCount))
      : 0;
  const olderReviewCount =
    typeof p.olderReviewCount === "number" && Number.isFinite(p.olderReviewCount)
      ? Math.max(0, Math.floor(p.olderReviewCount))
      : 0;
  const eligible =
    typeof p.eligible === "boolean" ? p.eligible : reviewCount >= 5;
  const averageRating =
    typeof p.averageRating === "number" && Number.isFinite(p.averageRating)
      ? p.averageRating
      : null;
  const score =
    typeof p.score === "number" && Number.isFinite(p.score) ? p.score : null;
  const wouldRecommendPct =
    typeof p.wouldRecommendPct === "number" &&
    Number.isFinite(p.wouldRecommendPct)
      ? p.wouldRecommendPct
      : null;
  const dimRaw =
    p.dimensionAverages && typeof p.dimensionAverages === "object"
      ? (p.dimensionAverages as Record<string, unknown>)
      : {};
  const dimensionAverages: Partial<Record<keyof ReviewerReviewRatings, number>> =
    {};
  for (const key of REVIEW_DIMENSION_KEYS) {
    const val = dimRaw[key];
    if (typeof val === "number" && Number.isFinite(val)) {
      dimensionAverages[key] = val;
    }
  }
  const dimsFullRaw =
    p.dimensions && typeof p.dimensions === "object"
      ? (p.dimensions as Record<string, unknown>)
      : {};
  const dimensions: Partial<
    Record<keyof ReviewerReviewRatings, BayesianDimensionAggregate>
  > = {};
  for (const key of REVIEW_DIMENSION_KEYS) {
    const entry = dimsFullRaw[key];
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const n =
      typeof e.n === "number" && Number.isFinite(e.n) && e.n > 0
        ? Math.floor(e.n)
        : 0;
    const average =
      typeof e.average === "number" && Number.isFinite(e.average)
        ? e.average
        : null;
    if (n === 0 || average === null) continue;
    const rawAverage =
      typeof e.rawAverage === "number" && Number.isFinite(e.rawAverage)
        ? e.rawAverage
        : average;
    const sum =
      typeof e.sum === "number" && Number.isFinite(e.sum)
        ? e.sum
        : Math.round(rawAverage * n);
    dimensions[key] = {
      average,
      rawAverage,
      sum,
      n,
      distribution: normalizeDistribution(e.distribution),
    };
  }

  return {
    reviewCount,
    olderReviewCount,
    eligible,
    averageRating,
    score,
    wouldRecommendPct,
    dimensionAverages,
    ...(Object.keys(dimensions).length > 0 ? { dimensions } : {}),
    priorWeightM:
      typeof p.priorWeightM === "number" && Number.isFinite(p.priorWeightM)
        ? p.priorWeightM
        : BAYESIAN_PRIOR_WEIGHT_M,
    priorMean:
      typeof p.priorMean === "number" && Number.isFinite(p.priorMean)
        ? p.priorMean
        : BAYESIAN_PRIOR_MEAN,
    computedAt:
      typeof p.computedAt === "string"
        ? p.computedAt
        : new Date(0).toISOString(),
  };
}

/**
 * Pure deterministic Bayesian parent review aggregate computation.
 * Includes only `status === "verified"` and `role === "parent"` reviews
 * (excludes student, alumni, teacher, deleted, rejected, pending, and `academicPressure`).
 */
export function computeParentAggregateFromReviews(
  reviews: Array<Record<string, unknown>>,
  computedAt: string = new Date().toISOString()
): StoredParentScoreAggregate {
  return computeReviewGroupAggregates(reviews, computedAt).parent;
}

/**
 * Recomputes and stores BOTH `schoolScores/{schoolId}.parent` (parents only)
 * and `schoolScores/{schoolId}.community` (student, alumni, teacher) from active
 * verified reviews. Uses `{ merge: true }` so official score data is never overwritten.
 */
export async function recomputeParentAggregateForSchool(
  schoolId: string
): Promise<StoredParentScoreAggregate | null> {
  if (!db || !isValidFirestoreDocId(schoolId)) return null;
  const snap = await db
    .collection("schoolReviews")
    .where("schoolId", "==", schoolId)
    .get();

  const docs = snap.docs.map((d) => (d.data() ?? {}) as Record<string, unknown>);
  const { parent, community } = computeReviewGroupAggregates(docs);

  await db
    .collection("schoolScores")
    .doc(schoolId)
    .set(
      stripUndefinedDeep({
        schoolId,
        parent,
        community,
        parentComputedAt: FieldValue.serverTimestamp(),
      }),
      { merge: true }
    );

  return parent;
}

export function storedDocToOfficialScoreResult(
  doc: StoredSchoolScoreDoc
): OfficialScoreResult {
  const { official } = doc;
  const label =
    official.status === "scored" && official.score !== null
      ? `${official.score}/100`
      : official.status === "insufficient_data"
        ? "Insufficient official data"
        : null;

  const detail =
    official.status === "scored" && official.score !== null
      ? `${official.displayLabel} (${official.academicYear ?? "official"} · v${doc.methodologyVersion}). Never includes parent reviews.`
      : official.status === "insufficient_data"
        ? `Insufficient official data: more than 50% of required fields are missing in ${official.insufficientComponents.join(", ")}.`
        : "No UDISE+ or CBSE disclosure facts available yet. No official score is shown.";

  return {
    status: official.status,
    eligible: official.status === "scored" && official.score !== null,
    score: official.score,
    outOf: 100,
    label,
    sourceLabel: "Official",
    displayLabel: official.displayLabel,
    methodologyVersion: doc.methodologyVersion,
    academicYear: official.academicYear,
    source: official.source,
    components: official.components,
    insufficientComponents: official.insufficientComponents,
    detail,
  };
}

export async function getSchoolScoreForPublic(
  schoolId: string,
  slug: string
): Promise<StoredSchoolScoreDoc | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("schools", `school:${slug}`);

  if (!db || !isValidFirestoreDocId(schoolId)) return null;

  try {
    const snap = await db.collection("schoolScores").doc(schoolId).get();
    if (!snap.exists) return null;
    const parsed = normalizeStoredSchoolScoreDoc(
      snap.id,
      (snap.data() ?? {}) as Record<string, unknown>
    );
    if (!parsed || parsed.methodologyVersion !== METHODOLOGY_VERSION) {
      return null;
    }
    return parsed;
  } catch (err) {
    console.warn(
      `[ShalaCheck] Failed to fetch schoolScores for "${schoolId}":`,
      err
    );
    return null;
  }
}

/**
 * Recomputes and stores `schoolScores/{schoolId}` for a single school.
 * Logs an auditLog entry if the methodologyVersion changed from the previously stored doc.
 */
export async function recomputeAndStoreOfficialScore(
  schoolId: string,
  opts: RecomputeTriggerOptions
): Promise<{
  stored: StoredSchoolScoreDoc;
  versionChanged: boolean;
  previousVersion: string | null;
} | null> {
  if (!db || !isValidFirestoreDocId(schoolId)) return null;
  const firestore = db;

  const [factsSnap, prevScoreSnap] = await Promise.all([
    firestore.collection("schoolFacts").where("schoolId", "==", schoolId).get(),
    firestore.collection("schoolScores").doc(schoolId).get(),
  ]);

  const factRecords = factsSnap.docs.map((d) =>
    normalizeSchoolFactsDoc(d.id, (d.data() ?? {}) as Record<string, unknown>)
  );

  const computedAt = new Date().toISOString();
  const nextDoc = buildStoredSchoolScoreDoc(schoolId, factRecords, computedAt);
  const prevRaw = prevScoreSnap.exists
    ? ((prevScoreSnap.data() ?? {}) as Record<string, unknown>)
    : null;
  const previousVersion =
    prevRaw && typeof prevRaw.methodologyVersion === "string"
      ? prevRaw.methodologyVersion
      : null;
  const previousScore =
    prevRaw?.official && typeof prevRaw.official === "object"
      ? ((prevRaw.official as Record<string, unknown>).score ?? null)
      : null;
  const versionChanged =
    previousVersion !== null && previousVersion !== METHODOLOGY_VERSION;

  const batch = firestore.batch();
  batch.set(
    firestore.collection("schoolScores").doc(schoolId),
    stripUndefinedDeep({
      ...nextDoc,
      serverComputedAt: FieldValue.serverTimestamp(),
    }),
    { merge: true }
  );

  if (versionChanged) {
    batch.set(firestore.collection("auditLog").doc(), {
      action: "score_methodology_version_changed",
      entityType: "schoolScores",
      entityId: schoolId,
      schoolId,
      previousMethodologyVersion: previousVersion,
      newMethodologyVersion: METHODOLOGY_VERSION,
      previousScore,
      newScore: nextDoc.official.score,
      trigger: opts.trigger,
      actorUid: opts.actorUid ?? "system",
      actorEmail: opts.actorEmail ?? null,
      createdAt: computedAt,
      serverCreatedAt: FieldValue.serverTimestamp(),
    });
  }

  await batch.commit();

  return { stored: nextDoc, versionChanged, previousVersion };
}

/**
 * Recomputes and stores `schoolScores/{schoolId}` for ALL schools in the database.
 * Writes per-school audit entries and a batch summary audit entry whenever any
 * school transitions from an older methodologyVersion to METHODOLOGY_VERSION.
 */
export async function recomputeAllOfficialScores(
  opts: RecomputeTriggerOptions
): Promise<{
  totalSchools: number;
  scoredCount: number;
  insufficientCount: number;
  noFactsCount: number;
  versionChangedCount: number;
  methodologyVersion: string;
  computedAt: string;
}> {
  const computedAt = new Date().toISOString();
  if (!db) {
    return {
      totalSchools: 0,
      scoredCount: 0,
      insufficientCount: 0,
      noFactsCount: 0,
      versionChangedCount: 0,
      methodologyVersion: METHODOLOGY_VERSION,
      computedAt,
    };
  }

  const firestore = db;
  const [schoolsSnap, factsSnap, prevScoresSnap] = await Promise.all([
    firestore.collection("schools").get(),
    firestore.collection("schoolFacts").get(),
    firestore.collection("schoolScores").get(),
  ]);

  const factsBySchool = new Map<string, SchoolFactsRecord[]>();
  for (const fDoc of factsSnap.docs) {
    const rec = normalizeSchoolFactsDoc(
      fDoc.id,
      (fDoc.data() ?? {}) as Record<string, unknown>
    );
    if (!rec.schoolId) continue;
    const list = factsBySchool.get(rec.schoolId) ?? [];
    list.push(rec);
    factsBySchool.set(rec.schoolId, list);
  }

  const prevBySchool = new Map<
    string,
    { version: string | null; score: number | null }
  >();
  for (const sDoc of prevScoresSnap.docs) {
    const d = (sDoc.data() ?? {}) as Record<string, unknown>;
    const ver =
      typeof d.methodologyVersion === "string" ? d.methodologyVersion : null;
    const official =
      d.official && typeof d.official === "object"
        ? (d.official as Record<string, unknown>)
        : null;
    const score =
      official && typeof official.score === "number" ? official.score : null;
    prevBySchool.set(sDoc.id, { version: ver, score });
  }

  let scoredCount = 0;
  let insufficientCount = 0;
  let noFactsCount = 0;
  let versionChangedCount = 0;
  const previousVersionsSet = new Set<string>();

  // Firestore batch max is 500 writes — chunk safely at 200 schools (<=400 writes w/ audit logs)
  const schoolDocs = schoolsSnap.docs;
  const CHUNK_SIZE = 200;

  for (let i = 0; i < schoolDocs.length; i += CHUNK_SIZE) {
    const chunk = schoolDocs.slice(i, i + CHUNK_SIZE);
    const batch = firestore.batch();

    for (const schoolDoc of chunk) {
      const schoolId = schoolDoc.id;
      const factRecords = factsBySchool.get(schoolId) ?? [];
      const nextDoc = buildStoredSchoolScoreDoc(
        schoolId,
        factRecords,
        computedAt
      );

      if (nextDoc.official.status === "scored") scoredCount += 1;
      else if (nextDoc.official.status === "insufficient_data") {
        insufficientCount += 1;
      } else {
        noFactsCount += 1;
      }

      batch.set(
        firestore.collection("schoolScores").doc(schoolId),
        stripUndefinedDeep({
          ...nextDoc,
          serverComputedAt: FieldValue.serverTimestamp(),
        }),
        { merge: true }
      );

      const prev = prevBySchool.get(schoolId);
      if (prev && prev.version !== null && prev.version !== METHODOLOGY_VERSION) {
        versionChangedCount += 1;
        previousVersionsSet.add(prev.version);
        batch.set(firestore.collection("auditLog").doc(), {
          action: "score_methodology_version_changed",
          entityType: "schoolScores",
          entityId: schoolId,
          schoolId,
          previousMethodologyVersion: prev.version,
          newMethodologyVersion: METHODOLOGY_VERSION,
          previousScore: prev.score,
          newScore: nextDoc.official.score,
          trigger: opts.trigger,
          actorUid: opts.actorUid ?? "system",
          actorEmail: opts.actorEmail ?? null,
          createdAt: computedAt,
          serverCreatedAt: FieldValue.serverTimestamp(),
        });
      }
    }

    await batch.commit();
  }

  if (versionChangedCount > 0) {
    await firestore.collection("auditLog").add({
      action: "score_methodology_batch_migrated",
      entityType: "schoolScores",
      previousMethodologyVersions: Array.from(previousVersionsSet),
      newMethodologyVersion: METHODOLOGY_VERSION,
      migratedCount: versionChangedCount,
      totalSchools: schoolDocs.length,
      trigger: opts.trigger,
      actorUid: opts.actorUid ?? "system",
      actorEmail: opts.actorEmail ?? null,
      createdAt: computedAt,
      serverCreatedAt: FieldValue.serverTimestamp(),
    });
  }

  return {
    totalSchools: schoolDocs.length,
    scoredCount,
    insufficientCount,
    noFactsCount,
    versionChangedCount,
    methodologyVersion: METHODOLOGY_VERSION,
    computedAt,
  };
}
