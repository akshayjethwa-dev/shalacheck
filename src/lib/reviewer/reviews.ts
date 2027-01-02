import "server-only";
import { db } from "@/lib/firebase/admin";
import { sanitizeOperationalExperience } from "@/lib/reviews/operational-aggregate";
import type {
  OwnerEditableReview,
  ReviewerReviewRatings,
  ReviewerSubmittedSchoolSummary,
  ReviewRejectionReasonCategory,
} from "@/types";

const VALID_REASON_CATEGORIES = new Set<ReviewRejectionReasonCategory>([
  "PII",
  "slur",
  "spam",
  "unsupported_allegation",
  "off_topic",
  "suspected_fraud",
]);

function toOptionalReasonCategory(
  val: unknown
): ReviewRejectionReasonCategory | undefined {
  return VALID_REASON_CATEGORIES.has(val as ReviewRejectionReasonCategory)
    ? (val as ReviewRejectionReasonCategory)
    : undefined;
}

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

function toOptionalRating(val: unknown): number | undefined {
  return typeof val === "number" &&
    Number.isInteger(val) &&
    val >= 1 &&
    val <= 5
    ? val
    : undefined;
}

/**
 * Strips server-only fields (like `submitterPhoneHash`) before returning a review
 * to its verified owner for editing.
 */
export function sanitizeReviewForOwner(
  id: string,
  data: Record<string, unknown>
): OwnerEditableReview {
  const ratingsRaw =
    data.ratings && typeof data.ratings === "object"
      ? (data.ratings as Record<string, unknown>)
      : {};
  const ratings: ReviewerReviewRatings = {};
  for (const key of RATING_KEYS) {
    const parsed = toOptionalRating(ratingsRaw[key]);
    if (parsed !== undefined) {
      ratings[key] = parsed;
    }
  }

  const role =
    data.role === "parent" ||
    data.role === "student" ||
    data.role === "alumni" ||
    data.role === "teacher"
      ? data.role
      : "parent";

  const childClassBand =
    data.childClassBand === "pre_primary" ||
    data.childClassBand === "primary" ||
    data.childClassBand === "middle" ||
    data.childClassBand === "secondary" ||
    data.childClassBand === "sr_secondary"
      ? data.childClassBand
      : "primary";

  const yearsAtSchool =
    data.yearsAtSchool === "current" ||
    data.yearsAtSchool === "left" ||
    data.yearsAtSchool === "alumni"
      ? data.yearsAtSchool
      : "current";

  const wouldRecommend = data.wouldRecommend === "no" ? "no" : "yes";
  const language =
    data.language === "en" || data.language === "gu" || data.language === "hi"
      ? data.language
      : "en";
  const status =
    data.status === "pending" ||
    data.status === "verified" ||
    data.status === "rejected" ||
    data.status === "deleted"
      ? data.status
      : "pending";

  const academicPressure = toOptionalRating(data.academicPressure);
  const submissionKind =
    data.submissionKind === "fee_report" ? "fee_report" : "review";
  const operational = sanitizeOperationalExperience(data.operational);
  const hasSchoolResponse = Boolean(
    (typeof data.schoolRespondedAt === "string" &&
      data.schoolRespondedAt.trim().length > 0) ||
      (typeof data.schoolResponse === "string" &&
        data.schoolResponse.trim().length > 0)
  );
  const moderationReasonCategory = toOptionalReasonCategory(
    data.moderationReasonCategory
  );

  return {
    id,
    schoolSlug: String(data.schoolSlug ?? ""),
    schoolName: String(data.schoolName ?? ""),
    ...(typeof data.authorUid === "string"
      ? { authorUid: data.authorUid }
      : typeof data.reviewerId === "string"
        ? { authorUid: data.reviewerId }
        : {}),
    role,
    childClassBand,
    yearsAtSchool,
    ratings,
    ...(academicPressure !== undefined ? { academicPressure } : {}),
    submissionKind,
    ...(operational ? { operational } : {}),
    wouldRecommend,
    worksWell: typeof data.worksWell === "string" ? data.worksWell : "",
    couldBeBetter:
      typeof data.couldBeBetter === "string" ? data.couldBeBetter : "",
    language,
    status,
    createdAt:
      typeof data.createdAt === "string"
        ? data.createdAt
        : new Date(0).toISOString(),
    ...(typeof data.updatedAt === "string" ? { updatedAt: data.updatedAt } : {}),
    ...(typeof data.editedAt === "string" ? { editedAt: data.editedAt } : {}),
    ...(hasSchoolResponse && typeof data.schoolRespondedAt === "string"
      ? { schoolRespondedAt: data.schoolRespondedAt }
      : {}),
    ...(data.editedAfterSchoolResponse === true
      ? { editedAfterSchoolResponse: true }
      : {}),
    ...(typeof data.deletedAt === "string" ? { deletedAt: data.deletedAt } : {}),
    ...(moderationReasonCategory ? { moderationReasonCategory } : {}),
    ...(typeof data.moderationNote === "string" && data.moderationNote.trim()
      ? { moderationNote: data.moderationNote }
      : {}),
    ...(data.automatedModeration === true ? { automatedModeration: true } : {}),
    ...(data.maskedProfanity === true ? { maskedProfanity: true } : {}),
    ...(data.requiresManualReview === true ? { requiresManualReview: true } : {}),
    ...(data.hasAllegationKeywords === true ? { hasAllegationKeywords: true } : {}),
    ...(data.resubmittedAfterRejection === true
      ? { resubmittedAfterRejection: true }
      : {}),
  };
}

