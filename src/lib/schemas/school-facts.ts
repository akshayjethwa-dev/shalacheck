import { z } from "zod";
import type {
  FactSource,
  NotApplicableFieldKey,
  PreservedAlternateValue,
  SchoolFactFieldKey,
  SchoolFacts,
  SchoolFactsFields,
  SchoolFactsRecord,
} from "@/types";

export const FACT_SOURCE_OPTIONS: readonly FactSource[] = [
  "UDISE+",
  "CBSE_DISCLOSURE",
  "SCHOOL_SUBMITTED",
] as const;

export const FACT_SOURCE_LABELS: Record<FactSource, string> = {
  "UDISE+": "UDISE+",
  CBSE_DISCLOSURE: "CBSE Disclosure",
  SCHOOL_SUBMITTED: "School Submitted",
};

export const FACT_SOURCE_PRIORITY: Record<FactSource, number> = {
  "UDISE+": 0,
  CBSE_DISCLOSURE: 1,
  SCHOOL_SUBMITTED: 2,
};

export const KNOWN_ACTIVITIES = [
  "sports",
  "music",
  "dance",
  "gym",
  "swimming",
  "indoor_games",
  "health_checkup",
] as const;

export type KnownActivity = (typeof KNOWN_ACTIVITIES)[number];

export const KNOWN_ACTIVITY_LABELS: Record<KnownActivity, string> = {
  sports: "Sports",
  music: "Music",
  dance: "Dance",
  gym: "Gym",
  swimming: "Swimming",
  indoor_games: "Indoor games",
  health_checkup: "Health checkup",
};

export const NOT_APPLICABLE_TOGGLE_FIELDS: ReadonlyArray<{
  key: NotApplicableFieldKey;
  label: string;
}> = [
  { key: "hostel", label: "Hostel" },
  { key: "transport", label: "Transport" },
  { key: "class10PassPct", label: "Class 10 pass %" },
  { key: "class12PassPct", label: "Class 12 pass %" },
  { key: "labs", label: "Labs" },
  { key: "toiletsCWSN", label: "CWSN toilets" },
  { key: "cwsnFacilities", label: "CWSN facilities" },
] as const;

const KNOWN_ACTIVITY_SET = new Set<string>(KNOWN_ACTIVITIES);

function canonicalizeActivityToken(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  const snake = trimmed.toLowerCase().replace(/[\s-]+/g, "_");
  if (KNOWN_ACTIVITY_SET.has(snake)) {
    return snake;
  }
  return trimmed;
}

/**
 * Dedupes activities case-insensitively while preserving unknown values
 * so they can be stored and rendered under "Other".
 */
export function normalizeActivities(
  raw: string[] | undefined
): string[] | undefined {
  if (!raw || raw.length === 0) return undefined;
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of raw) {
    if (typeof item !== "string") continue;
    const candidate = canonicalizeActivityToken(item);
    if (!candidate) continue;
    const dedupeKey = candidate.toLowerCase();
    if (seen.has(dedupeKey)) continue;
    seen.add(dedupeKey);
    result.push(candidate);
  }

  return result.length > 0 ? result : undefined;
}

export function partitionActivities(activities: string[] | undefined): {
  known: KnownActivity[];
  other: string[];
} {
  const normalized = normalizeActivities(activities) ?? [];
  const known: KnownActivity[] = [];
  const other: string[] = [];

  for (const value of normalized) {
    if (KNOWN_ACTIVITY_SET.has(value)) {
      known.push(value as KnownActivity);
    } else {
      other.push(value);
    }
  }
  return { known, other };
}

export const ACADEMIC_YEAR_REGEX = /^\d{4}-\d{2}$/;

const optionalNonNegInt = z
  .number()
  .finite()
  .int("Must be a whole number")
  .min(0, "Must be 0 or greater")
  .optional();

const optionalNonNegNum = z
  .number()
  .finite()
  .min(0, "Must be 0 or greater")
  .optional();

const optionalPct = z
  .number()
  .finite()
  .min(0, "Percentage must be between 0 and 100")
  .max(100, "Percentage must be between 0 and 100")
  .optional();

