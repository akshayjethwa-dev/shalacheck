import "server-only";
import { db } from "@/lib/firebase/admin";
import { evaluatePreModeration } from "@/lib/reviews/moderation";
import { sanitizeOperationalExperience } from "@/lib/reviews/operational-aggregate";
import type {
  AdminModerationReview,
  ModerationAlert,
  ModerationTicket,
  ReviewerReviewRatings,
  ReviewRejectionReasonCategory,
  SchoolResponderRole,
} from "@/types";

const VALID_RESPONDER_ROLES = new Set<SchoolResponderRole>([
  "Principal",
  "Trustee",
  "Administrator",
  "Authorized Representative",
]);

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

const VALID_REASON_CATEGORIES = new Set<ReviewRejectionReasonCategory>([
  "PII",
  "slur",
  "spam",
  "unsupported_allegation",
  "off_topic",
  "suspected_fraud",
]);

function normalizeAdminReviewDoc(
  id: string,
  data: Record<string, unknown>
): AdminModerationReview | null {
  if (data.status === "deleted") return null;

  const ratingsRaw =
    data.ratings && typeof data.ratings === "object"
      ? (data.ratings as Record<string, unknown>)
      : {};
  const ratings: ReviewerReviewRatings = {};
  for (const key of RATING_KEYS) {
    const val = ratingsRaw[key];
    if (typeof val === "number" && Number.isInteger(val) && val >= 1 && val <= 5) {
      ratings[key] = val;
    }
  }

  const role: AdminModerationReview["role"] =
    data.role === "parent" ||
    data.role === "student" ||
    data.role === "alumni" ||
    data.role === "teacher"
      ? data.role
      : "parent";

  const childClassBand: AdminModerationReview["childClassBand"] =
    data.childClassBand === "pre_primary" ||
    data.childClassBand === "primary" ||
    data.childClassBand === "middle" ||
    data.childClassBand === "secondary" ||
    data.childClassBand === "sr_secondary"
      ? data.childClassBand
      : "primary";

  const yearsAtSchool: AdminModerationReview["yearsAtSchool"] =
    data.yearsAtSchool === "current" ||
    data.yearsAtSchool === "left" ||
    data.yearsAtSchool === "alumni"
      ? data.yearsAtSchool
      : "current";

  const status: AdminModerationReview["status"] =
    data.status === "verified" || data.status === "published"
      ? "verified"
      : data.status === "rejected"
        ? "rejected"
        : "pending";

  const language: AdminModerationReview["language"] =
    data.language === "en" || data.language === "gu" || data.language === "hi"
      ? data.language
      : "en";

  const worksWell = typeof data.worksWell === "string" ? data.worksWell : "";
  const couldBeBetter =
    typeof data.couldBeBetter === "string" ? data.couldBeBetter : "";

  const storedFlags = Array.isArray(data.automatedFlags)
    ? data.automatedFlags.filter((f): f is string => typeof f === "string")
    : [];

  const editedAfterSchoolResponse = data.editedAfterSchoolResponse === true;
  const resubmittedAfterRejection = data.resubmittedAfterRejection === true;
  const evaluated = evaluatePreModeration({
    worksWell,
    couldBeBetter,
    ratings,
    editedAfterSchoolResponse,
    resubmittedAfterRejection,
  });
  const mergedFlags = new Set<string>(storedFlags);
  for (const flag of evaluated.automatedFlags) {
    mergedFlags.add(flag);
  }
  const automatedFlags = Array.from(mergedFlags);

  const storedAllegations = Array.isArray(data.allegationKeywords)
    ? data.allegationKeywords.filter((k): k is string => typeof k === "string")
    : [];
  const allegationKeywords = Array.from(
    new Set([...storedAllegations, ...evaluated.allegationKeywords])
  );
  const hasAllegationKeywords =
    data.hasAllegationKeywords === true || allegationKeywords.length > 0;
  const maskedProfanity =
    data.maskedProfanity === true || evaluated.maskedProfanity;
  const requiresManualReview =
    data.requiresManualReview === true ||
    hasAllegationKeywords ||
    evaluated.requiresManualReview;

  const reasonRaw = String(data.moderationReasonCategory ?? "");
  const moderationReasonCategory = VALID_REASON_CATEGORIES.has(
    reasonRaw as ReviewRejectionReasonCategory
  )
    ? (reasonRaw as ReviewRejectionReasonCategory)
    : undefined;

  const academicPressure =
    typeof data.academicPressure === "number" &&
    data.academicPressure >= 1 &&
    data.academicPressure <= 5
      ? data.academicPressure
      : undefined;

  const submissionKind: AdminModerationReview["submissionKind"] =
    data.submissionKind === "fee_report" ? "fee_report" : "review";
  const operational = sanitizeOperationalExperience(data.operational);

  return {
    id,
    schoolId: String(data.schoolId ?? ""),
    schoolSlug: String(data.schoolSlug ?? ""),
    schoolName: String(data.schoolName ?? "Unknown school"),
    authorUid: String(data.authorUid ?? data.reviewerId ?? "anonymous"),
    role,
    childClassBand,
    yearsAtSchool,
    ratings,
    ...(academicPressure !== undefined ? { academicPressure } : {}),
    ...(submissionKind === "fee_report" ? { submissionKind } : {}),
    ...(operational ? { operational } : {}),
    wouldRecommend: data.wouldRecommend === "no" ? "no" : "yes",
    worksWell,
    couldBeBetter,
    language,
    status,
    automatedFlags,
    isFlagged: data.flagged === true || automatedFlags.length > 0,
    ...(requiresManualReview ? { requiresManualReview: true } : {}),
    ...(hasAllegationKeywords
      ? { hasAllegationKeywords: true, allegationKeywords }
      : {}),
    ...(maskedProfanity ? { maskedProfanity: true } : {}),
    ...(data.automatedModeration === true ? { automatedModeration: true } : {}),
    ...(resubmittedAfterRejection ? { resubmittedAfterRejection: true } : {}),
    submittedAt:
      typeof data.createdAt === "string"
        ? data.createdAt
        : new Date(0).toISOString(),
    ...(typeof data.updatedAt === "string" ? { updatedAt: data.updatedAt } : {}),
    ...(typeof data.editedAt === "string" ? { editedAt: data.editedAt } : {}),
    ...(editedAfterSchoolResponse ? { editedAfterSchoolResponse: true } : {}),
    ...(moderationReasonCategory ? { moderationReasonCategory } : {}),
    ...(typeof data.moderationNote === "string"
      ? { moderationNote: data.moderationNote }
      : {}),
    ...(data.clarificationRequested === true
      ? { clarificationRequested: true }
      : {}),
    ...(typeof data.clarificationNote === "string"
      ? { clarificationNote: data.clarificationNote }
      : {}),
    ...(typeof data.clarificationRequestedAt === "string"
      ? { clarificationRequestedAt: data.clarificationRequestedAt }
      : {}),
    ...(typeof data.moderatedAt === "string"
      ? { moderatedAt: data.moderatedAt }
      : {}),
    ...(typeof data.moderatedBy === "string"
      ? { moderatedBy: data.moderatedBy }
      : {}),
    ...(typeof data.schoolResponse === "string" && data.schoolResponse.trim()
      ? { schoolResponse: data.schoolResponse }
      : {}),
    ...(typeof data.schoolRespondedAt === "string"
      ? { schoolRespondedAt: data.schoolRespondedAt }
      : {}),
    ...(VALID_RESPONDER_ROLES.has(data.schoolResponderRole as SchoolResponderRole)
      ? { schoolResponderRole: data.schoolResponderRole as SchoolResponderRole }
      : {}),
    ...(typeof data.helpfulCount === "number" && data.helpfulCount > 0
      ? { helpfulCount: Math.floor(data.helpfulCount) }
      : {}),
    ...(typeof data.campaignAlertId === "string"
      ? { campaignAlertId: data.campaignAlertId }
      : {}),
  };
}

