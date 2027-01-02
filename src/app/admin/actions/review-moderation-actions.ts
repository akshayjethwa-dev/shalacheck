// src/app/admin/actions/review-moderation-actions.ts
"use server";

import { revalidatePath, updateTag } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import {
  publishReviewSchema,
  rejectReviewSchema,
  requestClarificationSchema,
} from "@/lib/reviews/moderation";
import { recomputeParentAggregateForSchool } from "@/lib/data/school-scores";
import {
  schoolResponseSchema,
  validateSchoolResponseText,
} from "@/lib/reviews/school-response";
import type { ReviewRejectionReasonCategory } from "@/types";
import type { ActionResult } from "./school-actions";
import { recordAnalyticsEvent } from "@/lib/analytics/server";

interface ModerationCommitResult {
  schoolId: string;
  schoolSlug: string;
  aggregateRecomputed: boolean;
}

async function revalidateAfterModeration(
  schoolId: string,
  schoolSlug: string
): Promise<boolean> {
  let aggregateRecomputed = false;
  if (isValidFirestoreDocId(schoolId)) {
    try {
      await recomputeParentAggregateForSchool(schoolId);
      aggregateRecomputed = true;
    } catch (err) {
      console.warn(
        "[ShalaCheck] Parent score recompute failed after moderation:",
        err
      );
    }
  }

  updateTag("schools");
  if (schoolSlug) {
    updateTag(`school:${schoolSlug}`);
  }
  revalidatePath("/admin/reviews");
  return aggregateRecomputed;
}