export function cleanRatingsPayload(
  ratings: ReviewerReviewRatings
): ReviewerReviewRatings {
  const out: ReviewerReviewRatings = {};
  for (const key of RATING_KEYS) {
    const val = toOptionalRating(ratings[key]);
    if (val !== undefined) {
      out[key] = val;
    }
  }
  return out;
}

export async function getReviewerSubmittedSchoolSummaries(
  submitterPhoneHash: string
): Promise<ReviewerSubmittedSchoolSummary[]> {
  if (!db || !submitterPhoneHash) return [];
  try {
    const snap = await db
      .collection("schoolReviews")
      .where("submitterPhoneHash", "==", submitterPhoneHash)
      .get();

    return snap.docs
      .map((doc) => {
        const d = (doc.data() ?? {}) as Record<string, unknown>;
        const status: ReviewerSubmittedSchoolSummary["status"] =
          d.status === "pending" ||
          d.status === "verified" ||
          d.status === "rejected" ||
          d.status === "deleted"
            ? d.status
            : "pending";
        const moderationReasonCategory = toOptionalReasonCategory(
          d.moderationReasonCategory
        );
        return {
          id: doc.id,
          schoolSlug: String(d.schoolSlug ?? ""),
          schoolName: String(d.schoolName ?? ""),
          status,
          updatedAt:
            typeof d.updatedAt === "string"
              ? d.updatedAt
              : typeof d.createdAt === "string"
                ? d.createdAt
                : "",
          ...(typeof d.editedAt === "string" ? { editedAt: d.editedAt } : {}),
          ...(d.editedAfterSchoolResponse === true
            ? { editedAfterSchoolResponse: true }
            : {}),
          ...(moderationReasonCategory ? { moderationReasonCategory } : {}),
          ...(typeof d.moderationNote === "string" && d.moderationNote.trim()
            ? { moderationNote: d.moderationNote }
            : {}),
        };
      })
      .filter((item) => item.schoolSlug.length > 0 && item.status !== "deleted");
  } catch {
    return [];
  }
}

export async function getOwnerReviewBySchoolSlug(
  submitterPhoneHash: string,
  schoolSlug: string
): Promise<OwnerEditableReview | null> {
  if (!db || !submitterPhoneHash || !schoolSlug) return null;
  try {
    const snap = await db
      .collection("schoolReviews")
      .where("submitterPhoneHash", "==", submitterPhoneHash)
      .where("schoolSlug", "==", schoolSlug)
      .get();

    const activeDoc = snap.docs.find((d) => d.data()?.status !== "deleted");
    if (!activeDoc) return null;
    return sanitizeReviewForOwner(
      activeDoc.id,
      (activeDoc.data() ?? {}) as Record<string, unknown>
    );
  } catch {
    return null;
  }
}
