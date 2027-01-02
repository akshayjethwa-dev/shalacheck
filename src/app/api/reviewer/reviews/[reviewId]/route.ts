import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { FieldValue } from "firebase-admin/firestore";
import { isValidSameOriginRequest } from "@/lib/auth/constants";
import { db } from "@/lib/firebase/admin";
import { recomputeParentAggregateForSchool } from "@/lib/data/school-scores";
import { REVIEWER_SESSION_COOKIE } from "@/lib/reviewer/constants";
import { verifyReviewerSessionToken } from "@/lib/reviewer/session";
import {
  cleanRatingsPayload,
  sanitizeReviewForOwner,
} from "@/lib/reviewer/reviews";
import { structuredReviewSchema } from "@/lib/schemas/review";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import { evaluatePreModeration } from "@/lib/reviews/moderation";
import { runCampaignDetectionForSchool } from "@/lib/reviews/campaign-detection";
import { sanitizeOperationalExperience } from "@/lib/reviews/operational-aggregate";

function isReviewOwner(
  existingData: Record<string, unknown>,
  reviewer: { reviewerId: string; submitterPhoneHash: string }
): boolean {
  if (
    typeof existingData.authorUid === "string" &&
    existingData.authorUid === reviewer.reviewerId
  ) {
    return true;
  }
  return existingData.submitterPhoneHash === reviewer.submitterPhoneHash;
}

/**
 * PUT /api/reviewer/reviews/[reviewId]
 * Allows a verified reviewer to edit their own active review.
 * Sets `editedAt` and marks `editedAfterSchoolResponse: true` when the school has already responded.
 * Recomputes the school's parent review aggregate after updating.
 */
