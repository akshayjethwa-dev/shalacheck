"use server";

import { updateTag } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { normalizeSchoolFactsDoc } from "@/lib/data/school-facts";
import { isValidFirestoreDocId, stripUndefinedDeep } from "@/lib/schemas/school";
import {
  buildSchoolFactsDocId,
  normalizeSchoolFactsPayload,
  schoolFactsInputSchema,
  type SchoolFactsInput,
} from "@/lib/schemas/school-facts";
import { computeSchoolFactsDiff } from "@/lib/schemas/school-facts-editor";
import { recomputeAndStoreOfficialScore } from "@/lib/data/school-scores";
import type { ActionResult } from "./school-actions";
import type { FactFieldDiff, SchoolFactsRecord } from "@/types";

export interface UpsertSchoolFactsConflict {
  serverRecord: SchoolFactsRecord;
  diffs: FactFieldDiff[];
}

export interface UpsertSchoolFactsResult {
  record: SchoolFactsRecord;
  warnings: string[];
  previousVersionArchived: boolean;
}

export interface UpsertSchoolFactsActionResult
  extends ActionResult<UpsertSchoolFactsResult> {
  conflict?: UpsertSchoolFactsConflict;
}

function buildDottedFieldErrors(
  issues: ReadonlyArray<{ path: PropertyKey[]; message: string }>
): Record<string, string[]> {
  const map: Record<string, string[]> = {};
  for (const issue of issues) {
    const key =
      issue.path.length > 0 ? issue.path.map(String).join(".") : "_form";
    const list = map[key] ?? [];
    if (!list.includes(issue.message)) {
      list.push(issue.message);
    }
    map[key] = list;
  }
  return map;
}

class ConcurrentFactsConflictError extends Error {
  serverRecord: SchoolFactsRecord;
  diffs: FactFieldDiff[];

  constructor(serverRecord: SchoolFactsRecord, diffs: FactFieldDiff[]) {
    super("CONCURRENT_EDIT_CONFLICT");
    this.name = "ConcurrentFactsConflictError";
    this.serverRecord = serverRecord;
    this.diffs = diffs;
  }
}

export async function upsertSchoolFactsAction(
  rawInput: SchoolFactsInput
): Promise<UpsertSchoolFactsActionResult> {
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

  const parsed = schoolFactsInputSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsed.error.issues[0]?.message ??
        "Please fix the inline validation errors before saving.",
      fieldErrors: buildDottedFieldErrors(parsed.error.issues),
    };
  }

  if (!isValidFirestoreDocId(parsed.data.schoolId)) {
    return {
      ok: false,
      code: "INVALID_ID",
      error: "Invalid school identifier.",
    };
  }

  const docId = buildSchoolFactsDocId(
    parsed.data.schoolId,
    parsed.data.academicYear,
    parsed.data.source
  );
  const { facts, warnings } = normalizeSchoolFactsPayload(parsed.data);
  const expectedUpdatedAt = parsed.data.expectedUpdatedAt;

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(parsed.data.schoolId);
  const factsRef = firestore.collection("schoolFacts").doc(docId);

  try {
    let schoolSlug = "";
    let nextVersion = 1;
    let previousVersionArchived = false;

    await firestore.runTransaction(async (tx) => {
      const schoolSnap = await tx.get(schoolRef);
      if (!schoolSnap.exists) {
        throw new Error("SCHOOL_NOT_FOUND");
      }
      schoolSlug = String(schoolSnap.data()?.slug ?? "");

      const existingSnap = await tx.get(factsRef);
      if (existingSnap.exists) {
        const prevData = (existingSnap.data() ?? {}) as Record<string, unknown>;
        const serverRecord = normalizeSchoolFactsDoc(docId, prevData);

        // Optimistic concurrency check: compare updatedAt whenever the client
        // explicitly tracked either a previous timestamp or expected a new doc (null).
        const hasTimestampMismatch =
          expectedUpdatedAt !== undefined &&
          (expectedUpdatedAt === null ||
            serverRecord.updatedAt !== expectedUpdatedAt);

        if (hasTimestampMismatch) {
          const diffs = computeSchoolFactsDiff(serverRecord, facts);
          throw new ConcurrentFactsConflictError(serverRecord, diffs);
        }

        const prevVersion =
          typeof prevData.version === "number" &&
          Number.isFinite(prevData.version)
            ? prevData.version
            : 1;

        // Archive previous snapshot before overwriting (immutable version history)
        const versionRef = factsRef
          .collection("versions")
          .doc(`v${prevVersion}`);
        tx.set(versionRef, {
          version: prevVersion,
          savedAt: new Date().toISOString(),
          savedBy: session.uid,
          snapshot: stripUndefinedDeep(prevData),
          serverSavedAt: FieldValue.serverTimestamp(),
        });

        nextVersion = prevVersion + 1;
        previousVersionArchived = true;
      }

      const payload = stripUndefinedDeep({
        ...facts,
        version: nextVersion,
      });

      // Only writes to schoolFacts/{docId} + versions + auditLog; never touches reviews
      tx.set(factsRef, {
        ...payload,
        serverUpdatedAt: FieldValue.serverTimestamp(),
      });

      const auditRef = firestore.collection("auditLog").doc();
      tx.set(auditRef, {
        action: previousVersionArchived
          ? "school_facts_updated"
          : "school_facts_created",
        entityType: "schoolFacts",
        entityId: docId,
        schoolId: parsed.data.schoolId,
        academicYear: parsed.data.academicYear,
        source: parsed.data.source,
        version: nextVersion,
        warnings,
        actorUid: session.uid,
        actorEmail: session.email ?? null,
        createdAt: new Date().toISOString(),
        serverCreatedAt: FieldValue.serverTimestamp(),
      });
    });

    try {
      await recomputeAndStoreOfficialScore(parsed.data.schoolId, {
        trigger: "facts_save",
        actorUid: session.uid,
        actorEmail: session.email ?? null,
      });
    } catch (scoreErr) {
      console.warn(
        `[ShalaCheck] schoolFacts saved for "${parsed.data.schoolId}" but score recomputation failed:`,
        scoreErr
      );
    }

    updateTag("schools");
    if (schoolSlug) {
      updateTag(`school:${schoolSlug}`);
    }

    return {
      ok: true,
      data: {
        record: {
          ...facts,
          id: docId,
          version: nextVersion,
        },
        warnings,
        previousVersionArchived,
      },
    };
  } catch (err) {
    if (err instanceof ConcurrentFactsConflictError) {
      return {
        ok: false,
        code: "CONFLICT",
        error:
          "Another session updated this school facts record while you were editing. Review the diff below to resolve.",
        conflict: {
          serverRecord: err.serverRecord,
          diffs: err.diffs,
        },
      };
    }
    if (err instanceof Error && err.message === "SCHOOL_NOT_FOUND") {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "School record could not be found.",
      };
    }
    console.error("[ShalaCheck] Failed to upsert schoolFacts:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not save school facts right now.",
    };
  }
}