const optionalPtr = z
  .number()
  .finite()
  .min(1, "PTR must be between 1 and 100")
  .max(100, "PTR must be between 1 and 100")
  .optional();

export const factSourceSchema = z.enum([
  "UDISE+",
  "CBSE_DISCLOSURE",
  "SCHOOL_SUBMITTED",
]);

export const schoolFactsFieldsSchema = z.object({
  // Staffing
  enrolmentTotal: optionalNonNegInt,
  teachersTotal: optionalNonNegInt,
  ptr: optionalPtr,
  teachersTrainedPct: optionalPct,
  teachersPostGradPct: optionalPct,
  // Infrastructure
  campusAreaSqm: optionalNonNegNum,
  classrooms: optionalNonNegInt,
  labs: optionalNonNegInt,
  library: z.boolean().optional(),
  playground: z.boolean().optional(),
  computers: optionalNonNegInt,
  internet: z.boolean().optional(),
  // Safety
  toiletsBoys: optionalNonNegInt,
  toiletsGirls: optionalNonNegInt,
  toiletsCWSN: optionalNonNegInt,
  drinkingWater: z.boolean().optional(),
  electricity: z.boolean().optional(),
  boundaryWall: z.boolean().optional(),
  ramps: z.boolean().optional(),
  cctv: z.boolean().optional(),
  fireSafety: z.boolean().optional(),
  // Accessibility & inclusion
  cwsnFacilities: z.boolean().optional(),
  // Activities
  activities: z.array(z.string().trim().min(1).max(60)).optional(),
  // Outcomes
  class10PassPct: optionalPct,
  class12PassPct: optionalPct,
  // Identity
  establishedYear: z
    .number()
    .finite()
    .int("Year must be a whole number")
    .min(1800, "Year must be 1800 or later")
    .max(2100, "Year must be 2100 or earlier")
    .optional(),
  coed: z.enum(["coed", "boys", "girls"]).optional(),
});

const safeUrlSchema = z
  .string()
  .trim()
  .url("Enter a valid http(s) URL")
  .refine(
    (val) => val.startsWith("https://") || val.startsWith("http://"),
    "URL must start with https:// or http://"
  )
  .optional()
  .or(z.literal(""));

const optionalDateSchema = z
  .string()
  .trim()
  .refine(
    (val) => !val || !Number.isNaN(Date.parse(val)),
    "Enter a valid ISO date"
  )
  .optional()
  .or(z.literal(""));

const preservedAlternateSchema = z.object({
  source: factSourceSchema,
  value: z.union([
    z.number().finite(),
    z.boolean(),
    z.string(),
    z.array(z.string()),
  ]),
  sourceUrl: safeUrlSchema,
  retrievedAt: optionalDateSchema,
});

export const cbseBoardResultYearSchema = z.object({
  year: z
    .string()
    .trim()
    .min(4, "Enter a year (e.g. 2024-25 or 2025)")
    .max(12, "Year label is too long"),
  class10PassPct: optionalPct,
  class12PassPct: optionalPct,
});

export const cbseDisclosureDetailsSchema = z.object({
  inspectionVideoUrl: safeUrlSchema,
  teacherSectionRatio: z
    .number()
    .finite()
    .min(0, "Ratio must be 0 or greater")
    .max(50, "Ratio must be 50 or less")
    .optional(),
  teacherCountsByCategory: z
    .object({
      pgt: optionalNonNegInt,
      tgt: optionalNonNegInt,
      prt: optionalNonNegInt,
      ntt: optionalNonNegInt,
    })
    .optional(),
  boardResultsHistory: z.array(cbseBoardResultYearSchema).max(3).optional(),
  feeStructureNote: z.string().trim().max(1000).optional(),
});