export async function PUT(
  req: Request,
  context: { params: Promise<{ reviewId: string }> }
) {
  if (!isValidSameOriginRequest(req.headers)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Invalid request origin." },
      { status: 403 }
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(REVIEWER_SESSION_COOKIE)?.value;
  const reviewer = await verifyReviewerSessionToken(token);

  if (!reviewer) {
    return NextResponse.json(
      {
        ok: false,
        code: "UNAUTHENTICATED",
        error: "Please verify your phone number before editing your review.",
      },
      { status: 401 }
    );
  }

  const { reviewId } = await context.params;
  if (!isValidFirestoreDocId(reviewId)) {
    return NextResponse.json(
      { ok: false, code: "BAD_REQUEST", error: "Invalid review ID." },
      { status: 400 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "BAD_REQUEST", error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const parsed = structuredReviewSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error:
          parsed.error.issues[0]?.message ??
          "Please check all required review fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  if (!db) {
    return NextResponse.json(
      {
        ok: false,
        code: "CONFIG_MISSING",
        error:
          "Database is not configured on this server yet. Reviews cannot be updated right now.",
      },
      { status: 503 }
    );
  }

  const reviewRef = db.collection("schoolReviews").doc(reviewId);
  const existingSnap = await reviewRef.get();
  if (!existingSnap.exists) {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "Review not found." },
      { status: 404 }
    );
  }

  const existingData = (existingSnap.data() ?? {}) as Record<string, unknown>;
  if (!isReviewOwner(existingData, reviewer)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN",
        error: "You do not have permission to edit this review.",
      },
      { status: 403 }
    );
  }

  if (existingData.status === "deleted") {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "This review has been deleted." },
      { status: 404 }
    );
  }

  const nowIso = new Date().toISOString();
  const ratings = cleanRatingsPayload(parsed.data.ratings);

  const hasSchoolResponse = Boolean(
    (typeof existingData.schoolRespondedAt === "string" &&
      existingData.schoolRespondedAt.trim().length > 0) ||
      (typeof existingData.schoolResponse === "string" &&
        existingData.schoolResponse.trim().length > 0)
  );
  const editedAfterSchoolResponse =
    existingData.editedAfterSchoolResponse === true || hasSchoolResponse;
  const wasRejected = existingData.status === "rejected";
  const resubmittedAfterRejection =
    wasRejected || existingData.resubmittedAfterRejection === true;

  // Re-run automated pre-moderation rules fresh on every edit/resubmission.
  const preMod = evaluatePreModeration({
    worksWell: parsed.data.worksWell,
    couldBeBetter: parsed.data.couldBeBetter,
    ratings,
    editedAfterSchoolResponse,
    resubmittedAfterRejection,
  });

  const updates: Record<string, unknown> = {
    authorUid: reviewer.reviewerId,
    role: parsed.data.role,
    childClassBand: parsed.data.childClassBand,
    yearsAtSchool: parsed.data.yearsAtSchool,
    ratings,
    wouldRecommend: parsed.data.wouldRecommend,
    worksWell: preMod.sanitizedWorksWell,
    couldBeBetter: preMod.sanitizedCouldBeBetter,
    language: parsed.data.language,
    // Re-queue for moderation (or auto-reject if spam link / severe profanity remains).
    status: preMod.status,
    flagged: preMod.flagged,
    automatedFlags: preMod.automatedFlags,
    requiresManualReview: preMod.requiresManualReview,
    hasAllegationKeywords: preMod.hasAllegationKeywords,
    allegationKeywords: preMod.allegationKeywords,
    maskedProfanity: preMod.maskedProfanity,
    automatedModeration: preMod.decision === "reject",
    updatedAt: nowIso,
    editedAt: nowIso,
    updatedAtServer: FieldValue.serverTimestamp(),
    ...(editedAfterSchoolResponse ? { editedAfterSchoolResponse: true } : {}),
    ...(resubmittedAfterRejection
      ? { resubmittedAfterRejection: true, resubmittedAt: nowIso }
      : {}),
  };

  if (preMod.decision === "reject" && preMod.rejectionReasonCategory) {
    updates.moderationReasonCategory = preMod.rejectionReasonCategory;
    if (preMod.rejectionNote) {
      updates.moderationNote = preMod.rejectionNote;
    } else {
      updates.moderationNote = FieldValue.delete();
    }
    updates.moderatedBy = "system:pre-moderation";
    updates.moderatedAt = nowIso;
  } else {
    // Clear previous rejection metadata when reviewer fixes and resubmits.
    updates.moderationReasonCategory = FieldValue.delete();
    updates.moderationNote = FieldValue.delete();
    updates.clarificationRequested = false;
  }

  if (typeof parsed.data.academicPressure === "number") {
    updates.academicPressure = parsed.data.academicPressure;
  } else {
    updates.academicPressure = FieldValue.delete();
  }

  updates.submissionKind = parsed.data.submissionKind;
  const cleanedOperational = sanitizeOperationalExperience(parsed.data.operational);
  if (cleanedOperational) {
    updates.operational = cleanedOperational;
  } else {
    updates.operational = FieldValue.delete();
  }

  try {
    await reviewRef.update(updates);

    if (preMod.decision === "reject") {
      await db.collection("auditLog").add({
        actorUid: "system:pre-moderation",
        actorEmail: null,
        action: "auto_reject_school_review",
        entityType: "schoolReview",
        entityId: reviewId,
        schoolId: String(existingData.schoolId ?? ""),
        before: { status: String(existingData.status ?? "pending") },
        after: {
          status: "rejected",
          moderationReasonCategory: preMod.rejectionReasonCategory ?? null,
          automatedFlags: preMod.automatedFlags,
          hasAllegationKeywords: preMod.hasAllegationKeywords,
          resubmittedAfterRejection,
        },
        timestamp: FieldValue.serverTimestamp(),
      });
    }
  } catch {
    return NextResponse.json(
      {
        ok: false,
        code: "INTERNAL_ERROR",
        error: "Could not update your review right now. Please try again.",
      },
      { status: 500 }
    );
  }

  const schoolId = String(existingData.schoolId ?? "");
  const schoolSlug = String(existingData.schoolSlug ?? "");
  try {
    if (schoolId) {
      await runCampaignDetectionForSchool({
        schoolId,
        schoolSlug,
        schoolName: String(existingData.schoolName ?? ""),
        triggerReviewId: reviewId,
      });
      await recomputeParentAggregateForSchool(schoolId);
    }
    revalidateTag("schools", "max");
    if (schoolSlug) revalidateTag(`school:${schoolSlug}`, "max");
  } catch (err) {
    console.warn("[ShalaCheck] Failed post-edit campaign check/recompute:", err);
  }

  const merged: Record<string, unknown> = {
    ...existingData,
    ...updates,
    academicPressure:
      typeof parsed.data.academicPressure === "number"
        ? parsed.data.academicPressure
        : undefined,
    submissionKind: parsed.data.submissionKind,
    operational: cleanedOperational,
    moderationReasonCategory:
      preMod.decision === "reject"
        ? preMod.rejectionReasonCategory
        : undefined,
    moderationNote:
      preMod.decision === "reject" ? preMod.rejectionNote : undefined,
  };

  return NextResponse.json(
    {
      ok: true,
      review: sanitizeReviewForOwner(reviewId, merged),
      schoolName: String(existingData.schoolName ?? ""),
      status: preMod.status,
      moderation: {
        decision: preMod.decision,
        maskedProfanity: preMod.maskedProfanity,
        requiresManualReview: preMod.requiresManualReview,
        hasAllegationKeywords: preMod.hasAllegationKeywords,
        rejectionReasonCategory: preMod.rejectionReasonCategory ?? null,
        rejectionNote: preMod.rejectionNote ?? null,
      },
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, private" },
    }
  );
}

