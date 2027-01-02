"use server";

import { updateTag } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { normalizeSchoolFactsDoc } from "@/lib/data/school-facts";
import { recomputeAndStoreOfficialScore } from "@/lib/data/school-scores";
import { stripUndefinedDeep } from "@/lib/schemas/school";
import {
  buildSchoolFactsDocId,
  normalizeSchoolFactsPayload,
} from "@/lib/schemas/school-facts";
import {
  MAX_UDISE_CSV_BYTES,
  UDISE_IMPORT_SOURCE,
  UDISE_SPECIAL_TARGETS,
  analyzeUdiseImport,
  isAllowedFactFieldTarget,
  matchPreparedRowsToSchools,
  parseUdiseCsvText,
  type UdiseColumnTarget,
  type UdiseDuplicateWarning,
  type UdiseSchoolDirectoryEntry,
  type UdiseSkippedRow,
} from "@/lib/facts/udise-csv-import";
import type { ActionResult } from "./school-actions";
import type { SchoolFactFieldKey, SchoolFactsFields } from "@/types";

const importRequestSchema = z.object({
  csvText: z
    .string()
    .min(1, "CSV content is required.")
    .max(MAX_UDISE_CSV_BYTES, "CSV content exceeds the 5 MB limit."),
  fileName: z.string().trim().min(1).max(200).default("udise-import.csv"),
  columnMappings: z.array(z.string().trim().max(64)).min(1).max(200),
  fallbackAcademicYear: z.string().trim().max(20).nullable().optional(),
  sourceUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (val) => !val || val.startsWith("https://") || val.startsWith("http://"),
      "Source URL must start with https:// or http://"
    )
    .optional(),
});

export type UdiseImportRequest = z.infer<typeof importRequestSchema>;

export interface UdiseImportedRowSummary {
  rowNumber: number;
  udiseCode: string;
  schoolId: string;
  schoolName: string;
  schoolSlug: string;
  academicYear: string;
  operation: "created" | "updated";
  version: number;
  fieldsUpdated: string[];
  warnings: string[];
}

export interface UdiseBulkImportResult {
  fileName: string;
  source: "UDISE+";
  totalRows: number;
  importedCount: number;
  createdCount: number;
  updatedCount: number;
  ignoredColumnsCount: number;
  schoolsWithoutUdiseCount: number;
  imported: UdiseImportedRowSummary[];
  unmatchedRows: UdiseSkippedRow[];
  invalidRows: UdiseSkippedRow[];
  duplicateWarnings: UdiseDuplicateWarning[];
  failedRows: UdiseSkippedRow[];
}

function sanitizeColumnTargets(raw: string[]): UdiseColumnTarget[] {
  return raw.map((token) => {
    if (
      token === UDISE_SPECIAL_TARGETS.UDISE_CODE ||
      token === UDISE_SPECIAL_TARGETS.ACADEMIC_YEAR ||
      token === UDISE_SPECIAL_TARGETS.IGNORE
    ) {
      return token;
    }
    if (isAllowedFactFieldTarget(token)) {
      return token;
    }
    return UDISE_SPECIAL_TARGETS.IGNORE;
  });
}

function sanitizeFileNameForLog(name: string): string {
  // Strip any path separators or control chars before recording in audit log
  return name.replace(/[\\/\r\n\t]/g, "_").slice(0, 120) || "udise-import.csv";
}

