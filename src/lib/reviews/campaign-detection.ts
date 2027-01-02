import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import type { ReviewerReviewRatings } from "@/types";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import {
  detectCoordinatedCampaign,
  type CampaignCandidateReview,
  type CampaignDetectionOutcome,
} from "./campaign-rules";

export type { CampaignCandidateReview, CampaignDetectionOutcome };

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

/**
 * Evaluates coordinated campaign patterns for a single school, persists/updates
 * an open `moderationAlerts` document, and holds involved non-rejected reviews
 * in `status: "pending"` without ever deleting any review.
 */
export async function runCampaignDetectionForSchool(params: {
  schoolId: string;
  schoolSlug: string;
  schoolName: string;
  triggerReviewId?: string;
}): Promise<CampaignDetectionOutcome | null> {
  if (!db || !isValidFirestoreDocId(params.schoolId)) return null;

  try {
    const snap = await db
      .collection("schoolReviews")
      .where("schoolId", "==", params.schoolId)
      .get();

    const phoneHashesToLookup = new Set<string>();
    const rawDocs = snap.docs
      .map((d) => ({
        id: d.id,
        data: (d.data() ?? {}) as Record<string, unknown>,
      }))
      .filter((item) => item.data.status !== "deleted");

    for (const item of rawDocs) {
      if (
        typeof item.data.authorCreatedAt !== "string" &&
        typeof item.data.submitterPhoneHash === "string" &&
        item.data.submitterPhoneHash
      ) {
        phoneHashesToLookup.add(item.data.submitterPhoneHash);
      }
    }

    const accountCreatedMap = new Map<string, string>();
    if (phoneHashesToLookup.size > 0) {
      const accountRefs = Array.from(phoneHashesToLookup)
        .slice(0, 100)
        .map((hash) => db!.collection("reviewerAccounts").doc(hash));
      const accSnaps = await db.getAll(...accountRefs);
      for (const accSnap of accSnaps) {
        if (!accSnap.exists) continue;
        const createdAt = accSnap.data()?.createdAt;
        if (typeof createdAt === "string") {
          accountCreatedMap.set(accSnap.id, createdAt);
        }
      }
    }

    const candidates: CampaignCandidateReview[] = rawDocs.map(({ id, data }) => {
      const ratingsRaw =
        data.ratings && typeof data.ratings === "object"
          ? (data.ratings as Record<string, unknown>)
          : {};
      const ratings: ReviewerReviewRatings = {};
      for (const key of RATING_KEYS) {
        const val = ratingsRaw[key];
        if (typeof val === "number" && val >= 1 && val <= 5) {
          ratings[key] = val;
        }
      }
      const phoneHash =
        typeof data.submitterPhoneHash === "string"
          ? data.submitterPhoneHash
          : "";
      const authorCreatedAt =
        typeof data.authorCreatedAt === "string"
          ? data.authorCreatedAt
          : accountCreatedMap.get(phoneHash);

      return {
        id,
        schoolId: params.schoolId,
        schoolSlug: params.schoolSlug,
        schoolName: params.schoolName,
        status: String(data.status ?? "pending"),
        createdAt:
          typeof data.createdAt === "string"
            ? data.createdAt
            : new Date(0).toISOString(),
        authorCreatedAt,
        worksWell: typeof data.worksWell === "string" ? data.worksWell : "",
        couldBeBetter:
          typeof data.couldBeBetter === "string" ? data.couldBeBetter : "",
        ratings,
      };
    });

    const outcome = detectCoordinatedCampaign(candidates);
    if (!outcome.flagged) return outcome;

    const nowIso = new Date().toISOString();
    const alertId = `campaign_${params.schoolId}`;
    const alertRef = db.collection("moderationAlerts").doc(alertId);

    await alertRef.set(
      {
        schoolId: params.schoolId,
        schoolSlug: params.schoolSlug,
        schoolName: params.schoolName,
        reasons: outcome.reasons,
        reviewIds: outcome.involvedReviewIds,
        summary: outcome.summary,
        status: "open",
        detectedAt: nowIso,
        updatedAt: nowIso,
        updatedAtServer: FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    // Hold involved non-rejected reviews in `pending` with the alert flag.
    // Never automatically delete any review.
    const batch = db.batch();
    let updatedCount = 0;
    for (const reviewId of outcome.involvedReviewIds) {
      const target = rawDocs.find((d) => d.id === reviewId);
      if (!target) continue;
      if (target.data.status === "rejected") continue;

      const existingFlags = Array.isArray(target.data.automatedFlags)
        ? target.data.automatedFlags.filter(
            (f): f is string => typeof f === "string"
          )
        : [];
      const nextFlags = Array.from(
        new Set([
          ...existingFlags,
          "Coordinated campaign alert — manual review required",
        ])
      );

      const updateFields: Record<string, unknown> = {
        flagged: true,
        requiresManualReview: true,
        campaignAlertId: alertId,
        automatedFlags: nextFlags,
        updatedAt: nowIso,
      };

      if (
        reviewId === params.triggerReviewId ||
        target.data.status !== "verified"
      ) {
        updateFields.status = "pending";
      }

      batch.update(db.collection("schoolReviews").doc(reviewId), updateFields);
      updatedCount += 1;
    }

    if (updatedCount > 0) {
      await batch.commit();
    }

    return outcome;
  } catch (err) {
    console.warn("[ShalaCheck] Campaign detection failed:", err);
    return null;
  }
}
