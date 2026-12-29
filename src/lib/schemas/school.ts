import { z } from "zod";

export const BOARD_OPTIONS = ["CBSE", "GSEB", "ICSE", "Other"] as const;
export const MEDIUM_OPTIONS = ["English", "Gujarati", "Hindi"] as const;
export const STATUS_OPTIONS = ["draft", "published", "archived"] as const;
export const CLAIM_STATUS_OPTIONS = ["unclaimed", "claimed", "verified"] as const;

export const boardEnum = z.enum(BOARD_OPTIONS);
export const mediumEnum = z.enum(MEDIUM_OPTIONS);
export const statusEnum = z.enum(STATUS_OPTIONS);
export const claimStatusEnum = z.enum(CLAIM_STATUS_OPTIONS);

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

const optionalHttpUrl = z
  .string()
  .trim()
  .refine((val) => val === "" || isSafeHttpUrl(val), {
    message: "Enter a valid http:// or https:// URL",
  })
  .optional();

const optionalText = (max: number) =>
  z.string().trim().max(max).optional();

const optionalNonNegativeNumber = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (val === "") return true;
      const num = Number(val);
      return Number.isFinite(num) && num >= 0;
    },
    { message: "Must be a non-negative number" }
  )
  .optional();

const optionalNonNegativeInt = z
  .string()
  .trim()
  .refine(
    (val) => {
      if (val === "") return true;
      const num = Number(val);
      return Number.isInteger(num) && num >= 0;
    },
    { message: "Must be a non-negative whole number" }
  )
  .optional();

export const schoolSchema = z.object({
  name: z.string().trim().min(2, "School name must be at least 2 characters").max(200),
  slug: z.string().trim().regex(SLUG_REGEX, "Use lowercase kebab-case only"),
  board: boardEnum,
  medium: mediumEnum,
  location: z.object({
    city: z.string().trim().min(1, "City is required").max(100),
    area: z.string().trim().max(100).optional(),
    pincode: z.string().trim().regex(/^\d{6}$/, "Enter a 6-digit pincode").optional(),
    lat: z.number().optional(),
    lng: z.number().optional(),
  }),
  address: z.string().trim().min(5, "Address must be at least 5 characters").max(500),
  udiseCode: z.string().trim().max(32).optional(),
  cbseAffiliationNo: z.string().trim().max(32).optional(),
  status: statusEnum,
  claimStatus: claimStatusEnum,
  frcNotApplicable: z.boolean().default(false),
  frcNotApplicableReason: z.string().trim().max(500).optional(),
  infrastructure: z.object({
    campusAreaSqm: z.number().nonnegative().optional(),
    totalTeachers: z.number().int().nonnegative().optional(),
    facilities: z.array(z.string().trim().min(1)).default([]),
    toiletsBoys: z.number().int().nonnegative().optional(),
    toiletsGirls: z.number().int().nonnegative().optional(),
    toiletsCWSN: z.number().int().nonnegative().optional(),
    disclosureUrl: z
      .string()
      .url()
      .refine(isSafeHttpUrl, "Only http:// or https:// URLs are allowed")
      .optional(),
    udiseUrl: z
      .string()
      .url()
      .refine(isSafeHttpUrl, "Only http:// or https:// URLs are allowed")
      .optional(),
  }),
  labels: z.object({
    frcVerified: z.boolean().default(false),
    udiseVerified: z.boolean().default(false),
    cbseDisclosureVerified: z.boolean().default(false),
  }),
  seo: z
    .object({
      title: z.string().optional(),
      description: z.string().optional(),
      ogImage: z
        .string()
        .url()
        .refine(isSafeHttpUrl, "Only http:// or https:// URLs are allowed")
        .optional(),
    })
    .optional(),
});

export type SchoolInput = z.infer<typeof schoolSchema>;

/**
 * Shared client + server form schema for /admin/schools/new and /admin/schools/[id]/edit.
 * Uses string inputs for optional numbers so react-hook-form handles empty fields cleanly.
 */