export const schoolFactsInputSchema = z.object({
  schoolId: z.string().trim().min(1, "School ID is required").max(128),
  academicYear: z
    .string()
    .trim()
    .regex(ACADEMIC_YEAR_REGEX, 'Use format "YYYY-YY" (e.g. "2025-26")'),
  source: factSourceSchema,
  sourceUrl: safeUrlSchema,
  retrievedAt: z
    .string()
    .trim()
    .refine(
      (val) => !Number.isNaN(Date.parse(val)),
      "Enter a valid ISO date"
    ),
  lastVerifiedAt: optionalDateSchema,
  expectedUpdatedAt: z.string().nullable().optional(),
  fields: schoolFactsFieldsSchema,
  fieldSources: z.record(z.string(), factSourceSchema).optional(),
  fieldSourceUrls: z.record(z.string(), safeUrlSchema).optional(),
  preservedAlternates: z
    .record(z.string(), z.array(preservedAlternateSchema))
    .optional(),
  notApplicable: z.record(z.string(), z.boolean()).optional(),
  cbseDisclosure: cbseDisclosureDetailsSchema.optional(),
});

export type SchoolFactsInput = z.infer<typeof schoolFactsInputSchema>;

export function buildSchoolFactsDocId(
  schoolId: string,
  academicYear: string,
  source: FactSource
): string {
  return `${schoolId}_${academicYear}_${source}`;
}

export interface ComputedPtrOutcome {
  ptr: number | undefined;
  computed: boolean;
  flagged: boolean;
  reason?: string;
}

/**
 * Computes PTR from enrolment and teacher count when both are supplied.
 * If teachers <= 0 or resulting PTR falls outside [1, 100], refuses to compute,
 * leaves ptr undefined, and flags it for admin review.
 */
export function resolvePtrFromInputs(params: {
  enrolmentTotal?: number;
  teachersTotal?: number;
  suppliedPtr?: number;
}): ComputedPtrOutcome {
  const { enrolmentTotal, teachersTotal, suppliedPtr } = params;
  const hasEnrolment = typeof enrolmentTotal === "number";
  const hasTeachers = typeof teachersTotal === "number";

  if (hasEnrolment && hasTeachers) {
    if (teachersTotal <= 0) {
      return {
        ptr: undefined,
        computed: false,
        flagged: true,
        reason:
          "Cannot compute PTR because total teachers is 0. Left undefined for admin review.",
      };
    }
    if (enrolmentTotal <= 0) {
      return {
        ptr: undefined,
        computed: false,
        flagged: true,
        reason:
          "Cannot compute PTR because total enrolment is 0. Left undefined for admin review.",
      };
    }
    const raw = Math.round((enrolmentTotal / teachersTotal) * 10) / 10;
    if (raw < 1 || raw > 100) {
      return {
        ptr: undefined,
        computed: false,
        flagged: true,
        reason: `Computed PTR (${raw}) is outside the valid 1–100 range. Left undefined for admin review.`,
      };
    }
    return { ptr: raw, computed: true, flagged: false };
  }

  if (typeof suppliedPtr === "number") {
    if (suppliedPtr < 1 || suppliedPtr > 100) {
      return {
        ptr: undefined,
        computed: false,
        flagged: true,
        reason: `Supplied PTR (${suppliedPtr}) is outside the valid 1–100 range.`,
      };
    }
    return {
      ptr: Math.round(suppliedPtr * 10) / 10,
      computed: false,
      flagged: false,
    };
  }

  return { ptr: undefined, computed: false, flagged: false };
}

/**
 * Normalizes validated admin input into a clean SchoolFacts payload where:
 * - Missing values remain undefined (never coerced to 0)
 * - Activities are deduped case-insensitively
 * - PTR is resolved safely with flagging on invalid inputs
 * - fieldSources attributes each present field to its explicit source
 */
