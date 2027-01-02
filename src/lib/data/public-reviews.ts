import "server-only";
import { db } from "@/lib/firebase/admin";
import { sanitizeOperationalExperience } from "@/lib/reviews/operational-aggregate";
import type {
  PublicSchoolReview,
  ReviewerReviewRatings,
  SchoolResponderRole,
} from "@/types";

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

const VALID_ROLES = new Set<SchoolResponderRole>([
  "Principal",
  "Trustee",
  "Administrator",
  "Authorized Representative",
]);

/**
 * Loads published (`status === "verified"`) parent reviews for public display.
 * Strictly strips `authorUid`, `submitterPhoneHash`, and internal moderation fields.
 */
export async function getPublishedReviewsForSchool(
  schoolId: string,
  schoolSlug: string,
  viewerReviewerId?: string
): Promise<PublicSchoolReview[]> {
  if (!db || !schoolId) return [];

  try {
    const snap = await db
      .collection("schoolReviews")
      .where("schoolId", "==", schoolId)
      .where("status", "==", "verified")
      .get();

    const reviews: PublicSchoolReview[] = [];
    for (const doc of snap.docs) {
      const data = (doc.data() ?? {}) as Record<string, unknown>;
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

      const role: PublicSchoolReview["role"] =
        data.role === "parent" ||
        data.role === "student" ||
        data.role === "alumni" ||
        data.role === "teacher"
          ? data.role
          : "parent";

      const childClassBand: PublicSchoolReview["childClassBand"] =
        data.childClassBand === "pre_primary" ||
        data.childClassBand === "primary" ||
        data.childClassBand === "middle" ||
        data.childClassBand === "secondary" ||
        data.childClassBand === "sr_secondary"
          ? data.childClassBand
          : "primary";

      const yearsAtSchool: PublicSchoolReview["yearsAtSchool"] =
        data.yearsAtSchool === "current" ||
        data.yearsAtSchool === "left" ||
        data.yearsAtSchool === "alumni"
          ? data.yearsAtSchool
          : "current";

      const language: PublicSchoolReview["language"] =
        data.language === "en" || data.language === "gu" || data.language === "hi"
          ? data.language
          : "en";

      const academicPressure =
        typeof data.academicPressure === "number" &&
        data.academicPressure >= 1 &&
        data.academicPressure <= 5
          ? data.academicPressure
          : undefined;

      const submissionKind: PublicSchoolReview["submissionKind"] =
        data.submissionKind === "fee_report" ? "fee_report" : "review";
      const operational = sanitizeOperationalExperience(data.operational);

      const schoolResponderRole = VALID_ROLES.has(
        data.schoolResponderRole as SchoolResponderRole
      )
        ? (data.schoolResponderRole as SchoolResponderRole)
        : undefined;

      const helpfulCount =
        typeof data.helpfulCount === "number" &&
        Number.isFinite(data.helpfulCount) &&
        data.helpfulCount > 0
          ? Math.floor(data.helpfulCount)
          : 0;

      reviews.push({
        id: doc.id,
        schoolSlug: String(data.schoolSlug ?? schoolSlug),
        role,
        childClassBand,
        yearsAtSchool,
        ratings,
        ...(academicPressure !== undefined ? { academicPressure } : {}),
        ...(submissionKind === "fee_report" ? { submissionKind } : {}),
        ...(operational ? { operational } : {}),
        wouldRecommend: data.wouldRecommend === "no" ? "no" : "yes",
        worksWell: typeof data.worksWell === "string" ? data.worksWell : "",
        couldBeBetter:
          typeof data.couldBeBetter === "string" ? data.couldBeBetter : "",
        language,
        createdAt:
          typeof data.createdAt === "string"
            ? data.createdAt
            : new Date(0).toISOString(),
        ...(typeof data.editedAt === "string" ? { editedAt: data.editedAt } : {}),
        ...(data.editedAfterSchoolResponse === true
          ? { editedAfterSchoolResponse: true }
          : {}),
        ...(typeof data.schoolResponse === "string" && data.schoolResponse.trim()
          ? { schoolResponse: data.schoolResponse }
          : {}),
        ...(typeof data.schoolRespondedAt === "string"
          ? { schoolRespondedAt: data.schoolRespondedAt }
          : {}),
        ...(schoolResponderRole ? { schoolResponderRole } : {}),
        helpfulCount,
      });
    }

    // If a verified reviewer is viewing the page, check which reviews they already voted helpful.
    if (viewerReviewerId && reviews.length > 0) {
      const voteRefs = reviews.map((r) =>
        db!.collection("reviewHelpfulVotes").doc(`${r.id}_${viewerReviewerId}`)
      );
      const voteSnaps = await db.getAll(...voteRefs);
      voteSnaps.forEach((vs, idx) => {
        if (vs.exists && reviews[idx]) {
          reviews[idx]!.viewerVotedHelpful = true;
        }
      });
    }

    reviews.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return reviews;
  } catch (err) {
    console.warn("[ShalaCheck] Failed to load published reviews:", err);
    return [];
  }
}
