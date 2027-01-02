import { z } from "zod";
import {
  ACADEMIC_YEAR_REGEX,
  schoolFactsFieldsSchema,
} from "@/lib/schemas/school-facts";
import type { FactSource, School, SchoolFactsRecord } from "@/types";

export const MAX_SCHOOL_FACT_EVIDENCE_BYTES = 450 * 1024; // 450 KB

export const ALLOWED_SCHOOL_FACT_EVIDENCE_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type SchoolSubmittedApprovalStatus = "pending" | "approved" | "rejected";

export function isSchoolClaimed(
  claimStatus: School["claimStatus"] | string | undefined
): boolean {
  return claimStatus === "claimed" || claimStatus === "verified";
}

/**
 * Generates an isolated Firestore document ID for SCHOOL_SUBMITTED facts.
 * Guaranteed never to collide with UDISE+ or CBSE_DISCLOSURE documents.
 */
export function buildSchoolSubmittedDocId(
  schoolId: string,
  academicYear: string
): string {
  return `${schoolId}_${academicYear}_SCHOOL_SUBMITTED`;
}

/**
 * Determines whether a fact record may be shown on public school pages.
 * - UDISE+ and CBSE_DISCLOSURE records are always visible.
 * - SCHOOL_SUBMITTED records with approvalStatus "pending" or "rejected" are hidden.
 * - Legacy SCHOOL_SUBMITTED docs without approvalStatus remain visible.
 */
export function isFactPubliclyVisible(
  record: Pick<SchoolFactsRecord, "source" | "approvalStatus">
): boolean {
  if (record.source !== "SCHOOL_SUBMITTED") return true;
  if (record.approvalStatus === "pending" || record.approvalStatus === "rejected") {
    return false;
  }
  return true;
}

export function normalizeApprovalStatus(
  raw: unknown
): SchoolSubmittedApprovalStatus | undefined {
  if (raw === "pending" || raw === "approved" || raw === "rejected") {
    return raw;
  }
  return undefined;
}

const optionalUrlSchema = z
  .string()
  .trim()
  .max(500)
  .refine(
    (val) =>
      val.length === 0 ||
      val.startsWith("https://") ||
      val.startsWith("http://"),
    "Source URL must start with https:// or http://"
  )
  .optional();

export const schoolSubmittedFactsSchema = z.object({
  academicYear: z
    .string()
    .trim()
    .regex(ACADEMIC_YEAR_REGEX, "Academic year must follow YYYY-YY (e.g. 2025-26)."),
  sourceUrl: optionalUrlSchema,
  submittedNote: z
    .string()
    .trim()
    .max(500, "Submission note must be 500 characters or fewer.")
    .optional(),
  fields: schoolFactsFieldsSchema,
});

export function isOfficialSourceProtected(source: FactSource): boolean {
  return source === "UDISE+" || source === "CBSE_DISCLOSURE";
}