export function normalizeSchoolFactsPayload(
  input: SchoolFactsInput,
  nowIso: string = new Date().toISOString()
): {
  facts: SchoolFacts;
  warnings: string[];
} {
  const warnings: string[] = [];
  const rawFields = input.fields;
  const ptrOutcome = resolvePtrFromInputs({
    enrolmentTotal: rawFields.enrolmentTotal,
    teachersTotal: rawFields.teachersTotal,
    suppliedPtr: rawFields.ptr,
  });

  if (ptrOutcome.flagged && ptrOutcome.reason) {
    warnings.push(ptrOutcome.reason);
  }

  const normalizedActivities = normalizeActivities(rawFields.activities);

  const fields: SchoolFactsFields = {};
  const assign = <K extends SchoolFactFieldKey>(
    key: K,
    value: SchoolFactsFields[K]
  ) => {
    if (value !== undefined) {
      fields[key] = value;
    }
  };

  assign("enrolmentTotal", rawFields.enrolmentTotal);
  assign("teachersTotal", rawFields.teachersTotal);
  assign("ptr", ptrOutcome.ptr);
  assign("teachersTrainedPct", rawFields.teachersTrainedPct);
  assign("teachersPostGradPct", rawFields.teachersPostGradPct);
  assign("campusAreaSqm", rawFields.campusAreaSqm);
  assign("classrooms", rawFields.classrooms);
  assign("labs", rawFields.labs);
  assign("library", rawFields.library);
  assign("playground", rawFields.playground);
  assign("computers", rawFields.computers);
  assign("internet", rawFields.internet);
  assign("toiletsBoys", rawFields.toiletsBoys);
  assign("toiletsGirls", rawFields.toiletsGirls);
  assign("toiletsCWSN", rawFields.toiletsCWSN);
  assign("drinkingWater", rawFields.drinkingWater);
  assign("electricity", rawFields.electricity);
  assign("boundaryWall", rawFields.boundaryWall);
  assign("ramps", rawFields.ramps);
  assign("cctv", rawFields.cctv);
  assign("fireSafety", rawFields.fireSafety);
  assign("cwsnFacilities", rawFields.cwsnFacilities);
  assign("activities", normalizedActivities);
  assign("class10PassPct", rawFields.class10PassPct);
  assign("class12PassPct", rawFields.class12PassPct);
  assign("establishedYear", rawFields.establishedYear);
  assign("coed", rawFields.coed);

  const fieldSources: Partial<Record<SchoolFactFieldKey, FactSource>> = {};
  for (const key of Object.keys(fields) as SchoolFactFieldKey[]) {
    const explicit = input.fieldSources?.[key];
    fieldSources[key] = explicit ?? input.source;
  }

  const fieldSourceUrls: Partial<Record<SchoolFactFieldKey, string>> = {};
  if (input.fieldSourceUrls) {
    for (const [k, v] of Object.entries(input.fieldSourceUrls)) {
      if (typeof v === "string" && v.trim()) {
        fieldSourceUrls[k as SchoolFactFieldKey] = v.trim();
      }
    }
  }

  const preservedAlternates: Partial<
    Record<SchoolFactFieldKey, PreservedAlternateValue[]>
  > = {};
  if (input.preservedAlternates) {
    for (const [k, list] of Object.entries(input.preservedAlternates)) {
      if (!Array.isArray(list) || list.length === 0) continue;
      const cleaned = list
        .filter((item) => item && item.value !== undefined)
        .map((item) => ({
          source: item.source,
          value: Array.isArray(item.value)
            ? (normalizeActivities(item.value) ?? item.value)
            : item.value,
          ...(item.sourceUrl && item.sourceUrl.trim()
            ? { sourceUrl: item.sourceUrl.trim() }
            : {}),
          ...(item.retrievedAt && item.retrievedAt.trim()
            ? { retrievedAt: item.retrievedAt.trim() }
            : {}),
        })) as PreservedAlternateValue[];
      if (cleaned.length > 0) {
        preservedAlternates[k as SchoolFactFieldKey] = cleaned;
      }
    }
  }

  const notApplicable: Partial<Record<NotApplicableFieldKey, boolean>> = {};
  if (input.notApplicable) {
    for (const [k, v] of Object.entries(input.notApplicable)) {
      if (v === true) {
        notApplicable[k as NotApplicableFieldKey] = true;
      }
    }
  }

  const cleanedCbse = input.cbseDisclosure
    ? (() => {
        const rawCbse = input.cbseDisclosure;
        const cats = rawCbse.teacherCountsByCategory;
        const cleanedCats = cats
          ? {
              ...(cats.pgt !== undefined ? { pgt: cats.pgt } : {}),
              ...(cats.tgt !== undefined ? { tgt: cats.tgt } : {}),
              ...(cats.prt !== undefined ? { prt: cats.prt } : {}),
              ...(cats.ntt !== undefined ? { ntt: cats.ntt } : {}),
            }
          : undefined;
        const cleanedHistory = (rawCbse.boardResultsHistory ?? [])
          .filter(
            (r) =>
              r.year.trim().length > 0 &&
              (r.class10PassPct !== undefined || r.class12PassPct !== undefined)
          )
          .slice(0, 3)
          .map((r) => ({
            year: r.year.trim(),
            ...(r.class10PassPct !== undefined
              ? { class10PassPct: r.class10PassPct }
              : {}),
            ...(r.class12PassPct !== undefined
              ? { class12PassPct: r.class12PassPct }
              : {}),
          }));
        const out = {
          ...(rawCbse.inspectionVideoUrl?.trim()
            ? { inspectionVideoUrl: rawCbse.inspectionVideoUrl.trim() }
            : {}),
          ...(rawCbse.teacherSectionRatio !== undefined
            ? { teacherSectionRatio: rawCbse.teacherSectionRatio }
            : {}),
          ...(cleanedCats && Object.keys(cleanedCats).length > 0
            ? { teacherCountsByCategory: cleanedCats }
            : {}),
          ...(cleanedHistory.length > 0
            ? { boardResultsHistory: cleanedHistory }
            : {}),
          ...(rawCbse.feeStructureNote?.trim()
            ? { feeStructureNote: rawCbse.feeStructureNote.trim() }
            : {}),
        };
        return Object.keys(out).length > 0 ? out : undefined;
      })()
    : undefined;

  const facts: SchoolFacts = {
    schoolId: input.schoolId,
    academicYear: input.academicYear,
    source: input.source,
    ...(input.sourceUrl && input.sourceUrl.trim()
      ? { sourceUrl: input.sourceUrl.trim() }
      : {}),
    retrievedAt: input.retrievedAt,
    ...(input.lastVerifiedAt && input.lastVerifiedAt.trim()
      ? { lastVerifiedAt: input.lastVerifiedAt.trim() }
      : {}),
    fields,
    fieldSources,
    ...(Object.keys(fieldSourceUrls).length > 0 ? { fieldSourceUrls } : {}),
    ...(Object.keys(preservedAlternates).length > 0
      ? { preservedAlternates }
      : {}),
    ...(Object.keys(notApplicable).length > 0 ? { notApplicable } : {}),
    ...(cleanedCbse ? { cbseDisclosure: cleanedCbse } : {}),
    ...(ptrOutcome.flagged
      ? { ptrFlagged: true, ptrFlagReason: ptrOutcome.reason }
      : {}),
    updatedAt: nowIso,
  };

  return { facts, warnings };
}

