import "server-only";
import { db } from "@/lib/firebase/admin";
import { getSchoolsNeedingReverification } from "@/lib/schools/staleness-job";
import {
  computeAdminMetricsSummary,
  type AdminMetricsSummary,
  type AnalyticsEventRecordInput,
  type MetricsDateRange,
} from "./metrics";

export async function loadAdminMetricsDashboard(
  range: MetricsDateRange
): Promise<{ dbConfigured: boolean; summary: AdminMetricsSummary }> {
  if (!db) {
    return {
      dbConfigured: false,
      summary: computeAdminMetricsSummary({
        range,
        totalPublishedSchools: 0,
        schoolsWithFacts: 0,
        schoolsWithOfficialScore: 0,
        reviewsPending: 0,
        publishedReviewTimestamps: [],
        flagsOpen: 0,
        staleSchools: 0,
        outdatedSchools: 0,
        events: [],
      }),
    };
  }

  const firestore = db;

  const [
    schoolsSnap,
    factsSnap,
    scoresSnap,
    reviewsSnap,
    flagsSnap,
    eventsSnap,
    reverificationList,
  ] = await Promise.all([
    firestore.collection("schools").where("status", "==", "published").get(),
    firestore.collection("schoolFacts").get(),
    firestore.collection("schoolScores").get(),
    firestore.collection("schoolReviews").get(),
    firestore.collection("dataFlags").get(),
    (() => {
      const col = firestore.collection("analyticsEvents");
      if (range.fromIso) {
        return col.where("createdAt", ">=", range.fromIso).limit(10_000).get();
      }
      return col.orderBy("createdAt", "desc").limit(10_000).get();
    })(),
    getSchoolsNeedingReverification(),
  ]);

  const publishedSchoolIds = new Set(schoolsSnap.docs.map((d) => d.id));

  const schoolsWithFactsSet = new Set<string>();
  for (const doc of factsSnap.docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    const schoolId = typeof data.schoolId === "string" ? data.schoolId : "";
    if (
      schoolId &&
      publishedSchoolIds.has(schoolId) &&
      (data.source === "UDISE+" || data.source === "CBSE_DISCLOSURE")
    ) {
      schoolsWithFactsSet.add(schoolId);
    }
  }

  const schoolsWithOfficialScoreSet = new Set<string>();
  for (const doc of scoresSnap.docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    const schoolId =
      typeof data.schoolId === "string" ? data.schoolId : doc.id;
    const official =
      data.official && typeof data.official === "object"
        ? (data.official as Record<string, unknown>)
        : null;
    if (
      publishedSchoolIds.has(schoolId) &&
      (official?.status === "scored" || typeof official?.score === "number")
    ) {
      schoolsWithOfficialScoreSet.add(schoolId);
    }
  }

  let reviewsPending = 0;
  const publishedReviewTimestamps: string[] = [];
  for (const doc of reviewsSnap.docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (data.status === "pending") {
      reviewsPending += 1;
    } else if (data.status === "verified") {
      const ts =
        typeof data.moderatedAt === "string"
          ? data.moderatedAt
          : typeof data.updatedAt === "string"
            ? data.updatedAt
            : typeof data.createdAt === "string"
              ? data.createdAt
              : null;
      if (ts) publishedReviewTimestamps.push(ts);
    }
  }

  let flagsOpen = 0;
  for (const doc of flagsSnap.docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    if (data.status === "open" || data.status === "in_review") {
      flagsOpen += 1;
    }
  }

  const events: AnalyticsEventRecordInput[] = eventsSnap.docs.map((doc) => {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    return {
      name: typeof data.name === "string" ? data.name : "",
      createdAt: typeof data.createdAt === "string" ? data.createdAt : "",
    };
  });

  const staleSchools = reverificationList.filter(
    (item) => item.worstStatus === "stale" || item.worstStatus === "outdated"
  ).length;
  const outdatedSchools = reverificationList.filter(
    (item) => item.worstStatus === "outdated"
  ).length;

  return {
    dbConfigured: true,
    summary: computeAdminMetricsSummary({
      range,
      totalPublishedSchools: publishedSchoolIds.size,
      schoolsWithFacts: schoolsWithFactsSet.size,
      schoolsWithOfficialScore: schoolsWithOfficialScoreSet.size,
      reviewsPending,
      publishedReviewTimestamps,
      flagsOpen,
      staleSchools,
      outdatedSchools,
      events,
    }),
  };
}