/**
 * Loads all non-deleted reviews for the admin moderation queue.
 * Never returns `submitterPhoneHash` or any phone number to the admin UI.
 */
export async function getAllReviewsForAdmin(): Promise<AdminModerationReview[]> {
  if (!db) return [];

  try {
    const snap = await db.collection("schoolReviews").get();
    const items: AdminModerationReview[] = [];
    for (const doc of snap.docs) {
      const normalized = normalizeAdminReviewDoc(
        doc.id,
        (doc.data() ?? {}) as Record<string, unknown>
      );
      if (normalized) items.push(normalized);
    }
    items.sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
    return items;
  } catch (err) {
    console.warn("[ShalaCheck] Failed to load reviews for admin:", err);
    return [];
  }
}

export async function getModerationAlertsForAdmin(): Promise<ModerationAlert[]> {
  if (!db) return [];
  try {
    const snap = await db.collection("moderationAlerts").get();
    const items: ModerationAlert[] = snap.docs.map((doc) => {
      const d = (doc.data() ?? {}) as Record<string, unknown>;
      return {
        id: doc.id,
        schoolId: String(d.schoolId ?? ""),
        schoolSlug: String(d.schoolSlug ?? ""),
        schoolName: String(d.schoolName ?? "Unknown school"),
        reasons: Array.isArray(d.reasons)
          ? d.reasons.filter((r): r is string => typeof r === "string")
          : [],
        reviewIds: Array.isArray(d.reviewIds)
          ? d.reviewIds.filter((r): r is string => typeof r === "string")
          : [],
        summary: String(d.summary ?? ""),
        status: d.status === "resolved" ? "resolved" : "open",
        detectedAt:
          typeof d.detectedAt === "string"
            ? d.detectedAt
            : new Date(0).toISOString(),
        updatedAt:
          typeof d.updatedAt === "string"
            ? d.updatedAt
            : new Date(0).toISOString(),
        ...(typeof d.resolvedAt === "string" ? { resolvedAt: d.resolvedAt } : {}),
        ...(typeof d.resolvedBy === "string" ? { resolvedBy: d.resolvedBy } : {}),
      };
    });
    items.sort((a, b) => {
      if (a.status !== b.status) return a.status === "open" ? -1 : 1;
      return b.updatedAt.localeCompare(a.updatedAt);
    });
    return items;
  } catch (err) {
    console.warn("[ShalaCheck] Failed to load moderation alerts:", err);
    return [];
  }
}

