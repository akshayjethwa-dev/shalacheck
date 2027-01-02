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
  getOwnerReviewBySchoolSlug,
  getReviewerSubmittedSchoolSummaries,
  sanitizeReviewForOwner,
} from "@/lib/reviewer/reviews";
import { structuredReviewSchema } from "@/lib/schemas/review";
import { evaluatePreModeration } from "@/lib/reviews/moderation";
import { runCampaignDetectionForSchool } from "@/lib/reviews/campaign-detection";
import { sanitizeOperationalExperience } from "@/lib/reviews/operational-aggregate";
import { recordAnalyticsEvent } from "@/lib/analytics/server";

const DUPLICATE_REVIEW_MESSAGE =
  "You already reviewed this school — edit your review?";

/**
 * GET /api/reviewer/reviews
 * - With `?school=<slug>`: returns the signed-in reviewer's active review for that school (if any).
 * - Without query param: returns summaries of all non-deleted schools the signed-in reviewer has reviewed.
 * Never returns `submitterPhoneHash` or any phone number.
 */
export async function GET(req: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get(REVIEWER_SESSION_COOKIE)?.value;
  const reviewer = await verifyReviewerSessionToken(token);

  if (!reviewer) {
    return NextResponse.json(
      { ok: false, code: "UNAUTHENTICATED", error: "Verification required." },
      { status: 401, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const { searchParams } = new URL(req.url);
  const schoolSlug = searchParams.get("school")?.trim().toLowerCase();

  if (schoolSlug) {
    if (!/^[a-z0-9-]+$/.test(schoolSlug)) {
      return NextResponse.json(
        { ok: false, code: "VALIDATION_ERROR", error: "Invalid school slug." },
        { status: 400, headers: { "Cache-Control": "no-store, private" } }
      );
    }
    const review = await getOwnerReviewBySchoolSlug(
      reviewer.submitterPhoneHash,
      schoolSlug
    );
    return NextResponse.json(
      { ok: true, review },
      { status: 200, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const reviews = await getReviewerSubmittedSchoolSummaries(
    reviewer.submitterPhoneHash
  );
  return NextResponse.json(
    { ok: true, reviews },
    { status: 200, headers: { "Cache-Control": "no-store, private" } }
  );
}

/**
 * POST /api/reviewer/reviews
 * Creates one active anonymous review per `(authorUid, schoolId)`.
 * Also stores `submitterPhoneHash` server-side for phone-level dedupe.
 * If an active review already exists for that school, returns 409 with the editable review.
 * If the reviewer previously soft-deleted their review for that school, allows submitting fresh.
 */
export async function POST(req: Request) {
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
        error: "Please verify your phone number before submitting a review.",
      },
      { status: 401 }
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
          "Database is not configured on this server yet. Reviews cannot be saved right now.",
      },
      { status: 503 }
    );
  }

  const schoolSnap = await db
    .collection("schools")
    .where("slug", "==", parsed.data.schoolSlug)
    .where("status", "==", "published")
    .limit(1)
    .get();

  if (schoolSnap.empty) {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "Published school not found." },
      { status: 404 }
    );
  }

  const schoolDoc = schoolSnap.docs[0]!;
  const schoolData = schoolDoc.data() as Record<string, unknown>;
  const schoolName = String(schoolData.name ?? "");

  // Enforce unique active constraint on (authorUid, schoolId) and phone hash.
  const reviewDocId = `${schoolDoc.id}_${reviewer.submitterPhoneHash}`;
  const reviewRef = db.collection("schoolReviews").doc(reviewDocId);

  const [existingSnap, authorQuerySnap] = await Promise.all([
    reviewRef.get(),
    db
      .collection("schoolReviews")
      .where("authorUid", "==", reviewer.reviewerId)
      .where("schoolId", "==", schoolDoc.id)
      .get(),
  ]);

  const activeAuthorDoc = authorQuerySnap.docs.find(
    (d) => d.data()?.status !== "deleted"
  );
  if (
    activeAuthorDoc ||
    (existingSnap.exists && existingSnap.data()?.status !== "deleted")
  ) {
    const conflictDoc =
      activeAuthorDoc ?? (existingSnap.exists ? existingSnap : null);
    const ownerReview = conflictDoc
      ? sanitizeReviewForOwner(
          conflictDoc.id,
          (conflictDoc.data() ?? {}) as Record<string, unknown>
        )
      : null;
    return NextResponse.json(
      {
        ok: false,
        code: "DUPLICATE_REVIEW",
        error: DUPLICATE_REVIEW_MESSAGE,
        review: ownerReview,
      },
      { status: 409, headers: { "Cache-Control": "no-store, private" } }
    );
  }

  const nowIso = new Date().toISOString();
  const ratings = cleanRatingsPayload(parsed.data.ratings);

  // Run automated pre-moderation rules (NEVER auto-publishes).
  const preMod = evaluatePreModeration({
    worksWell: parsed.data.worksWell,
    couldBeBetter: parsed.data.couldBeBetter,
    ratings,
  });

  // Look up account creation timestamp server-side for campaign burst detection (never exposed).
  let authorCreatedAt = reviewer.verifiedAt;
  try {
    const accSnap = await db
      .collection("reviewerAccounts")
      .doc(reviewer.submitterPhoneHash)
      .get();
    const accCreated = accSnap.data()?.createdAt;
    if (typeof accCreated === "string" && accCreated.length > 0) {
      authorCreatedAt = accCreated;
    }
  } catch {
    // Fallback to verifiedAt
  }

  const payload: Record<string, unknown> = {
    id: reviewDocId,
    schoolId: schoolDoc.id,
    schoolSlug: parsed.data.schoolSlug,
    schoolName,
    authorUid: reviewer.reviewerId,
    reviewerId: reviewer.reviewerId,
    authorCreatedAt,
    // Hash stored strictly server-side for deduplication — never exposed publicly.
    submitterPhoneHash: reviewer.submitterPhoneHash,
    role: parsed.data.role,
    childClassBand: parsed.data.childClassBand,
    yearsAtSchool: parsed.data.yearsAtSchool,
    ratings,
    wouldRecommend: parsed.data.wouldRecommend,
    worksWell: preMod.sanitizedWorksWell,
    couldBeBetter: preMod.sanitizedCouldBeBetter,
    // Language stored as submitted; never auto-translated.
    language: parsed.data.language,
    status: preMod.status,
    flagged: preMod.flagged,
    automatedFlags: preMod.automatedFlags,
    requiresManualReview: preMod.requiresManualReview,
    hasAllegationKeywords: preMod.hasAllegationKeywords,
    allegationKeywords: preMod.allegationKeywords,
    maskedProfanity: preMod.maskedProfanity,
    automatedModeration: preMod.decision === "reject",
    createdAt: nowIso,
    updatedAt: nowIso,
    createdAtServer: FieldValue.serverTimestamp(),
    updatedAtServer: FieldValue.serverTimestamp(),
  };

  if (preMod.decision === "reject" && preMod.rejectionReasonCategory) {
    payload.moderationReasonCategory = preMod.rejectionReasonCategory;
    if (preMod.rejectionNote) {
      payload.moderationNote = preMod.rejectionNote;
    }
    payload.moderatedBy = "system:pre-moderation";
    payload.moderatedAt = nowIso;
  }

  if (typeof parsed.data.academicPressure === "number") {
    // Collected strictly as a preference indicator; excluded from quality scores.
    payload.academicPressure = parsed.data.academicPressure;
  }

  payload.submissionKind = parsed.data.submissionKind;
  const cleanedOperational = sanitizeOperationalExperience(parsed.data.operational);
  if (cleanedOperational) {
    // Displayed separately under "Day-to-day reality" — never mixed into star ratings.
    payload.operational = cleanedOperational;
  }

  try {
    if (existingSnap.exists && existingSnap.data()?.status === "deleted") {
      // Re-submit cleanly over a previously soft-deleted doc so the unique key stays intact.
      await reviewRef.set({
        ...payload,
        editedAt: FieldValue.delete(),
        deletedAt: FieldValue.delete(),
        editedAfterSchoolResponse: FieldValue.delete(),
        schoolRespondedAt: FieldValue.delete(),
        schoolResponse: FieldValue.delete(),
        resubmittedAfterRejection: FieldValue.delete(),
        clarificationRequested: FieldValue.delete(),
        clarificationNote: FieldValue.delete(),
        clarificationRequestedAt: FieldValue.delete(),
        ...(cleanedOperational ? {} : { operational: FieldValue.delete() }),
        ...(preMod.decision !== "reject"
          ? {
              moderationReasonCategory: FieldValue.delete(),
              moderationNote: FieldValue.delete(),
              moderatedBy: FieldValue.delete(),
              moderatedAt: FieldValue.delete(),
            }
          : {}),
      });
    } else {
      await reviewRef.create(payload);
    }

    if (preMod.decision === "reject") {
      await db.collection("auditLog").add({
        actorUid: "system:pre-moderation",
        actorEmail: null,
        action: "auto_reject_school_review",
        entityType: "schoolReview",
        entityId: reviewDocId,
        schoolId: schoolDoc.id,
        before: { status: null },
        after: {
          status: "rejected",
          moderationReasonCategory: preMod.rejectionReasonCategory ?? null,
          automatedFlags: preMod.automatedFlags,
          hasAllegationKeywords: preMod.hasAllegationKeywords,
        },
        timestamp: FieldValue.serverTimestamp(),
      });
    }
  } catch (err) {
    const code = (err as { code?: number | string })?.code;
    if (code === 6 || code === "already-exists") {
      const refetch = await reviewRef.get();
      const ownerReview = refetch.exists
        ? sanitizeReviewForOwner(
            refetch.id,
            (refetch.data() ?? {}) as Record<string, unknown>
          )
        : null;
      return NextResponse.json(
        {
          ok: false,
          code: "DUPLICATE_REVIEW",
          error: DUPLICATE_REVIEW_MESSAGE,
          review: ownerReview,
        },
        { status: 409, headers: { "Cache-Control": "no-store, private" } }
      );
    }
    return NextResponse.json(
      {
        ok: false,
        code: "INTERNAL_ERROR",
        error: "Could not save your review right now. Please try again.",
      },
      { status: 500 }
    );
  }

  try {
    await runCampaignDetectionForSchool({
      schoolId: schoolDoc.id,
      schoolSlug: parsed.data.schoolSlug,
      schoolName,
      triggerReviewId: reviewDocId,
    });
    await recomputeParentAggregateForSchool(schoolDoc.id);
    revalidateTag("schools", "max");
    revalidateTag(`school:${parsed.data.schoolSlug}`, "max");
  } catch (err) {
    console.warn("[ShalaCheck] Failed post-submit campaign check/recompute:", err);
  }

  await recordAnalyticsEvent({
    name: "review_submit",
    props: {
      schoolSlug: parsed.data.schoolSlug,
      role: parsed.data.role,
      classBand: parsed.data.childClassBand,
      decision: preMod.decision,
    },
    eventId: `rev_sub:${reviewDocId}`,
    source: "server",
  });

  return NextResponse.json(
    {
      ok: true,
      review: sanitizeReviewForOwner(reviewDocId, payload),
      schoolName,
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
      status: 201,
      headers: { "Cache-Control": "no-store, private" },
    }
  );
}