export async function importUdiseFactsAction(
  rawRequest: UdiseImportRequest
): Promise<ActionResult<UdiseBulkImportResult>> {
  let session;
  try {
    session = await verifyAdminSession();
  } catch {
    return {
      ok: false,
      code: "UNAUTHENTICATED",
      error: "Administrator session required.",
    };
  }

  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firestore is not connected on this server yet.",
    };
  }

  const reqParsed = importRequestSchema.safeParse(rawRequest);
  if (!reqParsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        reqParsed.error.issues[0]?.message ?? "Invalid CSV import request.",
    };
  }

  const safeFileName = sanitizeFileNameForLog(reqParsed.data.fileName);
  const parsedCsv = parseUdiseCsvText(reqParsed.data.csvText, safeFileName);
  if (!parsedCsv.ok) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsedCsv.error,
    };
  }

  const columnMappings = sanitizeColumnTargets(reqParsed.data.columnMappings);
  if (columnMappings.length !== parsedCsv.headers.length) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        "Column mapping count does not match the CSV header count. Re-upload the CSV and try again.",
    };
  }

  const analysis = analyzeUdiseImport({
    parsed: parsedCsv,
    columnMappings,
    fallbackAcademicYear:
      reqParsed.data.fallbackAcademicYear ||
      parsedCsv.filenameAcademicYear ||
      null,
  });

  if (analysis.missingUdiseColumn) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Map a column to UDISE code before running the import.",
    };
  }

  if (analysis.mappedFactFields.length === 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Map at least one fact column before running the import.",
    };
  }

  if (analysis.missingAcademicYearSource) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        "Provide an academic year column, include YYYY-YY in the filename, or enter a default academic year.",
    };
  }

  const firestore = db;

  // Load school directory strictly server-side to match by UDISE code
  let schoolEntries: UdiseSchoolDirectoryEntry[];
  try {
    const schoolsSnap = await firestore.collection("schools").get();
    schoolEntries = schoolsSnap.docs.map((doc) => {
      const data = (doc.data() ?? {}) as Record<string, unknown>;
      return {
        id: doc.id,
        name: typeof data.name === "string" ? data.name : doc.id,
        slug: typeof data.slug === "string" ? data.slug : "",
        udiseCode:
          typeof data.udiseCode === "string" ? data.udiseCode : undefined,
      };
    });
  } catch (err) {
    console.error("[ShalaCheck] Failed to load schools for UDISE import:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not read schools list to match UDISE codes.",
    };
  }

  const matchSummary = matchPreparedRowsToSchools(
    analysis.readyRows,
    schoolEntries
  );

  const imported: UdiseImportedRowSummary[] = [];
  const failedRows: UdiseSkippedRow[] = [];
  const touchedSchoolIds = new Set<string>();
  const touchedSlugs = new Set<string>();
  const nowIso = new Date().toISOString();
  const sourceUrl = reqParsed.data.sourceUrl?.trim() || "";

  for (const { row, school } of matchSummary.matched) {
    const docId = buildSchoolFactsDocId(
      school.id,
      row.academicYear,
      UDISE_IMPORT_SOURCE
    );
    const factsRef = firestore.collection("schoolFacts").doc(docId);

    try {
      let operation: "created" | "updated" = "created";
      let nextVersion = 1;
      let warnings: string[] = [];
      const incomingFieldKeys = Object.keys(row.fields) as SchoolFactFieldKey[];

      await firestore.runTransaction(async (tx) => {
        const existingSnap = await tx.get(factsRef);
        let mergedFields: SchoolFactsFields = { ...row.fields };
        let existingSourceUrl = "";
        let existingFieldSources: Partial<Record<SchoolFactFieldKey, "UDISE+" | "CBSE_DISCLOSURE" | "SCHOOL_SUBMITTED">> = {};
        let existingFieldSourceUrls: Partial<Record<SchoolFactFieldKey, string>> = {};
        let existingPreservedAlternates: Record<string, unknown> | undefined;
        let existingNotApplicable: Record<string, boolean> | undefined;
        let existingLastVerifiedAt: string | undefined;

        if (existingSnap.exists) {
          const prevData = (existingSnap.data() ?? {}) as Record<string, unknown>;
          const prevRecord = normalizeSchoolFactsDoc(docId, prevData);

          const prevVersion =
            typeof prevData.version === "number" &&
            Number.isFinite(prevData.version)
              ? prevData.version
              : 1;

          // Archive previous snapshot before overwriting
          tx.set(factsRef.collection("versions").doc(`v${prevVersion}`), {
            version: prevVersion,
            savedAt: nowIso,
            savedBy: session.uid,
            snapshot: stripUndefinedDeep(prevData),
            serverSavedAt: FieldValue.serverTimestamp(),
          });

          mergedFields = {
            ...prevRecord.fields,
            ...row.fields,
          };
          // If the CSV supplies enrolment + teachers without explicit PTR, let normalize recompute PTR
          if (
            (row.fields.enrolmentTotal !== undefined ||
              row.fields.teachersTotal !== undefined) &&
            row.fields.ptr === undefined
          ) {
            delete mergedFields.ptr;
          }

          existingSourceUrl = prevRecord.sourceUrl ?? "";
          existingFieldSources = { ...prevRecord.fieldSources };
          for (const k of incomingFieldKeys) {
            existingFieldSources[k] = UDISE_IMPORT_SOURCE;
          }
          if (prevRecord.fieldSourceUrls) {
            existingFieldSourceUrls = { ...prevRecord.fieldSourceUrls };
          }
          if (prevRecord.preservedAlternates) {
            existingPreservedAlternates = prevRecord.preservedAlternates;
          }
          if (prevRecord.notApplicable) {
            existingNotApplicable = prevRecord.notApplicable;
          }
          existingLastVerifiedAt = prevRecord.lastVerifiedAt;

          nextVersion = prevVersion + 1;
          operation = "updated";
        }

        const normalized = normalizeSchoolFactsPayload(
          {
            schoolId: school.id,
            academicYear: row.academicYear,
            source: UDISE_IMPORT_SOURCE,
            sourceUrl: sourceUrl || existingSourceUrl,
            retrievedAt: nowIso,
            lastVerifiedAt: existingLastVerifiedAt,
            fields: mergedFields,
            fieldSources: existingFieldSources,
            fieldSourceUrls: existingFieldSourceUrls,
            preservedAlternates: existingPreservedAlternates as
              | Parameters<typeof normalizeSchoolFactsPayload>[0]["preservedAlternates"]
              | undefined,
            notApplicable: existingNotApplicable,
          },
          nowIso
        );
        warnings = normalized.warnings;

        const payload = stripUndefinedDeep({
          ...normalized.facts,
          version: nextVersion,
        });

        tx.set(factsRef, {
          ...payload,
          serverUpdatedAt: FieldValue.serverTimestamp(),
        });

        tx.set(firestore.collection("auditLog").doc(), {
          action:
            operation === "updated"
              ? "school_facts_updated"
              : "school_facts_created",
          importMethod: "udise_csv_bulk_import",
          fileName: safeFileName,
          entityType: "schoolFacts",
          entityId: docId,
          schoolId: school.id,
          udiseCode: row.udiseCode,
          academicYear: row.academicYear,
          source: UDISE_IMPORT_SOURCE,
          version: nextVersion,
          fieldsUpdated: incomingFieldKeys,
          warnings,
          actorUid: session.uid,
          actorEmail: session.email ?? null,
          createdAt: nowIso,
          serverCreatedAt: FieldValue.serverTimestamp(),
        });
      });

      touchedSchoolIds.add(school.id);
      if (school.slug) touchedSlugs.add(school.slug);

      imported.push({
        rowNumber: row.rowNumber,
        udiseCode: row.udiseCode,
        schoolId: school.id,
        schoolName: school.name,
        schoolSlug: school.slug,
        academicYear: row.academicYear,
        operation,
        version: nextVersion,
        fieldsUpdated: incomingFieldKeys,
        warnings,
      });
    } catch (err) {
      console.error(
        `[ShalaCheck] Failed to upsert UDISE+ facts for row ${row.rowNumber} (${row.udiseCode}):`,
        err
      );
      failedRows.push({
        rowNumber: row.rowNumber,
        udiseCode: row.udiseCode,
        academicYear: row.academicYear,
        reason: "Database error while saving facts for this school.",
      });
    }
  }

  // Recompute official scores for every updated school
  for (const schoolId of touchedSchoolIds) {
    try {
      await recomputeAndStoreOfficialScore(schoolId, {
        trigger: "facts_save",
        actorUid: session.uid,
        actorEmail: session.email ?? null,
      });
    } catch (scoreErr) {
      console.warn(
        `[ShalaCheck] UDISE+ facts imported for "${schoolId}" but score recomputation failed:`,
        scoreErr
      );
    }
  }

  const createdCount = imported.filter((r) => r.operation === "created").length;
  const updatedCount = imported.filter((r) => r.operation === "updated").length;

  // Always write a batch-level audit log entry
  try {
    await firestore.collection("auditLog").add({
      action: "udise_csv_bulk_import",
      entityType: "schoolFactsBatch",
      fileName: safeFileName,
      source: UDISE_IMPORT_SOURCE,
      totalRows: analysis.totalRows,
      importedCount: imported.length,
      createdCount,
      updatedCount,
      invalidCount: analysis.skippedRows.length,
      unmatchedCount: matchSummary.unmatched.length,
      failedCount: failedRows.length,
      duplicateWarningCount: analysis.duplicateWarnings.length,
      ignoredColumnsCount: analysis.ignoredColumns.length,
      mappedFactFields: analysis.mappedFactFields,
      actorUid: session.uid,
      actorEmail: session.email ?? null,
      createdAt: nowIso,
      serverCreatedAt: FieldValue.serverTimestamp(),
    });
  } catch (auditErr) {
    console.warn("[ShalaCheck] Failed to write batch auditLog:", auditErr);
  }

  if (imported.length > 0) {
    updateTag("schools");
    for (const slug of touchedSlugs) {
      updateTag(`school:${slug}`);
    }
  }

  return {
    ok: true,
    data: {
      fileName: safeFileName,
      source: UDISE_IMPORT_SOURCE,
      totalRows: analysis.totalRows,
      importedCount: imported.length,
      createdCount,
      updatedCount,
      ignoredColumnsCount: analysis.ignoredColumns.length,
      schoolsWithoutUdiseCount: matchSummary.schoolsWithoutUdiseCount,
      imported,
      unmatchedRows: matchSummary.unmatched,
      invalidRows: analysis.skippedRows,
      duplicateWarnings: analysis.duplicateWarnings,
      failedRows,
    },
  };
}