export async function getModerationTicketsForAdmin(): Promise<ModerationTicket[]> {
  if (!db) return [];
  try {
    const snap = await db.collection("moderationTickets").get();
    const items: ModerationTicket[] = snap.docs.map((doc) => {
      const d = (doc.data() ?? {}) as Record<string, unknown>;
      const reasonRaw = String(d.reasonCategory ?? "off_topic");
      const reasonCategory = VALID_REASON_CATEGORIES.has(
        reasonRaw as ReviewRejectionReasonCategory
      )
        ? (reasonRaw as ReviewRejectionReasonCategory)
        : "off_topic";
      return {
        id: doc.id,
        schoolId: String(d.schoolId ?? ""),
        schoolSlug: String(d.schoolSlug ?? ""),
        schoolName: String(d.schoolName ?? "Unknown school"),
        reviewId: String(d.reviewId ?? ""),
        reasonCategory,
        details: String(d.details ?? ""),
        reporterRole: String(d.reporterRole ?? "Administrator"),
        status: d.status === "resolved" ? "resolved" : "open",
        createdAt:
          typeof d.createdAt === "string"
            ? d.createdAt
            : new Date(0).toISOString(),
        ...(typeof d.resolvedAt === "string" ? { resolvedAt: d.resolvedAt } : {}),
        ...(typeof d.resolvedBy === "string" ? { resolvedBy: d.resolvedBy } : {}),
        ...(typeof d.resolutionNote === "string"
          ? { resolutionNote: d.resolutionNote }
          : {}),
      };
    });
    items.sort((a, b) => {
      if (a.status !== b.status) return a.status === "open" ? -1 : 1;
      return b.createdAt.localeCompare(a.createdAt);
    });
    return items;
  } catch (err) {
    console.warn("[ShalaCheck] Failed to load moderation tickets:", err);
    return [];
  }
}