export async function publishReview(
  reviewId: string
): Promise<ActionResult<ModerationCommitResult>> {
  const actor = await verifyAdminSession();

  const parsed = publishReviewSchema.safeParse({ reviewId });
  if (!parsed.success || !isValidFirestoreDocId(parsed.data.reviewId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid review identifier." };
  }

  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }

  const firestore = db;
  const reviewRef = firestore.collection("schoolReviews").doc(parsed.data.reviewId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const result = await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(reviewRef);
      if (!snap.exists) return { kind: "not_found" as const };

      const data = (snap.data() ?? {}) as Record<string, unknown>;
      const prevStatus = String(data.status ?? "pending");
      if (prevStatus === "deleted") {
        return { kind: "deleted" as const };
      }

      const schoolId = String(data.schoolId ?? "");
      const schoolSlug = String(data.schoolSlug ?? "");

      tx.update(reviewRef, {
        status: "verified",
        clarificationRequested: false,
        moderationReasonCategory: FieldValue.delete(),
        moderationNote: FieldValue.delete(),
        moderatedBy: actor.uid,
        moderatedAt: nowIso,
        updatedAt: nowIso,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "publish_school_review",
        entityType: "schoolReview",
        entityId: reviewRef.id,
        schoolId,
        before: {
          status: prevStatus,
          moderationReasonCategory: data.moderationReasonCategory ?? null,
          clarificationRequested: data.clarificationRequested === true,
        },
        after: {
          status: "verified",
          clarificationRequested: false,
          schoolName: data.schoolName ?? null,
          hadAllegationKeywords: data.hasAllegationKeywords === true,
          allegationKeywords: Array.isArray(data.allegationKeywords)
            ? data.allegationKeywords
            : [],
          humanReviewed: true,
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      return { kind: "ok" as const, schoolId, schoolSlug };
    });

    if (result.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Review record not found." };
    }
    if (result.kind === "deleted") {
      return {
        ok: false,
        code: "INVALID_STATE",
        error: "This review was deleted by the reviewer and cannot be published.",
      };
    }

    const aggregateRecomputed = await revalidateAfterModeration(
      result.schoolId,
      result.schoolSlug
    );

    await recordAnalyticsEvent({
      name: "review_publish",
      props: result.schoolSlug ? { schoolSlug: result.schoolSlug } : {},
      eventId: `rev_pub:${parsed.data.reviewId}`,
      source: "server",
    });

    return {
      ok: true,
      data: {
        schoolId: result.schoolId,
        schoolSlug: result.schoolSlug,
        aggregateRecomputed,
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] publishReview failed:", err);
    return { ok: false, code: "INTERNAL_ERROR", error: "Could not publish review." };
  }
}

export async function rejectReview(
  reviewId: string,
  reasonCategory: ReviewRejectionReasonCategory,
  note?: string
): Promise<ActionResult<ModerationCommitResult>> {
  const actor = await verifyAdminSession();

  const parsed = rejectReviewSchema.safeParse({
    reviewId,
    reasonCategory,
    note: note && note.trim().length > 0 ? note : undefined,
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsed.error.issues[0]?.message ?? "Provide a valid rejection reason.",
    };
  }
  if (!isValidFirestoreDocId(parsed.data.reviewId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid review identifier." };
  }

  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }

  const firestore = db;
  const reviewRef = firestore.collection("schoolReviews").doc(parsed.data.reviewId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();
  const cleanNote = parsed.data.note?.trim();

  try {
    const result = await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(reviewRef);
      if (!snap.exists) return { kind: "not_found" as const };

      const data = (snap.data() ?? {}) as Record<string, unknown>;
      const prevStatus = String(data.status ?? "pending");
      if (prevStatus === "deleted") {
        return { kind: "deleted" as const };
      }

      const schoolId = String(data.schoolId ?? "");
      const schoolSlug = String(data.schoolSlug ?? "");

      tx.update(reviewRef, {
        status: "rejected",
        moderationReasonCategory: parsed.data.reasonCategory,
        moderationNote: cleanNote ? cleanNote : FieldValue.delete(),
        clarificationRequested: false,
        moderatedBy: actor.uid,
        moderatedAt: nowIso,
        updatedAt: nowIso,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "reject_school_review",
        entityType: "schoolReview",
        entityId: reviewRef.id,
        schoolId,
        before: {
          status: prevStatus,
          moderationReasonCategory: data.moderationReasonCategory ?? null,
        },
        after: {
          status: "rejected",
          moderationReasonCategory: parsed.data.reasonCategory,
          moderationNote: cleanNote ?? null,
          schoolName: data.schoolName ?? null,
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      return { kind: "ok" as const, schoolId, schoolSlug };
    });

    if (result.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Review record not found." };
    }
    if (result.kind === "deleted") {
      return {
        ok: false,
        code: "INVALID_STATE",
        error: "This review was deleted by the reviewer and cannot be rejected.",
      };
    }

    const aggregateRecomputed = await revalidateAfterModeration(
      result.schoolId,
      result.schoolSlug
    );

    return {
      ok: true,
      data: {
        schoolId: result.schoolId,
        schoolSlug: result.schoolSlug,
        aggregateRecomputed,
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] rejectReview failed:", err);
    return { ok: false, code: "INTERNAL_ERROR", error: "Could not reject review." };
  }
}

export async function requestReviewClarification(
  reviewId: string,
  note: string
): Promise<ActionResult<ModerationCommitResult>> {
  const actor = await verifyAdminSession();

  const parsed = requestClarificationSchema.safeParse({ reviewId, note });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsed.error.issues[0]?.message ??
        "Enter a clear clarification request (at least 10 characters).",
    };
  }
  if (!isValidFirestoreDocId(parsed.data.reviewId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid review identifier." };
  }

  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }

  const firestore = db;
  const reviewRef = firestore.collection("schoolReviews").doc(parsed.data.reviewId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const result = await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(reviewRef);
      if (!snap.exists) return { kind: "not_found" as const };

      const data = (snap.data() ?? {}) as Record<string, unknown>;
      const prevStatus = String(data.status ?? "pending");
      if (prevStatus === "deleted") {
        return { kind: "deleted" as const };
      }

      const schoolId = String(data.schoolId ?? "");
      const schoolSlug = String(data.schoolSlug ?? "");

      tx.update(reviewRef, {
        status: "pending",
        clarificationRequested: true,
        clarificationNote: parsed.data.note,
        clarificationRequestedAt: nowIso,
        moderatedBy: actor.uid,
        moderatedAt: nowIso,
        updatedAt: nowIso,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "request_review_clarification",
        entityType: "schoolReview",
        entityId: reviewRef.id,
        schoolId,
        before: {
          status: prevStatus,
          clarificationRequested: data.clarificationRequested === true,
          clarificationNote: data.clarificationNote ?? null,
        },
        after: {
          status: "pending",
          clarificationRequested: true,
          clarificationNote: parsed.data.note,
          schoolName: data.schoolName ?? null,
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      return { kind: "ok" as const, schoolId, schoolSlug };
    });

    if (result.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Review record not found." };
    }
    if (result.kind === "deleted") {
      return {
        ok: false,
        code: "INVALID_STATE",
        error: "This review was deleted by the reviewer.",
      };
    }

    const aggregateRecomputed = await revalidateAfterModeration(
      result.schoolId,
      result.schoolSlug
    );

    return {
      ok: true,
      data: {
        schoolId: result.schoolId,
        schoolSlug: result.schoolSlug,
        aggregateRecomputed,
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] requestReviewClarification failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not request clarification.",
    };
  }
}

export async function resolveModerationAlert(
  alertId: string
): Promise<ActionResult<{ alertId: string }>> {
  const actor = await verifyAdminSession();
  if (!isValidFirestoreDocId(alertId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid alert identifier." };
  }
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }

  const firestore = db;
  const alertRef = firestore.collection("moderationAlerts").doc(alertId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const res = await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(alertRef);
      if (!snap.exists) return { kind: "not_found" as const };
      const data = (snap.data() ?? {}) as Record<string, unknown>;

      tx.update(alertRef, {
        status: "resolved",
        resolvedAt: nowIso,
        resolvedBy: actor.uid,
        updatedAt: nowIso,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "resolve_campaign_alert",
        entityType: "moderationAlert",
        entityId: alertId,
        schoolId: String(data.schoolId ?? ""),
        before: { status: String(data.status ?? "open") },
        after: { status: "resolved" },
        timestamp: FieldValue.serverTimestamp(),
      });

      return { kind: "ok" as const };
    });

    if (res.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Alert not found." };
    }

    revalidatePath("/admin/reviews");
    return { ok: true, data: { alertId } };
  } catch (err) {
    console.error("[ShalaCheck] resolveModerationAlert failed:", err);
    return { ok: false, code: "INTERNAL_ERROR", error: "Could not resolve alert." };
  }
}

export async function resolveModerationTicket(
  ticketId: string,
  resolutionNote?: string
): Promise<ActionResult<{ ticketId: string }>> {
  const actor = await verifyAdminSession();
  if (!isValidFirestoreDocId(ticketId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid ticket identifier." };
  }
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }

  const cleanNote =
    typeof resolutionNote === "string"
      ? resolutionNote.trim().slice(0, 500)
      : "";
  const firestore = db;
  const ticketRef = firestore.collection("moderationTickets").doc(ticketId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const res = await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(ticketRef);
      if (!snap.exists) return { kind: "not_found" as const };
      const data = (snap.data() ?? {}) as Record<string, unknown>;

      tx.update(ticketRef, {
        status: "resolved",
        resolvedAt: nowIso,
        resolvedBy: actor.uid,
        ...(cleanNote ? { resolutionNote: cleanNote } : {}),
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "resolve_moderation_ticket",
        entityType: "moderationTicket",
        entityId: ticketId,
        schoolId: String(data.schoolId ?? ""),
        before: { status: String(data.status ?? "open") },
        after: {
          status: "resolved",
          reviewId: String(data.reviewId ?? ""),
          resolutionNote: cleanNote || null,
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      return { kind: "ok" as const };
    });

    if (res.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Ticket not found." };
    }

    revalidatePath("/admin/reviews");
    return { ok: true, data: { ticketId } };
  } catch (err) {
    console.error("[ShalaCheck] resolveModerationTicket failed:", err);
    return { ok: false, code: "INTERNAL_ERROR", error: "Could not resolve ticket." };
  }
}

export async function postSchoolResponseAsAdmin(
  reviewId: string,
  responseText: string,
  responderRole: string
): Promise<
  ActionResult<{
    schoolResponse: string;
    schoolRespondedAt: string;
    schoolResponderRole: string;
  }>
> {
  const actor = await verifyAdminSession();
  if (!isValidFirestoreDocId(reviewId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid review identifier." };
  }
  const parsed = schoolResponseSchema.safeParse({
    response: responseText,
    responderRole,
  });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsed.error.issues[0]?.message ?? "Enter a valid school response.",
    };
  }
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }

  const firestore = db;
  const reviewRef = firestore.collection("schoolReviews").doc(reviewId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const txRes = await firestore.runTransaction(async (tx) => {
      const snap = await tx.get(reviewRef);
      if (!snap.exists) return { kind: "not_found" as const };
      const data = (snap.data() ?? {}) as Record<string, unknown>;
      if (data.status !== "verified") return { kind: "not_published" as const };
      if (typeof data.schoolResponse === "string" && data.schoolResponse.trim()) {
        return { kind: "already_responded" as const };
      }

      const schoolId = String(data.schoolId ?? "");
      if (!isValidFirestoreDocId(schoolId)) {
        return { kind: "not_claimed" as const };
      }
      const schoolSnap = await tx.get(firestore.collection("schools").doc(schoolId));
      const claimStatus = String(schoolSnap.data()?.claimStatus ?? "unclaimed");
      if (claimStatus !== "claimed" && claimStatus !== "verified") {
        return { kind: "not_claimed" as const };
      }

      const mod = validateSchoolResponseText(
        parsed.data.response,
        typeof data.authorUid === "string" ? data.authorUid : undefined
      );
      if (!mod.allowed) {
        return {
          kind: "blocked" as const,
          error: mod.error ?? "Response did not pass moderation checks.",
        };
      }

      tx.update(reviewRef, {
        schoolResponse: mod.sanitizedText,
        schoolRespondedAt: nowIso,
        schoolResponderRole: parsed.data.responderRole,
        schoolResponseMaskedProfanity: mod.maskedProfanity,
        schoolResponseModerationFlags: mod.flags,
        schoolResponseBy: actor.uid,
        updatedAt: nowIso,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "post_school_response",
        entityType: "schoolReview",
        entityId: reviewId,
        schoolId,
        before: { hasSchoolResponse: false },
        after: {
          hasSchoolResponse: true,
          schoolResponderRole: parsed.data.responderRole,
          maskedProfanity: mod.maskedProfanity,
          postedByAdmin: true,
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      return {
        kind: "ok" as const,
        schoolSlug: String(data.schoolSlug ?? ""),
        schoolResponse: mod.sanitizedText,
        schoolRespondedAt: nowIso,
        schoolResponderRole: parsed.data.responderRole,
      };
    });

    if (txRes.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Review not found." };
    }
    if (txRes.kind === "not_published") {
      return {
        ok: false,
        code: "INVALID_STATE",
        error: "Only published reviews can receive a school response.",
      };
    }
    if (txRes.kind === "already_responded") {
      return {
        ok: false,
        code: "ALREADY_RESPONDED",
        error: "This review already has a school response.",
      };
    }
    if (txRes.kind === "not_claimed") {
      return {
        ok: false,
        code: "SCHOOL_UNCLAIMED",
        error: "Only claimed or verified schools can post a school response.",
      };
    }
    if (txRes.kind === "blocked") {
      return { ok: false, code: "MODERATION_BLOCKED", error: txRes.error };
    }

    if (txRes.schoolSlug) updateTag(`school:${txRes.schoolSlug}`);
    revalidatePath("/admin/reviews");
    return {
      ok: true,
      data: {
        schoolResponse: txRes.schoolResponse,
        schoolRespondedAt: txRes.schoolRespondedAt,
        schoolResponderRole: txRes.schoolResponderRole,
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] postSchoolResponseAsAdmin failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not post school response.",
    };
  }
}