export interface GroupedYearFacts {
  academicYear: string;
  primary: SchoolFactsRecord;
  alternates: SchoolFactsRecord[];
  hasSchoolSubmittedAlternate: boolean;
}

/**
 * Groups school facts by academic year (newest first) without silently merging.
 * Precedence: UDISE+ > CBSE_DISCLOSURE > SCHOOL_SUBMITTED.
 */
export function groupSchoolFactsByYear(
  records: SchoolFactsRecord[]
): GroupedYearFacts[] {
  const byYear = new Map<string, SchoolFactsRecord[]>();
  for (const rec of records) {
    const list = byYear.get(rec.academicYear) ?? [];
    list.push(rec);
    byYear.set(rec.academicYear, list);
  }

  const years = Array.from(byYear.keys()).sort((a, b) =>
    b.localeCompare(a, "en")
  );

  return years.map((academicYear) => {
    const sorted = (byYear.get(academicYear) ?? []).sort(
      (a, b) => FACT_SOURCE_PRIORITY[a.source] - FACT_SOURCE_PRIORITY[b.source]
    );
    const primary = sorted[0]!;
    const alternates = sorted.slice(1);
    const hasSchoolSubmittedAlternate =
      primary.source !== "SCHOOL_SUBMITTED" &&
      alternates.some((a) => a.source === "SCHOOL_SUBMITTED");

    return {
      academicYear,
      primary,
      alternates,
      hasSchoolSubmittedAlternate,
    };
  });
}

export function hasAnyFactField(facts: SchoolFacts | null | undefined): boolean {
  if (!facts) return false;
  return Object.values(facts.fields).some((v) =>
    Array.isArray(v) ? v.length > 0 : v !== undefined
  );
}
