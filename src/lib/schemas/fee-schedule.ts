import { z } from "zod";
import type { FeeSchedule } from "@/types";

export const MAX_SCHEDULE_YEARS = 20;
export const MAX_SCHEDULE_STANDARDS = 30;
export const MIN_ACADEMIC_YEAR = 2010;
export const MAX_ACADEMIC_YEAR = 2035;

export const FEE_BOARD_OPTIONS = ["CBSE", "GSEB", "ICSE", "Other"] as const;
export const FEE_MEDIUM_OPTIONS = ["English", "Gujarati", "Hindi", "Other"] as const;
export const STREAM_PRESET_OPTIONS = [
  "None",
  "General",
  "Science",
  "Commerce",
  "Arts",
  "Custom",
] as const;

export const FEE_SOURCE_TYPE_OPTIONS = [
  "FRC",
  "SchoolSubmitted",
  "ParentReportedVerified",
  "ParentReportedUnverified",
] as const;

export const FEE_SOURCE_TYPE_LABELS: Record<
  (typeof FEE_SOURCE_TYPE_OPTIONS)[number],
  string
> = {
  FRC: "FRC Official Order",
  SchoolSubmitted: "School Submitted",
  ParentReportedVerified: "Parent Reported (Verified)",
  ParentReportedUnverified: "Parent Reported (Unverified)",
};

export const feeBoardEnum = z.enum(FEE_BOARD_OPTIONS);
export const feeMediumEnum = z.enum(FEE_MEDIUM_OPTIONS);
export const streamChoiceEnum = z.enum(STREAM_PRESET_OPTIONS);
export const feeSourceTypeEnum = z.enum(FEE_SOURCE_TYPE_OPTIONS);

function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function formatCanonicalYear(startYear: number): string {
  const nextYearShort = String((startYear + 1) % 100).padStart(2, "0");
  return `${startYear}-${nextYearShort}`;
}

export function buildContiguousYears(
  startYear: number,
  endYear: number
): string[] {
  if (
    !Number.isInteger(startYear) ||
    !Number.isInteger(endYear) ||
    startYear >= endYear
  ) {
    return [];
  }
  const span = endYear - startYear + 1;
  if (span > MAX_SCHEDULE_YEARS) {
    return [];
  }
  const years: string[] = [];
  for (let year = startYear; year <= endYear; year++) {
    years.push(formatCanonicalYear(year));
  }
  return years;
}

export function normalizeStreamValue(
  streamChoice: (typeof STREAM_PRESET_OPTIONS)[number],
  customStream?: string
): string | null {
  if (streamChoice === "None") return null;
  if (streamChoice === "Custom") {
    const cleaned = (customStream ?? "").trim().replace(/\s+/g, " ");
    return cleaned || null;
  }
  return streamChoice;
}

export function buildScheduleIdentityKey(
  board: string,
  medium: string,
  stream: string | null | undefined
): string {
  const b = board.trim().toLowerCase();
  const m = medium.trim().toLowerCase();
  const s = stream && stream.trim() ? stream.trim().toLowerCase().replace(/\s+/g, "-") : "none";
  return `${b}|${m}|${s}`;
}

export function formatScheduleLabel(
  board: string,
  medium: string,
  stream: string | null | undefined
): string {
  const cleanStream = stream?.trim();
  return cleanStream ? `${board} ${medium} ${cleanStream}` : `${board} ${medium}`;
}

export function getDuplicateScheduleMessage(
  board: string,
  medium: string,
  stream: string | null | undefined
): string {
  const label = formatScheduleLabel(board, medium, stream);
  return `You already have a ${label} schedule. Edit that one, or pick a different board/medium.`;
}