export const schoolFormSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "School name must be at least 2 characters")
      .max(200, "School name must be 200 characters or fewer"),
    slug: z
      .string()
      .trim()
      .min(2, "Slug is required")
      .max(160, "Slug must be 160 characters or fewer")
      .regex(SLUG_REGEX, "Use lowercase letters, numbers, and hyphens only"),
    board: boardEnum,
    medium: mediumEnum,
    city: z
      .string()
      .trim()
      .min(2, "City is required")
      .max(100, "City must be 100 characters or fewer"),
    address: z
      .string()
      .trim()
      .min(5, "Address must be at least 5 characters")
      .max(500, "Address must be 500 characters or fewer"),
    udiseCode: optionalText(32),
    cbseAffiliationNo: optionalText(32),
    claimStatus: claimStatusEnum,
    frcNotApplicable: z.boolean(),
    frcNotApplicableReason: optionalText(500),
    campusAreaSqm: optionalNonNegativeNumber,
    totalTeachers: optionalNonNegativeInt,
    facilitiesText: optionalText(1000),
    toiletsBoys: optionalNonNegativeInt,
    toiletsGirls: optionalNonNegativeInt,
    toiletsCWSN: optionalNonNegativeInt,
    disclosureUrl: optionalHttpUrl,
    udiseUrl: optionalHttpUrl,
    frcVerified: z.boolean(),
    udiseVerified: z.boolean(),
    cbseDisclosureVerified: z.boolean(),
  })
  .superRefine((data, ctx) => {
    if (data.frcNotApplicable && !data.frcNotApplicableReason?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["frcNotApplicableReason"],
        message: "Provide a reason when marking FRC as not applicable",
      });
    }
  });

export type SchoolFormValues = z.infer<typeof schoolFormSchema>;

export function isValidFirestoreDocId(id: string): boolean {
  return (
    typeof id === "string" &&
    id.length >= 1 &&
    id.length <= 128 &&
    !id.includes("/") &&
    id !== "." &&
    id !== ".." &&
    /^[a-zA-Z0-9_-]+$/.test(id)
  );
}

export function normalizeSchoolFormToPayload(values: SchoolFormValues) {
  const parseNum = (val?: string) => {
    const trimmed = val?.trim();
    if (!trimmed) return undefined;
    const n = Number(trimmed);
    return Number.isFinite(n) ? n : undefined;
  };

  const facilities = (values.facilitiesText ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  return {
    name: values.name.trim(),
    slug: values.slug.trim().toLowerCase(),
    board: values.board,
    medium: values.medium,
    location: {
      city: values.city.trim(),
    },
    address: values.address.trim(),
    udiseCode: values.udiseCode?.trim() || undefined,
    cbseAffiliationNo: values.cbseAffiliationNo?.trim() || undefined,
    claimStatus: values.claimStatus,
    frcNotApplicable: values.frcNotApplicable,
    frcNotApplicableReason: values.frcNotApplicable
      ? values.frcNotApplicableReason?.trim() || undefined
      : undefined,
    infrastructure: {
      campusAreaSqm: parseNum(values.campusAreaSqm),
      totalTeachers: parseNum(values.totalTeachers),
      facilities,
      toiletsBoys: parseNum(values.toiletsBoys),
      toiletsGirls: parseNum(values.toiletsGirls),
      toiletsCWSN: parseNum(values.toiletsCWSN),
      disclosureUrl: values.disclosureUrl?.trim() || undefined,
      udiseUrl: values.udiseUrl?.trim() || undefined,
    },
    labels: {
      frcVerified: values.frcVerified,
      udiseVerified: values.udiseVerified,
      cbseDisclosureVerified: values.cbseDisclosureVerified,
    },
  };
}

/**
 * Strips undefined keys recursively because Firestore rejects undefined values
 * unless ignoreUndefinedProperties is configured.
 */
export function stripUndefinedDeep<T>(value: T): T {
  if (Array.isArray(value)) {
    return value.map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (value !== null && typeof value === "object") {
    const result: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value)) {
      if (val !== undefined) {
        result[key] = stripUndefinedDeep(val);
      }
    }
    return result as T;
  }
  return value;
}