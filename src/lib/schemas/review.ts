import { z } from "zod";

export const REVIEWER_ROLES = [
  { value: "parent", label: "Parent" },
  { value: "student", label: "Student" },
  { value: "alumni", label: "Alumni" },
  { value: "teacher", label: "Teacher" },
] as const;

export const CHILD_CLASS_BANDS = [
  { value: "pre_primary", label: "Pre-primary (Nursery–KG)" },
  { value: "primary", label: "Primary (Classes 1–5)" },
  { value: "middle", label: "Middle (Classes 6–8)" },
  { value: "secondary", label: "Secondary (Classes 9–10)" },
  { value: "sr_secondary", label: "Sr. Secondary (Classes 11–12)" },
] as const;

export const YEARS_AT_SCHOOL_OPTIONS = [
  { value: "current", label: "Currently enrolled" },
  { value: "left", label: "Left school" },
  { value: "alumni", label: "Alumni" },
] as const;

export const REVIEW_LANGUAGES = [
  { value: "en", label: "English" },
  { value: "gu", label: "Gujarati (ગુજરાતી)" },
  { value: "hi", label: "Hindi (हिन्दी)" },
] as const;

export const SCORED_RATING_DIMENSIONS = [
  {
    key: "teachingQuality",
    label: "Teaching quality",
    hint: "Subject clarity, pedagogy, and consistency",
  },
  {
    key: "teacherAttention",
    label: "Teacher attention",
    hint: "Individual support and doubt-clearing",
  },
  {
    key: "safety",
    label: "Safety & security",
    hint: "Supervision, gate checks, bullying response",
  },
  {
    key: "infrastructure",
    label: "Infrastructure",
    hint: "Classrooms, toilets, labs, playground",
  },
  {
    key: "administration",
    label: "Administration",
    hint: "Communication, notices, issue resolution",
  },
  {
    key: "valueForMoney",
    label: "Value for money",
    hint: "Quality relative to total fees charged",
  },
  {
    key: "activities",
    label: "Activities & sports",
    hint: "Co-curriculars, arts, sports, events",
  },
  {
    key: "transport",
    label: "Transport",
    hint: "Bus safety, punctuality, route coverage",
  },
] as const;

export type ScoredRatingKey = (typeof SCORED_RATING_DIMENSIONS)[number]["key"];
export type ReviewerRoleValue = (typeof REVIEWER_ROLES)[number]["value"];
export type ChildClassBandValue = (typeof CHILD_CLASS_BANDS)[number]["value"];
export type YearsAtSchoolValue =
  (typeof YEARS_AT_SCHOOL_OPTIONS)[number]["value"];
export type ReviewLanguageValue = (typeof REVIEW_LANGUAGES)[number]["value"];

export const MIN_RATED_DIMENSIONS = 4;
export const TOTAL_SCORED_DIMENSIONS = SCORED_RATING_DIMENSIONS.length; // 8
export const MIN_REVIEW_TEXT_LENGTH = 30;
export const MAX_REVIEW_TEXT_LENGTH = 2000;

const optionalRatingSchema = z.number().int().min(1).max(5).optional();

export const reviewRatingsObjectSchema = z.object({
  teachingQuality: optionalRatingSchema,
  teacherAttention: optionalRatingSchema,
  safety: optionalRatingSchema,
  infrastructure: optionalRatingSchema,
  administration: optionalRatingSchema,
  valueForMoney: optionalRatingSchema,
  activities: optionalRatingSchema,
  transport: optionalRatingSchema,
});

export type ReviewRatingsInput = z.infer<typeof reviewRatingsObjectSchema>;

export const SUBMISSION_KIND_OPTIONS = [
  { value: "review", label: "Full review" },
  { value: "fee_report", label: "Fee report" },
] as const;

export const TRANSPORT_MODE_OPTIONS = [
  { value: "school_bus", label: "School bus" },
  { value: "private_vehicle", label: "Private vehicle" },
  { value: "walk", label: "Walk" },
  { value: "public_transport", label: "Public transport" },
  { value: "other", label: "Other" },
] as const;

export const HOMEWORK_LOAD_OPTIONS = [
  { value: "light", label: "Light" },
  { value: "moderate", label: "Moderate" },
  { value: "heavy", label: "Heavy" },
] as const;

export const TEACHER_CHANGES_OPTIONS = [
  { value: "none", label: "None" },
  { value: "occasional", label: "Occasional" },
  { value: "frequent", label: "Frequent" },
] as const;