export const createScheduleStep1Schema = z
  .object({
    board: feeBoardEnum,
    medium: feeMediumEnum,
    streamChoice: streamChoiceEnum,
    customStream: z.string().trim().max(60, "Keep custom stream under 60 characters").optional(),
    letCsvDefineYears: z.boolean(),
    startYear: z.number().int().min(MIN_ACADEMIC_YEAR).max(MAX_ACADEMIC_YEAR),
    endYear: z.number().int().min(MIN_ACADEMIC_YEAR).max(MAX_ACADEMIC_YEAR),
    sourceType: feeSourceTypeEnum,
    sourceUrl: z
      .string()
      .trim()
      .refine((val) => val === "" || isSafeHttpUrl(val), {
        message: "Enter a valid http:// or https:// URL",
      })
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.streamChoice === "Custom") {
      const cleaned = (data.customStream ?? "").trim();
      if (!cleaned) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["customStream"],
          message: "Enter a custom stream name, or select None",
        });
      }
    }

    if (!data.letCsvDefineYears) {
      if (data.startYear >= data.endYear) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["endYear"],
          message: "End year must be after start year",
        });
      } else {
        const span = data.endYear - data.startYear + 1;
        if (span > MAX_SCHEDULE_YEARS) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["endYear"],
            message: `Maximum ${MAX_SCHEDULE_YEARS} academic years per schedule (selected ${span})`,
          });
        }
      }
    }
  });

export type CreateScheduleStep1Values = z.infer<typeof createScheduleStep1Schema>;

export const standardFeeSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Canonical kebab-case slug required"),
  name: z.string().trim().min(1).max(80),
  baseStandard: z.string().trim().min(1).max(60),
  stream: z.string().trim().max(60).nullable(),
  order: z.number().int().nonnegative(),
  fees: z.array(z.number().nonnegative().nullable()),
});

export const canonicalYearSchema = z
  .string()
  .trim()
  .regex(/^\d{4}-\d{2}$/, "Canonical academic year format YYYY-YY required");

export const feeImportPayloadSchema = z
  .object({
    years: z
      .array(canonicalYearSchema)
      .min(1, "At least one academic year column is required")
      .max(MAX_SCHEDULE_YEARS, `Maximum ${MAX_SCHEDULE_YEARS} academic years allowed`),
    standards: z
      .array(standardFeeSchema)
      .min(1, "At least one standard row is required")
      .max(MAX_SCHEDULE_STANDARDS, `Maximum ${MAX_SCHEDULE_STANDARDS} standards allowed`),
    boardOverride: feeBoardEnum.optional(),
    mediumOverride: feeMediumEnum.optional(),
    importMode: z.enum(["replace", "merge"]).default("replace"),
    confirmScheduleName: z.string().trim().max(120).optional(),
  })
  .superRefine((data, ctx) => {
    const seenYears = new Set<string>();
    for (const year of data.years) {
      if (seenYears.has(year)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["years"],
          message: `Duplicate year column "${year}" detected.`,
        });
      }
      seenYears.add(year);
    }

    const seenStandardIds = new Set<string>();
    data.standards.forEach((std, idx) => {
      if (std.fees.length !== data.years.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["standards", idx, "fees"],
          message: `${std.name} has ${std.fees.length} fee cells, expected ${data.years.length}.`,
        });
      }
      if (seenStandardIds.has(std.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["standards", idx, "id"],
          message: `Duplicate standard "${std.name}".`,
        });
      }
      seenStandardIds.add(std.id);
    });
  });

export const createScheduleFromImportSchema = z.object({
  board: feeBoardEnum,
  medium: feeMediumEnum,
  stream: z.string().trim().max(60).nullable(),
  sourceType: feeSourceTypeEnum.default("FRC"),
  years: z
    .array(canonicalYearSchema)
    .min(1, "At least one academic year column is required")
    .max(MAX_SCHEDULE_YEARS, `Maximum ${MAX_SCHEDULE_YEARS} academic years allowed`),
  standards: z
    .array(standardFeeSchema)
    .min(1, "At least one standard row is required")
    .max(MAX_SCHEDULE_STANDARDS, `Maximum ${MAX_SCHEDULE_STANDARDS} standards allowed`),
});

export const hasAtMostTwoDecimals = (value: number): boolean => {
  const scaled = value * 100;
  return Math.abs(scaled - Math.round(scaled)) < 1e-6;
};

/**
 * Validates a single matrix cell text input:
 * - blank -> null
 * - negative -> rejected
 * - non-numeric -> rejected
 * - more than 2 decimals -> rejected (78132.6 ok, 78132.666 rejected)
 */