/**
 * DELETE /api/reviewer/reviews/[reviewId]
 * Soft-deletes the reviewer's own review (`status: "deleted"`) and recomputes
 * the school's parent score aggregate.
 */
export async function DELETE(
  req: Request,
  context: { params: Promise<{ reviewId: string }> }
) {
  if (!isValidSameOriginRequest(req.headers)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Invalid request origin." },
      { status: 403 }
    );
  }

  const cookieStore = await cookies();
  const token = cookieStore.get(REVIEWER_SESSION_COOKIE)?.value;
  const reviewer = await verifyReviewerSessionToken(token);

  if (!reviewer) {
    return NextResponse.json(
      {
        ok: false,
        code: "UNAUTHENTICATED",
        error: "Please verify your phone number before deleting your review.",
      },
      { status: 401 }
    );
  }

  const { reviewId } = await context.params;
  if (!isValidFirestoreDocId(reviewId)) {
    return NextResponse.json(
      { ok: false, code: "BAD_REQUEST", error: "Invalid review ID." },
      { status: 400 }
    );
  }

  if (!db) {
    return NextResponse.json(
      {
        ok: false,
        code: "CONFIG_MISSING",
        error:
          "Database is not configured on this server yet. Reviews cannot be deleted right now.",
      },
      { status: 503 }
    );
  }

  const reviewRef = db.collection("schoolReviews").doc(reviewId);
  const existingSnap = await reviewRef.get();
  if (!existingSnap.exists) {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "Review not found." },
      { status: 404 }
    );
  }

  const existingData = (existingSnap.data() ?? {}) as Record<string, unknown>;
  if (!isReviewOwner(existingData, reviewer)) {
    return NextResponse.json(
      {
        ok: false,
        code: "FORBIDDEN",
        error: "You do not have permission to delete this review.",
      },
      { status: 403 }
    );
  }

  const nowIso = new Date().toISOString();
  const schoolId = String(existingData.schoolId ?? "");
  const schoolSlug = String(existingData.schoolSlug ?? "");

  if (existingData.status !== "deleted") {
    try {
      await reviewRef.update({
        status: "deleted",
        deletedAt: nowIso,
        updatedAt: nowIso,
        updatedAtServer: FieldValue.serverTimestamp(),
      });
    } catch {
      return NextResponse.json(
        {
          ok: false,
          code: "INTERNAL_ERROR",
          error: "Could not delete your review right now. Please try again.",
        },
        { status: 500 }
      );
    }
  }

  let aggregate = null;
  try {
    if (schoolId) {
      aggregate = await recomputeParentAggregateForSchool(schoolId);
    }
    revalidateTag("schools", "max");
    if (schoolSlug) revalidateTag(`school:${schoolSlug}`, "max");
  } catch (err) {
    console.warn("[ShalaCheck] Failed to recompute parent aggregate after delete:", err);
  }

  return NextResponse.json(
    {
      ok: true,
      deleted: true,
      reviewId,
      schoolSlug,
      schoolName: String(existingData.schoolName ?? ""),
      aggregate,
    },
    {
      status: 200,
      headers: { "Cache-Control": "no-store, private" },
    }
  );
}