export const operationalExperienceSchema = z.object({
  commuteMinutes: z
    .number()
    .finite()
    .int("Commute time must be a whole number of minutes.")
    .min(0, "Commute time cannot be negative.")
    .max(240, "Commute time must be 240 minutes or fewer.")
    .optional(),
  transportMode: z
    .enum(["school_bus", "private_vehicle", "walk", "public_transport", "other"])
    .optional(),
  homeworkLoad: z.enum(["light", "moderate", "heavy"]).optional(),
  teacherChanges: z.enum(["none", "occasional", "frequent"]).optional(),
  campusSecurity: optionalRatingSchema,
  washroomCleanliness: optionalRatingSchema,
});

export type OperationalExperienceInput = z.infer<
  typeof operationalExperienceSchema
>;

export function hasAnyOperationalExperience(
  op: OperationalExperienceInput | null | undefined
): boolean {
  if (!op) return false;
  return (
    op.commuteMinutes !== undefined ||
    op.transportMode !== undefined ||
    op.homeworkLoad !== undefined ||
    op.teacherChanges !== undefined ||
    op.campusSecurity !== undefined ||
    op.washroomCleanliness !== undefined
  );
}

export function countRatedDimensions(
  ratings: Partial<Record<ScoredRatingKey, number | undefined>>
): number {
  let count = 0;
  for (const dim of SCORED_RATING_DIMENSIONS) {
    const val = ratings[dim.key];
    if (typeof val === "number" && val >= 1 && val <= 5) {
      count += 1;
    }
  }
  return count;
}

export const structuredReviewBaseSchema = z.object({
  schoolSlug: z
    .string()
    .trim()
    .min(1, "Please select a school.")
    .max(120)
    .regex(/^[a-z0-9-]+$/, "Invalid school identifier."),
  role: z.enum(["parent", "student", "alumni", "teacher"], {
    message: "Please select your role.",
  }),
  childClassBand: z.enum(
    ["pre_primary", "primary", "middle", "secondary", "sr_secondary"],
    { message: "Please select the class band." }
  ),
  yearsAtSchool: z.enum(["current", "left", "alumni"], {
    message: "Please select your status at the school.",
  }),
  submissionKind: z.enum(["review", "fee_report"]).default("review"),
  ratings: reviewRatingsObjectSchema,
  academicPressure: optionalRatingSchema,
  operational: operationalExperienceSchema.optional(),
  wouldRecommend: z.enum(["yes", "no"], {
    message: "Please indicate whether you would recommend this school.",
  }),
  worksWell: z
    .string()
    .trim()
    .max(
      MAX_REVIEW_TEXT_LENGTH,
      `Must be ${MAX_REVIEW_TEXT_LENGTH} characters or fewer.`
    )
    .default(""),
  couldBeBetter: z
    .string()
    .trim()
    .max(
      MAX_REVIEW_TEXT_LENGTH,
      `Must be ${MAX_REVIEW_TEXT_LENGTH} characters or fewer.`
    )
    .default(""),
  language: z.enum(["en", "gu", "hi"]).default("en"),
});

export const structuredReviewSchema = structuredReviewBaseSchema.superRefine(
  (data, ctx) => {
    const hasOperational = hasAnyOperationalExperience(data.operational);

    if (data.submissionKind === "fee_report") {
      if (!hasOperational) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["operational"],
          message:
            "Fill at least one day-to-day reality field when submitting a fee report.",
        });
      }
      return;
    }

    const ratedCount = countRatedDimensions(data.ratings);

    if (ratedCount < MIN_RATED_DIMENSIONS) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["ratings"],
        message: `Please rate at least ${MIN_RATED_DIMENSIONS} dimensions (${ratedCount}/${MIN_RATED_DIMENSIONS} rated so far).`,
      });
    }

    const worksWellLen = data.worksWell.length;
    const couldBeBetterLen = data.couldBeBetter.length;
    const bothEmpty = worksWellLen === 0 && couldBeBetterLen === 0;
    const hasLongEnoughText =
      worksWellLen >= MIN_REVIEW_TEXT_LENGTH ||
      couldBeBetterLen >= MIN_REVIEW_TEXT_LENGTH;
    const allEightRated = ratedCount === TOTAL_SCORED_DIMENSIONS;

    if (!hasLongEnoughText && !(bothEmpty && allEightRated)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["worksWell"],
        message: allEightRated
          ? `If you add written feedback, write at least ${MIN_REVIEW_TEXT_LENGTH} characters in either “What works well” or “What could be better” (or leave both blank).`
          : `Write at least ${MIN_REVIEW_TEXT_LENGTH} characters in “What works well” or “What could be better” — or rate all ${TOTAL_SCORED_DIMENSIONS} dimensions to submit without written text.`,
      });
    }
  }
);

export type StructuredReviewInput = z.infer<typeof structuredReviewSchema>;