export function validateFeeCellInput(
  raw: string
): { ok: true; value: number | null } | { ok: false; error: string } {
  const cleaned = raw.replace(/,/g, "").replace(/\u00a0/g, " ").trim();
  if (cleaned === "") {
    return { ok: true, value: null };
  }
  if (cleaned.startsWith("-")) {
    return { ok: false, error: "Negative values are not allowed." };
  }
  if (!/^\d+(?:\.\d+)?$/.test(cleaned)) {
    return { ok: false, error: "Enter a valid number or leave blank." };
  }
  const parts = cleaned.split(".");
  if (parts.length === 2 && parts[1]!.length > 2) {
    return {
      ok: false,
      error: "Maximum 2 decimal places allowed (e.g. 78132.6 or 78132.65).",
    };
  }
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num < 0 || num > 100_000_000) {
    return { ok: false, error: "Fee amount is out of valid range." };
  }
  return { ok: true, value: num };
}

export const matrixStandardFeeSchema = z.object({
  id: z
    .string()
    .trim()
    .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Canonical kebab-case slug required"),
  name: z.string().trim().min(1, "Display name is required").max(80),
  baseStandard: z.string().trim().min(1, "Base standard is required").max(60),
  stream: z.string().trim().max(60).nullable(),
  order: z.number().int().nonnegative(),
  fees: z.array(
    z
      .number()
      .nonnegative("Negative fees are not allowed")
      .max(100_000_000, "Fee amount is out of range")
      .refine(hasAtMostTwoDecimals, "Maximum 2 decimal places allowed")
      .nullable()
  ),
});

export const saveFeeScheduleMatrixSchema = z
  .object({
    years: z
      .array(canonicalYearSchema)
      .max(MAX_SCHEDULE_YEARS, `Maximum ${MAX_SCHEDULE_YEARS} academic years allowed`),
    standards: z
      .array(matrixStandardFeeSchema)
      .max(MAX_SCHEDULE_STANDARDS, `Maximum ${MAX_SCHEDULE_STANDARDS} standards allowed`),
    notes: z.array(z.string().trim().max(500)).max(20).optional(),
    expectedUpdatedAt: z.string().min(1),
    forceOverwrite: z.boolean().optional(),
  })
  .superRefine((data, ctx) => {
    const seenYears = new Set<string>();
    for (const year of data.years) {
      if (seenYears.has(year)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["years"],
          message: `Duplicate year column "${year}".`,
        });
      }
      seenYears.add(year);
    }

    const seenIds = new Set<string>();
    data.standards.forEach((std, idx) => {
      if (std.fees.length !== data.years.length) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["standards", idx, "fees"],
          message: `${std.name} has ${std.fees.length} cells, expected ${data.years.length}.`,
        });
      }
      if (seenIds.has(std.id)) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["standards", idx, "id"],
          message: `Duplicate standard slug "${std.id}".`,
        });
      }
      seenIds.add(std.id);
    });
  });

export const respondToFootnoteSuggestionSchema = z.object({
  action: z.enum(["accept", "dismiss"]),
  suggestionId: z
    .string()
    .trim()
    .min(1, "Suggestion ID is required")
    .max(200, "Suggestion ID is too long"),
});

export const appendScheduleFootnoteSchema = z.object({
  footnote: z
    .string()
    .trim()
    .min(1, "Footnote text is required")
    .max(500, "Footnote must be 500 characters or fewer"),
});

export const updateScheduleIdentitySchema = z
  .object({
    board: feeBoardEnum,
    medium: feeMediumEnum,
    streamChoice: streamChoiceEnum,
    customStream: z
      .string()
      .trim()
      .max(60, "Keep custom stream under 60 characters")
      .optional(),
  })
  .superRefine((data, ctx) => {
    if (data.streamChoice === "Custom" && !(data.customStream ?? "").trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["customStream"],
        message: "Enter a custom stream name, or select None",
      });
    }
  });

export function validateScheduleBounds(
  years: string[],
  standardsCount: number
): string | null {
  if (years.length > MAX_SCHEDULE_YEARS) {
    return `A schedule can have at most ${MAX_SCHEDULE_YEARS} years.`;
  }
  if (standardsCount > MAX_SCHEDULE_STANDARDS) {
    return `A schedule can have at most ${MAX_SCHEDULE_STANDARDS} standards.`;
  }
  return null;
}

export function isMatchingScheduleIdentity(
  existing: Pick<FeeSchedule, "board" | "medium" | "stream">,
  candidate: { board: string; medium: string; stream: string | null }
): boolean {
  return (
    buildScheduleIdentityKey(existing.board, existing.medium, existing.stream) ===
    buildScheduleIdentityKey(candidate.board, candidate.medium, candidate.stream)
  );
}
