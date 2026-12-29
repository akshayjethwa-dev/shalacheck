// src/app/admin/actions/school-actions.ts
"use server";

import { updateTag } from "next/cache";
import { FieldValue, type Transaction } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import {
  isValidFirestoreDocId,
  normalizeSchoolFormToPayload,
  schoolFormSchema,
  stripUndefinedDeep,
} from "@/lib/schemas/school";
import {
  buildContiguousYears,
  buildScheduleIdentityKey,
  createScheduleFromImportSchema,
  createScheduleStep1Schema,
  feeImportPayloadSchema,
  formatScheduleLabel,
  getDuplicateScheduleMessage,
  appendScheduleFootnoteSchema,
  normalizeStreamValue,
  respondToFootnoteSuggestionSchema,
  saveFeeScheduleMatrixSchema,
  updateScheduleIdentitySchema,
} from "@/lib/schemas/fee-schedule";
import {
  detectFootnoteSuggestions,
  pruneDismissedSuggestions,
} from "@/lib/fees/footnote-suggestions";
import {
  extractParentReportRefs,
  extractScheduleParentReportIds,
} from "@/lib/data/schools";
import type { FeeSchedule } from "@/types";
import { evaluateSchoolCompleteness } from "@/lib/schools/completeness";
import { generateSchoolSlug, isValidSlug } from "@/lib/schools/slug";

class DuplicateSlugError extends Error {
  constructor(slug: string) {
    super(`Slug "${slug}" is already used by another school.`);
    this.name = "DuplicateSlugError";
  }
}

export interface ActionResult<T = unknown> {
  ok: boolean;
  code?: string;
  error?: string;
  fieldErrors?: Record<string, string[] | undefined>;
  missingGateItems?: string[];
  data?: T;
}

const MAX_SLUG_ATTEMPTS = 50;

async function isSlugTakenByOther(
  tx: Transaction,
  slug: string,
  excludeSchoolId?: string
): Promise<boolean> {
  const firestore = db!;
  const slugRef = firestore.collection("schoolSlugs").doc(slug);
  const slugSnap = await tx.get(slugRef);

  if (slugSnap.exists) {
    const ownerId = slugSnap.data()?.schoolId as string | undefined;
    if (!excludeSchoolId || ownerId !== excludeSchoolId) {
      return true;
    }
  }

  // Fallback check against schools collection in case legacy records lack a schoolSlugs entry
  const existingQuery = firestore
    .collection("schools")
    .where("slug", "==", slug)
    .limit(2);
  const existingSnap = await tx.get(existingQuery);
  return existingSnap.docs.some((doc) => doc.id !== excludeSchoolId);
}

async function resolveAvailableSlugInTx(
  tx: Transaction,
  baseSlug: string,
  autoResolveCollision: boolean,
  excludeSchoolId?: string
): Promise<string> {
  if (!(await isSlugTakenByOther(tx, baseSlug, excludeSchoolId))) {
    return baseSlug;
  }

  if (!autoResolveCollision) {
    throw new DuplicateSlugError(baseSlug);
  }

  for (let suffix = 2; suffix <= MAX_SLUG_ATTEMPTS; suffix++) {
    const suffixText = `-${suffix}`;
    const trimmedBase = baseSlug.slice(0, 160 - suffixText.length).replace(/-+$/, "");
    const candidate = `${trimmedBase}${suffixText}`;
    if (!(await isSlugTakenByOther(tx, candidate, excludeSchoolId))) {
      return candidate;
    }
  }

  throw new DuplicateSlugError(baseSlug);
}

function mapSchoolValidationErrors(rawErrors: Record<string, string[] | undefined>) {
  return rawErrors;
}

export async function suggestUniqueSlug(
  name: string,
  city: string,
  excludeSchoolId?: string
): Promise<ActionResult<{ slug: string; collided: boolean }>> {
  await verifyAdminSession();

  const baseSlug = generateSchoolSlug(name, city);
  if (!baseSlug) {
    return { ok: true, data: { slug: "", collided: false } };
  }

  if (!db) {
    return { ok: true, data: { slug: baseSlug, collided: false } };
  }

  const safeExcludeId =
    excludeSchoolId && isValidFirestoreDocId(excludeSchoolId)
      ? excludeSchoolId
      : undefined;

  const firestore = db;
  const resolved = await firestore.runTransaction(async (tx) => {
    return resolveAvailableSlugInTx(tx, baseSlug, true, safeExcludeId);
  });

  return {
    ok: true,
    data: {
      slug: resolved,
      collided: resolved !== baseSlug,
    },
  };
}

export async function createSchool(
  rawInput: unknown,
  options?: { autoSlug?: boolean }
): Promise<ActionResult<{ id: string; slug: string; collided: boolean }>> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }

  const parsed = schoolFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Please fix the highlighted fields before saving.",
      fieldErrors: mapSchoolValidationErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const normalized = normalizeSchoolFormToPayload(parsed.data);
  const autoSlug = Boolean(options?.autoSlug);
  const requestedSlug = autoSlug
    ? generateSchoolSlug(normalized.name, normalized.location.city) || normalized.slug
    : normalized.slug;

  if (!isValidSlug(requestedSlug)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      fieldErrors: { slug: ["Use lowercase letters, numbers, and hyphens only."] },
      error: "Enter a valid URL slug.",
    };
  }

  const firestore = db;
  const newSchoolRef = firestore.collection("schools").doc();
  const auditRef = firestore.collection("auditLog").doc();

  try {
    const finalSlug = await firestore.runTransaction(async (tx) => {
      const slugToReserve = await resolveAvailableSlugInTx(
        tx,
        requestedSlug,
        autoSlug
      );

      const schoolDoc = stripUndefinedDeep({
        ...normalized,
        slug: slugToReserve,
        status: "draft" as const,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });

      const slugReservationRef = firestore.collection("schoolSlugs").doc(slugToReserve);

      tx.set(slugReservationRef, {
        schoolId: newSchoolRef.id,
        slug: slugToReserve,
        updatedAt: FieldValue.serverTimestamp(),
      });
      tx.set(newSchoolRef, schoolDoc);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "create_school",
        entityType: "school",
        entityId: newSchoolRef.id,
        before: null,
        after: stripUndefinedDeep({
          ...normalized,
          slug: slugToReserve,
          status: "draft",
        }),
        timestamp: FieldValue.serverTimestamp(),
      });

      return slugToReserve;
    });

    updateTag("schools");
    updateTag(`school:${finalSlug}`);

    return {
      ok: true,
      data: {
        id: newSchoolRef.id,
        slug: finalSlug,
        collided: finalSlug !== requestedSlug,
      },
    };
  } catch (err) {
    if (err instanceof DuplicateSlugError) {
      return {
        ok: false,
        code: "SLUG_TAKEN",
        error: "That slug is already reserved by another school. Choose a unique slug.",
        fieldErrors: {
          slug: ["This slug is already in use by another school."],
        },
      };
    }
    console.error("[ShalaCheck] createSchool failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not create school record. Please try again.",
    };
  }
}

export async function updateSchool(
  schoolId: string,
  rawInput: unknown,
  options?: { autoSlug?: boolean }
): Promise<ActionResult<{ id: string; slug: string; collided: boolean }>> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId)) {
    return {
      ok: false,
      code: "INVALID_ID",
      error: "Invalid school identifier.",
    };
  }

  const parsed = schoolFormSchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Please fix the highlighted fields before saving.",
      fieldErrors: mapSchoolValidationErrors(parsed.error.flatten().fieldErrors),
    };
  }

  const normalized = normalizeSchoolFormToPayload(parsed.data);
  const autoSlug = Boolean(options?.autoSlug);
  const requestedSlug = autoSlug
    ? generateSchoolSlug(normalized.name, normalized.location.city) || normalized.slug
    : normalized.slug;

  if (!isValidSlug(requestedSlug)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      fieldErrors: { slug: ["Use lowercase letters, numbers, and hyphens only."] },
      error: "Enter a valid URL slug.",
    };
  }

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const auditRef = firestore.collection("auditLog").doc();

  try {
    const result = await firestore.runTransaction(async (tx) => {
      const schoolSnap = await tx.get(schoolRef);
      if (!schoolSnap.exists) {
        return { notFound: true as const };
      }

      const beforeData = (schoolSnap.data() ?? {}) as Record<string, unknown>;
      const previousSlug =
        typeof beforeData.slug === "string" ? beforeData.slug : "";

      const finalSlug = await resolveAvailableSlugInTx(
        tx,
        requestedSlug,
        autoSlug,
        schoolId
      );

      // Update atomic slug reservation if slug changed (or reserve legacy school slug)
      const nextSlugRef = firestore.collection("schoolSlugs").doc(finalSlug);
      tx.set(nextSlugRef, {
        schoolId,
        slug: finalSlug,
        updatedAt: FieldValue.serverTimestamp(),
      });

      if (previousSlug && previousSlug !== finalSlug) {
        const prevSlugRef = firestore.collection("schoolSlugs").doc(previousSlug);
        const prevSlugSnap = await tx.get(prevSlugRef);
        if (prevSlugSnap.exists && prevSlugSnap.data()?.schoolId === schoolId) {
          tx.delete(prevSlugRef);
        }
      }

      const updatePayload = stripUndefinedDeep({
        ...normalized,
        slug: finalSlug,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: actor.uid,
      });

      tx.update(schoolRef, updatePayload);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "update_school",
        entityType: "school",
        entityId: schoolId,
        before: beforeData,
        after: stripUndefinedDeep({
          ...normalized,
          slug: finalSlug,
          status: beforeData.status ?? "draft",
        }),
        timestamp: FieldValue.serverTimestamp(),
      });

      return {
        notFound: false as const,
        previousSlug,
        finalSlug,
      };
    });

    if (result.notFound) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "School record was not found.",
      };
    }

    updateTag("schools");
    if (result.previousSlug) {
      updateTag(`school:${result.previousSlug}`);
    }
    updateTag(`school:${result.finalSlug}`);

    return {
      ok: true,
      data: {
        id: schoolId,
        slug: result.finalSlug,
        collided: result.finalSlug !== requestedSlug,
      },
    };
  } catch (err) {
    if (err instanceof DuplicateSlugError) {
      return {
        ok: false,
        code: "SLUG_TAKEN",
        error: "That slug is already reserved by another school. Choose a unique slug.",
        fieldErrors: {
          slug: ["This slug is already in use by another school."],
        },
      };
    }
    console.error("[ShalaCheck] updateSchool failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not save changes. Please try again.",
    };
  }
}

export async function publishSchool(
  schoolId: string
): Promise<ActionResult<{ id: string; slug: string; status: "published" }>> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId)) {
    return {
      ok: false,
      code: "INVALID_ID",
      error: "Invalid school identifier.",
    };
  }

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);

  try {
    const [schoolSnap, feeCountSnap] = await Promise.all([
      schoolRef.get(),
      schoolRef.collection("feeSchedules").count().get(),
    ]);

    if (!schoolSnap.exists) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "School record was not found.",
      };
    }

    const beforeData = (schoolSnap.data() ?? {}) as Record<string, unknown>;
    const feeScheduleCount = feeCountSnap.data().count;
    const completeness = evaluateSchoolCompleteness(
      beforeData as Partial<import("@/types").School>,
      feeScheduleCount
    );

    if (!completeness.canPublish) {
      return {
        ok: false,
        code: "INCOMPLETE",
        error: `Cannot publish until all checklist items pass: ${completeness.missingGateItems.join(", ")}.`,
        missingGateItems: completeness.missingGateItems,
      };
    }

    const slug = typeof beforeData.slug === "string" ? beforeData.slug : "";
    const auditRef = firestore.collection("auditLog").doc();

    await firestore.runTransaction(async (tx) => {
      tx.update(schoolRef, {
        status: "published",
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: actor.uid,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "publish_school",
        entityType: "school",
        entityId: schoolId,
        before: beforeData,
        after: {
          ...beforeData,
          status: "published",
        },
        timestamp: FieldValue.serverTimestamp(),
      });
    });

    // Immediate Next.js 16 cache invalidation for both collection & per-school page
    updateTag("schools");
    updateTag(`school:${slug}`);

    return {
      ok: true,
      data: {
        id: schoolId,
        slug,
        status: "published",
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] publishSchool failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not publish school. Please try again.",
    };
  }
}

export async function unpublishSchool(
  schoolId: string
): Promise<ActionResult<{ id: string; slug: string; status: "draft" }>> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId)) {
    return {
      ok: false,
      code: "INVALID_ID",
      error: "Invalid school identifier.",
    };
  }

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const auditRef = firestore.collection("auditLog").doc();

  try {
    const schoolSnap = await schoolRef.get();
    if (!schoolSnap.exists) {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "School record was not found.",
      };
    }

    const beforeData = (schoolSnap.data() ?? {}) as Record<string, unknown>;
    const slug = typeof beforeData.slug === "string" ? beforeData.slug : "";

    await firestore.runTransaction(async (tx) => {
      tx.update(schoolRef, {
        status: "draft",
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: actor.uid,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "unpublish_school",
        entityType: "school",
        entityId: schoolId,
        before: beforeData,
        after: {
          ...beforeData,
          status: "draft",
        },
        timestamp: FieldValue.serverTimestamp(),
      });
    });

    // Immediate invalidation so public /schools/[slug] returns 404 right away
    updateTag("schools");
    if (slug) {
      updateTag(`school:${slug}`);
    }

    return {
      ok: true,
      data: {
        id: schoolId,
        slug,
        status: "draft",
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] unpublishSchool failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not unpublish school. Please try again.",
    };
  }
}

export async function createFeeScheduleIdentity(
  schoolId: string,
  rawInput: unknown
): Promise<ActionResult<{ id: string; existingScheduleId?: string }>> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid school identifier." };
  }

  const parsed = createScheduleStep1Schema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsed.error.issues[0]?.message ?? "Please check the schedule identity fields.",
      fieldErrors: parsed.error.flatten().fieldErrors,
    };
  }

  const {
    board,
    medium,
    streamChoice,
    customStream,
    letCsvDefineYears,
    startYear,
    endYear,
    sourceType,
    sourceUrl,
  } = parsed.data;

  const stream = normalizeStreamValue(streamChoice, customStream);
  const identityKey = buildScheduleIdentityKey(board, medium, stream);
  const years = letCsvDefineYears ? [] : buildContiguousYears(startYear, endYear);

  if (!letCsvDefineYears && years.length === 0) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Choose a valid contiguous academic year range (max 15 years).",
      fieldErrors: {
        endYear: ["End year must be after start year (max 15 years)."],
      },
    };
  }

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const feeRef = schoolRef.collection("feeSchedules").doc();
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const txResult = await firestore.runTransaction(async (tx) => {
      const [schoolSnap, existingSnap] = await Promise.all([
        tx.get(schoolRef),
        tx.get(schoolRef.collection("feeSchedules")),
      ]);

      if (!schoolSnap.exists) {
        return { kind: "not_found" as const };
      }

      if (schoolSnap.data()?.status === "archived") {
        return { kind: "archived" as const };
      }

      const duplicateDoc = existingSnap.docs.find((doc) => {
        const data = doc.data() as Record<string, unknown>;
        const docBoard = typeof data.board === "string" ? data.board : "";
        const docMedium = typeof data.medium === "string" ? data.medium : "";
        const docStream = typeof data.stream === "string" ? data.stream : null;
        const docSource =
          data.source && typeof data.source === "object"
            ? (data.source as Record<string, unknown>)
            : {};
        const docSourceType =
          typeof docSource.type === "string" ? docSource.type : "FRC";

        // Allow parallel schedules of distinct source types (e.g., SchoolSubmitted alongside FRC).
        if (docSourceType !== sourceType) {
          return false;
        }

        return (
          data.identityKey === identityKey ||
          (docBoard &&
            docMedium &&
            buildScheduleIdentityKey(docBoard, docMedium, docStream) === identityKey)
        );
      });

      if (duplicateDoc) {
        return {
          kind: "duplicate" as const,
          existingScheduleId: duplicateDoc.id,
        };
      }

      const payload = stripUndefinedDeep({
        id: feeRef.id,
        schoolId,
        board,
        medium,
        stream,
        identityKey,
        years,
        standards: [],
        source: {
          type: sourceType,
          url: sourceUrl?.trim() || undefined,
          retrievedAt: nowIso,
        },
        notes: [],
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });

      tx.set(feeRef, payload);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "create_fee_schedule",
        entityType: "feeSchedule",
        entityId: feeRef.id,
        schoolId,
        before: null,
        after: payload,
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug = schoolSnap.data()?.slug;
      return {
        kind: "created" as const,
        slug: typeof slug === "string" ? slug : "",
      };
    });

    if (txResult.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "School not found." };
    }

    if (txResult.kind === "archived") {
      return {
        ok: false,
        code: "SCHOOL_ARCHIVED",
        error:
          "Archived schools cannot have new schedules added. Un-archive the school first.",
      };
    }

    if (txResult.kind === "duplicate") {
      return {
        ok: false,
        code: "DUPLICATE_IDENTITY",
        error: getDuplicateScheduleMessage(board, medium, stream),
        data: {
          id: txResult.existingScheduleId,
          existingScheduleId: txResult.existingScheduleId,
        },
      };
    }

    updateTag("schools");
    if (txResult.slug) {
      updateTag(`school:${txResult.slug}`);
    }

    return { ok: true, data: { id: feeRef.id } };
  } catch (err) {
    console.error("[ShalaCheck] createFeeScheduleIdentity failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not create fee schedule.",
    };
  }
}

export async function deleteFeeSchedule(
  schoolId: string,
  scheduleId: string
): Promise<ActionResult> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(scheduleId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid identifier." };
  }

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const feeRef = schoolRef.collection("feeSchedules").doc(scheduleId);
  const auditRef = firestore.collection("auditLog").doc();

  try {
    const txResult = await firestore.runTransaction(async (tx) => {
      const [schoolSnap, feeSnap, reportsSnap] = await Promise.all([
        tx.get(schoolRef),
        tx.get(feeRef),
        tx.get(schoolRef.collection("parentReports")),
      ]);
      if (!feeSnap.exists) {
        return { kind: "not_found" as const };
      }

      const beforeData = (feeSnap.data() ?? {}) as Record<string, unknown>;
      const years = Array.isArray(beforeData.years)
        ? beforeData.years.filter((y): y is string => typeof y === "string")
        : [];
      const standards = Array.isArray(beforeData.standards)
        ? (beforeData.standards as FeeSchedule["standards"])
        : [];

      const reportIds = extractScheduleParentReportIds(
        reportsSnap.docs.map((doc) => ({
          id: doc.id,
          data: (doc.data() ?? {}) as Record<string, unknown>,
        })),
        { id: scheduleId, years, standards }
      );

      if (reportIds.length > 0) {
        return { kind: "has_reports" as const, reportIds };
      }

      tx.delete(feeRef);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "delete_fee_schedule",
        entityType: "feeSchedule",
        entityId: scheduleId,
        schoolId,
        before: beforeData,
        after: null,
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug = schoolSnap.data()?.slug;
      return {
        kind: "deleted" as const,
        slug: typeof slug === "string" ? slug : "",
      };
    });

    if (txResult.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Fee schedule not found." };
    }
    if (txResult.kind === "has_reports") {
      return {
        ok: false,
        code: "HAS_PARENT_REPORTS",
        error: `Cannot delete this schedule because parent reports reference it: ${txResult.reportIds.join(", ")}. Delete or re-link those reports first.`,
      };
    }

    updateTag("schools");
    if (txResult.slug) {
      updateTag(`school:${txResult.slug}`);
    }

    return { ok: true };
  } catch (err) {
    console.error("[ShalaCheck] deleteFeeSchedule failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not delete fee schedule.",
    };
  }
}

export async function applyCsvImportToSchedule(
  schoolId: string,
  scheduleId: string,
  rawPayload: unknown
): Promise<
  ActionResult<{
    id: string;
    yearsCount: number;
    standardsCount: number;
    importMode: "replace" | "merge";
    unlinkedReportCount: number;
  }>
> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(scheduleId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid identifier." };
  }

  const parsed = feeImportPayloadSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsed.error.issues[0]?.message ?? "Invalid import data.",
    };
  }

  const importMode = parsed.data.importMode;
  const confirmScheduleName = parsed.data.confirmScheduleName ?? "";

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const feeRef = schoolRef.collection("feeSchedules").doc(scheduleId);
  const reportsCol = schoolRef.collection("parentReports");
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const txResult = await firestore.runTransaction(async (tx) => {
      const [schoolSnap, feeSnap, allSchedulesSnap, reportsSnap] =
        await Promise.all([
          tx.get(schoolRef),
          tx.get(feeRef),
          tx.get(schoolRef.collection("feeSchedules")),
          tx.get(reportsCol),
        ]);

      if (!schoolSnap.exists || !feeSnap.exists) {
        return { kind: "not_found" as const };
      }

      const beforeData = (feeSnap.data() ?? {}) as Record<string, unknown>;
      const prevBoard =
        typeof beforeData.board === "string" ? beforeData.board : "Other";
      const prevMedium =
        typeof beforeData.medium === "string" ? beforeData.medium : "Other";
      const stream =
        typeof beforeData.stream === "string" && beforeData.stream.trim()
          ? beforeData.stream.trim()
          : null;
      const nextBoard = parsed.data.boardOverride ?? prevBoard;
      const nextMedium = parsed.data.mediumOverride ?? prevMedium;
      const nextIdentityKey = buildScheduleIdentityKey(
        nextBoard,
        nextMedium,
        stream
      );

      // If board/medium override changed composite key, enforce uniqueness atomically
      const duplicateDoc = allSchedulesSnap.docs.find((doc) => {
        if (doc.id === scheduleId) return false;
        const data = doc.data() as Record<string, unknown>;
        const docBoard = typeof data.board === "string" ? data.board : "";
        const docMedium = typeof data.medium === "string" ? data.medium : "";
        const docStream = typeof data.stream === "string" ? data.stream : null;
        return (
          data.identityKey === nextIdentityKey ||
          (docBoard &&
            docMedium &&
            buildScheduleIdentityKey(docBoard, docMedium, docStream) ===
              nextIdentityKey)
        );
      });

      if (duplicateDoc) {
        return {
          kind: "duplicate" as const,
          board: nextBoard,
          medium: nextMedium,
          stream,
        };
      }

      const previousYears = Array.isArray(beforeData.years)
        ? beforeData.years.filter((y): y is string => typeof y === "string")
        : [];
      const previousStandards = Array.isArray(beforeData.standards)
        ? (beforeData.standards as FeeSchedule["standards"])
        : [];
      const hasExistingData =
        previousYears.length > 0 || previousStandards.length > 0;

      // Require typed schedule name confirmation when replacing existing data
      const expectedLabel = formatScheduleLabel(prevBoard, prevMedium, stream);
      if (importMode === "replace" && hasExistingData) {
        if (
          confirmScheduleName.trim().toLowerCase() !==
          expectedLabel.trim().toLowerCase()
        ) {
          return {
            kind: "confirmation_required" as const,
            expectedLabel,
          };
        }
      }

      const nextYears = [...parsed.data.years];
      const nextStandards = parsed.data.standards.map((std, idx) => ({
        ...std,
        order: idx,
      }));

      // On merge, guard that existing schedule years are never silently dropped
      if (importMode === "merge" && hasExistingData) {
        const nextYearSet = new Set(nextYears);
        const missingPrevYear = previousYears.find((y) => !nextYearSet.has(y));
        if (missingPrevYear) {
          return {
            kind: "merge_missing_year" as const,
            year: missingPrevYear,
          };
        }
      }

      // On replace, unlink (do NOT delete) parent reports pointing to removed standards/years
      const unlinkedReportIds: string[] = [];
      if (importMode === "replace" && hasExistingData) {
        const nextYearSet = new Set(nextYears);
        const nextStdIds = new Set(nextStandards.map((s) => s.id));
        const removedYearSet = new Set(
          previousYears.filter((y) => !nextYearSet.has(y))
        );
        const removedStdIds = new Set(
          previousStandards
            .map((s) => s.id)
            .filter((id) => !nextStdIds.has(id))
        );

        if (removedYearSet.size > 0 || removedStdIds.size > 0) {
          for (const reportDoc of reportsSnap.docs) {
            const data = (reportDoc.data() ?? {}) as Record<string, unknown>;
            if (
              typeof data.scheduleId === "string" &&
              data.scheduleId.trim() &&
              data.scheduleId.trim() !== scheduleId
            ) {
              continue;
            }

            const matchedRemovedYears: string[] = [];
            const checkYear = (val: unknown) => {
              if (
                typeof val === "string" &&
                removedYearSet.has(val.trim()) &&
                !matchedRemovedYears.includes(val.trim())
              ) {
                matchedRemovedYears.push(val.trim());
              }
            };
            checkYear(data.year);
            checkYear(data.academicYear);
            if (Array.isArray(data.years)) {
              for (const y of data.years) checkYear(y);
            }

            const matchedRemovedStandards: string[] = [];
            const checkStd = (val: unknown) => {
              if (
                typeof val === "string" &&
                removedStdIds.has(val.trim()) &&
                !matchedRemovedStandards.includes(val.trim())
              ) {
                matchedRemovedStandards.push(val.trim());
              }
            };
            checkStd(data.standardId);
            checkStd(data.standard);
            if (Array.isArray(data.standardIds)) {
              for (const s of data.standardIds) checkStd(s);
            }

            if (
              matchedRemovedYears.length > 0 ||
              matchedRemovedStandards.length > 0
            ) {
              const reason =
                matchedRemovedStandards.length > 0 &&
                matchedRemovedYears.length > 0
                  ? "linked to a removed standard and year"
                  : matchedRemovedStandards.length > 0
                    ? "linked to a removed standard"
                    : "linked to a removed year";

              tx.update(reportDoc.ref, {
                unlinked: true,
                unlinkedReason: reason,
                unlinkedStandards: matchedRemovedStandards,
                unlinkedYears: matchedRemovedYears,
                unlinkedAt: nowIso,
              });
              unlinkedReportIds.push(reportDoc.id);
            }
          }
        }
      }

      const previousDismissed = Array.isArray(
        beforeData.dismissedFootnoteSuggestions
      )
        ? beforeData.dismissedFootnoteSuggestions.filter(
            (id): id is string => typeof id === "string"
          )
        : [];
      const prunedDismissed = pruneDismissedSuggestions(
        previousDismissed,
        nextYears,
        nextStandards
      );

      const updateFields = stripUndefinedDeep({
        board: nextBoard,
        medium: nextMedium,
        identityKey: nextIdentityKey,
        years: nextYears,
        standards: nextStandards,
        dismissedFootnoteSuggestions: prunedDismissed,
        updatedAt: nowIso,
        updatedBy: actor.uid,
      });

      tx.update(feeRef, updateFields);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action:
          importMode === "merge"
            ? "reimport_fee_schedule_merge"
            : hasExistingData
              ? "reimport_fee_schedule_replace"
              : "import_fee_schedule_csv",
        entityType: "feeSchedule",
        entityId: scheduleId,
        schoolId,
        before: beforeData,
        after: { ...beforeData, ...updateFields },
        unlinkedReportIds,
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug = schoolSnap.data()?.slug;
      return {
        kind: "updated" as const,
        slug: typeof slug === "string" ? slug : "",
        unlinkedReportCount: unlinkedReportIds.length,
      };
    });

    if (txResult.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Schedule not found." };
    }
    if (txResult.kind === "confirmation_required") {
      return {
        ok: false,
        code: "CONFIRMATION_REQUIRED",
        error: `Type "${txResult.expectedLabel}" to confirm replacing all existing data.`,
      };
    }
    if (txResult.kind === "merge_missing_year") {
      return {
        ok: false,
        code: "VALIDATION_ERROR",
        error: `Merge cannot remove existing year ${txResult.year}.`,
      };
    }
    if (txResult.kind === "duplicate") {
      return {
        ok: false,
        code: "DUPLICATE_IDENTITY",
        error: getDuplicateScheduleMessage(
          txResult.board,
          txResult.medium,
          txResult.stream
        ),
      };
    }

    updateTag("schools");
    if (txResult.slug) {
      updateTag(`school:${txResult.slug}`);
    }

    return {
      ok: true,
      data: {
        id: scheduleId,
        yearsCount: parsed.data.years.length,
        standardsCount: parsed.data.standards.length,
        importMode,
        unlinkedReportCount: txResult.unlinkedReportCount,
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] applyCsvImportToSchedule failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not save imported fee schedule.",
    };
  }
}

export async function createFeeScheduleFromImport(
  schoolId: string,
  rawPayload: unknown
): Promise<ActionResult<{ id: string; existingScheduleId?: string }>> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid school identifier." };
  }

  const parsed = createScheduleFromImportSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsed.error.issues[0]?.message ?? "Invalid import data.",
    };
  }

  const { board, medium, stream, sourceType, years, standards } = parsed.data;
  const cleanStream = stream && stream.trim() ? stream.trim() : null;
  const identityKey = buildScheduleIdentityKey(board, medium, cleanStream);

  // Ensure every standard row has fee cells aligned to years[]
  const invalidRow = standards.find((std) => std.fees.length !== years.length);
  if (invalidRow) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: `Standard "${invalidRow.name}" has mismatched fee column count.`,
    };
  }

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const feeRef = schoolRef.collection("feeSchedules").doc();
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const txResult = await firestore.runTransaction(async (tx) => {
      const [schoolSnap, allSchedulesSnap] = await Promise.all([
        tx.get(schoolRef),
        tx.get(schoolRef.collection("feeSchedules")),
      ]);

      if (!schoolSnap.exists) {
        return { kind: "not_found" as const };
      }

      if (schoolSnap.data()?.status === "archived") {
        return { kind: "archived" as const };
      }

      const duplicateDoc = allSchedulesSnap.docs.find((doc) => {
        const data = doc.data() as Record<string, unknown>;
        const docBoard = typeof data.board === "string" ? data.board : "";
        const docMedium = typeof data.medium === "string" ? data.medium : "";
        const docStream = typeof data.stream === "string" ? data.stream : null;
        return (
          data.identityKey === identityKey ||
          (docBoard &&
            docMedium &&
            buildScheduleIdentityKey(docBoard, docMedium, docStream) ===
              identityKey)
        );
      });

      if (duplicateDoc) {
        return {
          kind: "duplicate" as const,
          existingScheduleId: duplicateDoc.id,
        };
      }

      const payload = stripUndefinedDeep({
        id: feeRef.id,
        schoolId,
        board,
        medium,
        stream: cleanStream,
        identityKey,
        years,
        standards: standards.map((std, idx) => ({ ...std, order: idx })),
        source: {
          type: sourceType,
          retrievedAt: nowIso,
        },
        notes: [],
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });

      tx.set(feeRef, payload);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "create_fee_schedule_from_csv",
        entityType: "feeSchedule",
        entityId: feeRef.id,
        schoolId,
        before: null,
        after: payload,
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug = schoolSnap.data()?.slug;
      return {
        kind: "created" as const,
        slug: typeof slug === "string" ? slug : "",
      };
    });

    if (txResult.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "School not found." };
    }
    if (txResult.kind === "archived") {
      return {
        ok: false,
        code: "SCHOOL_ARCHIVED",
        error:
          "Archived schools cannot have new schedules added. Un-archive the school first.",
      };
    }
    if (txResult.kind === "duplicate") {
      return {
        ok: false,
        code: "DUPLICATE_IDENTITY",
        error: getDuplicateScheduleMessage(board, medium, cleanStream),
        data: {
          id: txResult.existingScheduleId,
          existingScheduleId: txResult.existingScheduleId,
        },
      };
    }

    updateTag("schools");
    if (txResult.slug) {
      updateTag(`school:${txResult.slug}`);
    }

    return { ok: true, data: { id: feeRef.id } };
  } catch (err) {
    console.error("[ShalaCheck] createFeeScheduleFromImport failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not create fee schedule from CSV import.",
    };
  }
}

export async function saveFeeScheduleMatrix(
  schoolId: string,
  scheduleId: string,
  rawPayload: unknown
): Promise<
  ActionResult<{
    updatedAt: string;
    dismissedFootnoteSuggestions?: string[];
    serverSchedule?: FeeSchedule;
  }>
> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(scheduleId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid identifier." };
  }

  const parsed = saveFeeScheduleMatrixSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsed.error.issues[0]?.message ?? "Invalid fee matrix data.",
    };
  }

  const { years, standards, notes, expectedUpdatedAt, forceOverwrite } = parsed.data;

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const feeRef = schoolRef.collection("feeSchedules").doc(scheduleId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const txResult = await firestore.runTransaction(async (tx) => {
      const [schoolSnap, feeSnap, reportsSnap] = await Promise.all([
        tx.get(schoolRef),
        tx.get(feeRef),
        tx.get(schoolRef.collection("parentReports")),
      ]);

      if (!schoolSnap.exists || !feeSnap.exists) {
        return { kind: "not_found" as const };
      }

      const beforeData = (feeSnap.data() ?? {}) as Record<string, unknown>;
      const currentUpdatedAtRaw = beforeData.updatedAt;
      const currentUpdatedAt =
        typeof currentUpdatedAtRaw === "string"
          ? currentUpdatedAtRaw
          : currentUpdatedAtRaw &&
              typeof currentUpdatedAtRaw === "object" &&
              "toDate" in currentUpdatedAtRaw &&
              typeof (currentUpdatedAtRaw as { toDate?: unknown }).toDate === "function"
            ? (currentUpdatedAtRaw as { toDate: () => Date }).toDate().toISOString()
            : typeof beforeData.createdAt === "string"
              ? beforeData.createdAt
              : "";

      // Optimistic concurrency check
      if (
        !forceOverwrite &&
        currentUpdatedAt &&
        expectedUpdatedAt &&
        currentUpdatedAt !== expectedUpdatedAt
      ) {
        const sourceRaw =
          beforeData.source && typeof beforeData.source === "object"
            ? (beforeData.source as Record<string, unknown>)
            : {};
        const serverSchedule: FeeSchedule = {
          id: scheduleId,
          schoolId,
          board: (beforeData.board as FeeSchedule["board"]) ?? "Other",
          medium: (beforeData.medium as FeeSchedule["medium"]) ?? "Other",
          stream:
            typeof beforeData.stream === "string" && beforeData.stream.trim()
              ? beforeData.stream.trim()
              : null,
          years: Array.isArray(beforeData.years)
            ? beforeData.years.filter((y): y is string => typeof y === "string")
            : [],
          standards: Array.isArray(beforeData.standards)
            ? (beforeData.standards as FeeSchedule["standards"])
            : [],
          source: {
            type: (sourceRaw.type as FeeSchedule["source"]["type"]) ?? "FRC",
            url: typeof sourceRaw.url === "string" ? sourceRaw.url : undefined,
            retrievedAt:
              typeof sourceRaw.retrievedAt === "string"
                ? sourceRaw.retrievedAt
                : currentUpdatedAt,
          },
          notes: Array.isArray(beforeData.notes)
            ? beforeData.notes.filter((n): n is string => typeof n === "string")
            : [],
          dismissedFootnoteSuggestions: Array.isArray(
            beforeData.dismissedFootnoteSuggestions
          )
            ? beforeData.dismissedFootnoteSuggestions.filter(
                (id): id is string => typeof id === "string"
              )
            : [],
          createdAt:
            typeof beforeData.createdAt === "string"
              ? beforeData.createdAt
              : currentUpdatedAt,
          updatedAt: currentUpdatedAt,
        };

        return {
          kind: "conflict" as const,
          updatedAt: currentUpdatedAt,
          serverSchedule,
        };
      }

      // Check parent report referential integrity before removing years or standards
      const refs = extractParentReportRefs(
        reportsSnap.docs.map((doc) => ({
          id: doc.id,
          data: (doc.data() ?? {}) as Record<string, unknown>,
        })),
        scheduleId
      );

      const previousYears = Array.isArray(beforeData.years)
        ? beforeData.years.filter((y): y is string => typeof y === "string")
        : [];
      const nextYearSet = new Set(years);
      for (const prevYear of previousYears) {
        if (!nextYearSet.has(prevYear)) {
          const referencing = refs.byYear[prevYear] ?? [];
          if (referencing.length > 0) {
            return {
              kind: "year_referenced" as const,
              year: prevYear,
              reportIds: referencing,
            };
          }
        }
      }

      const previousStandards = Array.isArray(beforeData.standards)
        ? (beforeData.standards as Array<{ id?: string; name?: string }>)
        : [];
      const nextStandardIds = new Set(standards.map((s) => s.id));
      for (const prevStd of previousStandards) {
        if (prevStd.id && !nextStandardIds.has(prevStd.id)) {
          const referencing = refs.byStandardId[prevStd.id] ?? [];
          if (referencing.length > 0) {
            return {
              kind: "standard_referenced" as const,
              standardName: prevStd.name || prevStd.id,
              reportIds: referencing,
            };
          }
        }
      }

      const normalizedStandards = standards.map((std, idx) => ({
        ...std,
        order: idx,
      }));

      const previousDismissed = Array.isArray(
        beforeData.dismissedFootnoteSuggestions
      )
        ? beforeData.dismissedFootnoteSuggestions.filter(
            (id): id is string => typeof id === "string"
          )
        : [];
      const prunedDismissed = pruneDismissedSuggestions(
        previousDismissed,
        years,
        normalizedStandards
      );

      const updateFields = stripUndefinedDeep({
        years,
        standards: normalizedStandards,
        notes: notes ?? (Array.isArray(beforeData.notes) ? beforeData.notes : []),
        dismissedFootnoteSuggestions: prunedDismissed,
        updatedAt: nowIso,
        updatedBy: actor.uid,
      });

      tx.update(feeRef, updateFields);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action: forceOverwrite
          ? "update_fee_schedule_matrix_overwrite"
          : "update_fee_schedule_matrix",
        entityType: "feeSchedule",
        entityId: scheduleId,
        schoolId,
        before: beforeData,
        after: { ...beforeData, ...updateFields },
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug = schoolSnap.data()?.slug;
      return {
        kind: "saved" as const,
        slug: typeof slug === "string" ? slug : "",
        dismissedFootnoteSuggestions: prunedDismissed,
      };
    });

    if (txResult.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Schedule not found." };
    }
    if (txResult.kind === "conflict") {
      return {
        ok: false,
        code: "CONFLICT",
        error:
          "Another admin updated this schedule while you were editing. Review the differences below to resolve.",
        data: {
          updatedAt: txResult.updatedAt,
          serverSchedule: txResult.serverSchedule,
        },
      };
    }
    if (txResult.kind === "year_referenced") {
      return {
        ok: false,
        code: "YEAR_REFERENCED",
        error: `Cannot remove year ${txResult.year} because parent reports reference it: ${txResult.reportIds.join(", ")}.`,
      };
    }
    if (txResult.kind === "standard_referenced") {
      return {
        ok: false,
        code: "STANDARD_REFERENCED",
        error: `Cannot delete ${txResult.standardName} because parent reports reference it: ${txResult.reportIds.join(", ")}.`,
      };
    }

    updateTag("schools");
    if (txResult.slug) {
      updateTag(`school:${txResult.slug}`);
    }

    return {
      ok: true,
      data: {
        updatedAt: nowIso,
        dismissedFootnoteSuggestions: txResult.dismissedFootnoteSuggestions,
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] saveFeeScheduleMatrix failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not save fee matrix. Please try again.",
    };
  }
}

export async function respondToFootnoteSuggestion(
  schoolId: string,
  scheduleId: string,
  rawPayload: unknown
): Promise<
  ActionResult<{
    updatedAt: string;
    notes: string[];
    dismissedFootnoteSuggestions: string[];
  }>
> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(scheduleId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid identifier." };
  }

  const parsed = respondToFootnoteSuggestionSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsed.error.issues[0]?.message ?? "Invalid suggestion request.",
    };
  }

  const { action, suggestionId } = parsed.data;
  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const feeRef = schoolRef.collection("feeSchedules").doc(scheduleId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const txResult = await firestore.runTransaction(async (tx) => {
      const [schoolSnap, feeSnap] = await Promise.all([
        tx.get(schoolRef),
        tx.get(feeRef),
      ]);

      if (!schoolSnap.exists || !feeSnap.exists) {
        return { kind: "not_found" as const };
      }

      const beforeData = (feeSnap.data() ?? {}) as Record<string, unknown>;
      const years = Array.isArray(beforeData.years)
        ? beforeData.years.filter((y): y is string => typeof y === "string")
        : [];
      const standards = Array.isArray(beforeData.standards)
        ? (beforeData.standards as FeeSchedule["standards"])
        : [];
      const currentNotes = Array.isArray(beforeData.notes)
        ? beforeData.notes.filter((n): n is string => typeof n === "string")
        : [];
      const currentDismissed = Array.isArray(
        beforeData.dismissedFootnoteSuggestions
      )
        ? beforeData.dismissedFootnoteSuggestions.filter(
            (id): id is string => typeof id === "string"
          )
        : [];

      // Recompute canonical suggestions server-side so client cannot inject arbitrary text
      const activeSuggestions = detectFootnoteSuggestions(years, standards);
      const matched = activeSuggestions.find((s) => s.id === suggestionId);
      if (!matched) {
        return { kind: "stale" as const };
      }

      let nextNotes = [...currentNotes];
      let nextDismissed = pruneDismissedSuggestions(
        currentDismissed,
        years,
        standards
      );

      if (action === "accept") {
        const exists = nextNotes.some(
          (note) => note.trim().toLowerCase() === matched.text.trim().toLowerCase()
        );
        if (!exists) {
          nextNotes = [...nextNotes, matched.text];
        }
        nextDismissed = nextDismissed.filter((id) => id !== suggestionId);
      } else {
        if (!nextDismissed.includes(suggestionId)) {
          nextDismissed = [...nextDismissed, suggestionId];
        }
      }

      const updateFields = stripUndefinedDeep({
        notes: nextNotes,
        dismissedFootnoteSuggestions: nextDismissed,
        updatedAt: nowIso,
        updatedBy: actor.uid,
      });

      tx.update(feeRef, updateFields);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action:
          action === "accept"
            ? "accept_footnote_suggestion"
            : "dismiss_footnote_suggestion",
        entityType: "feeSchedule",
        entityId: scheduleId,
        schoolId,
        before: {
          notes: currentNotes,
          dismissedFootnoteSuggestions: currentDismissed,
        },
        after: {
          notes: nextNotes,
          dismissedFootnoteSuggestions: nextDismissed,
          suggestionId,
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug = schoolSnap.data()?.slug;
      return {
        kind: "updated" as const,
        slug: typeof slug === "string" ? slug : "",
        notes: nextNotes,
        dismissedFootnoteSuggestions: nextDismissed,
      };
    });

    if (txResult.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Schedule not found." };
    }
    if (txResult.kind === "stale") {
      return {
        ok: false,
        code: "STALE_SUGGESTION",
        error: "This suggestion no longer applies to the latest saved schedule.",
      };
    }

    updateTag("schools");
    if (txResult.slug) {
      updateTag(`school:${txResult.slug}`);
    }

    return {
      ok: true,
      data: {
        updatedAt: nowIso,
        notes: txResult.notes,
        dismissedFootnoteSuggestions: txResult.dismissedFootnoteSuggestions,
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] respondToFootnoteSuggestion failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not update footnote suggestion. Please try again.",
    };
  }
}

export async function appendScheduleFootnote(
  schoolId: string,
  scheduleId: string,
  rawPayload: unknown
): Promise<
  ActionResult<{
    updatedAt: string;
    notes: string[];
  }>
> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(scheduleId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid identifier." };
  }

  const parsed = appendScheduleFootnoteSchema.safeParse(rawPayload);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsed.error.issues[0]?.message ?? "Invalid footnote text.",
    };
  }

  const footnote = parsed.data.footnote;
  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const feeRef = schoolRef.collection("feeSchedules").doc(scheduleId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const txResult = await firestore.runTransaction(async (tx) => {
      const [schoolSnap, feeSnap] = await Promise.all([
        tx.get(schoolRef),
        tx.get(feeRef),
      ]);

      if (!schoolSnap.exists || !feeSnap.exists) {
        return { kind: "not_found" as const };
      }

      const beforeData = (feeSnap.data() ?? {}) as Record<string, unknown>;
      const currentNotes = Array.isArray(beforeData.notes)
        ? beforeData.notes.filter((n): n is string => typeof n === "string")
        : [];

      const exists = currentNotes.some(
        (n) => n.trim().toLowerCase() === footnote.toLowerCase()
      );
      if (exists) {
        return {
          kind: "updated" as const,
          slug:
            typeof schoolSnap.data()?.slug === "string"
              ? (schoolSnap.data()?.slug as string)
              : "",
          notes: currentNotes,
          alreadyPresent: true,
        };
      }

      if (currentNotes.length >= 20) {
        return { kind: "limit_reached" as const };
      }

      const nextNotes = [...currentNotes, footnote];
      const updateFields = stripUndefinedDeep({
        notes: nextNotes,
        updatedAt: nowIso,
        updatedBy: actor.uid,
      });

      tx.update(feeRef, updateFields);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "add_schedule_footnote",
        entityType: "feeSchedule",
        entityId: scheduleId,
        schoolId,
        before: { notes: currentNotes },
        after: { notes: nextNotes },
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug = schoolSnap.data()?.slug;
      return {
        kind: "updated" as const,
        slug: typeof slug === "string" ? slug : "",
        notes: nextNotes,
        alreadyPresent: false,
      };
    });

    if (txResult.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Schedule not found." };
    }
    if (txResult.kind === "limit_reached") {
      return {
        ok: false,
        code: "LIMIT_REACHED",
        error: "Maximum 20 footnotes allowed per schedule.",
      };
    }

    if (!txResult.alreadyPresent) {
      updateTag("schools");
      if (txResult.slug) {
        updateTag(`school:${txResult.slug}`);
      }
    }

    return {
      ok: true,
      data: {
        updatedAt: nowIso,
        notes: txResult.notes,
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] appendScheduleFootnote failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not add footnote. Please try again.",
    };
  }
}

export async function duplicateFeeSchedule(
  schoolId: string,
  scheduleId: string
): Promise<ActionResult<{ schedule: FeeSchedule }>> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(scheduleId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid identifier." };
  }

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const sourceRef = schoolRef.collection("feeSchedules").doc(scheduleId);
  const copyRef = schoolRef.collection("feeSchedules").doc();
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const txResult = await firestore.runTransaction(async (tx) => {
      const [schoolSnap, sourceSnap] = await Promise.all([
        tx.get(schoolRef),
        tx.get(sourceRef),
      ]);

      if (!schoolSnap.exists || !sourceSnap.exists) {
        return { kind: "not_found" as const };
      }

      if (schoolSnap.data()?.status === "archived") {
        return { kind: "archived" as const };
      }

      const sourceData = (sourceSnap.data() ?? {}) as Record<string, unknown>;
      const sourceMeta =
        sourceData.source && typeof sourceData.source === "object"
          ? (sourceData.source as Record<string, unknown>)
          : {};

      const board = (sourceData.board as FeeSchedule["board"]) ?? "Other";
      const medium = (sourceData.medium as FeeSchedule["medium"]) ?? "Other";
      const stream =
        typeof sourceData.stream === "string" && sourceData.stream.trim()
          ? sourceData.stream.trim()
          : null;
      const years = Array.isArray(sourceData.years)
        ? sourceData.years.filter((y): y is string => typeof y === "string")
        : [];
      const standards = Array.isArray(sourceData.standards)
        ? (sourceData.standards as FeeSchedule["standards"])
        : [];
      const notes = Array.isArray(sourceData.notes)
        ? sourceData.notes.filter((n): n is string => typeof n === "string")
        : [];

      const copyPayload = stripUndefinedDeep({
        id: copyRef.id,
        schoolId,
        board,
        medium,
        stream,
        identityKey: buildScheduleIdentityKey(board, medium, stream),
        status: "draft",
        duplicatedFromId: scheduleId,
        years,
        standards: standards.map((std, idx) => ({
          ...std,
          order: idx,
          fees: Array.isArray(std.fees) ? [...std.fees] : [],
        })),
        source: {
          type: (sourceMeta.type as FeeSchedule["source"]["type"]) ?? "FRC",
          url: typeof sourceMeta.url === "string" ? sourceMeta.url : undefined,
          retrievedAt: nowIso,
        },
        notes: [...notes],
        dismissedFootnoteSuggestions: [],
        createdAt: nowIso,
        updatedAt: nowIso,
        createdBy: actor.uid,
        updatedBy: actor.uid,
      });

      tx.set(copyRef, copyPayload);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "duplicate_fee_schedule",
        entityType: "feeSchedule",
        entityId: copyRef.id,
        schoolId,
        before: { sourceScheduleId: scheduleId },
        after: copyPayload,
        timestamp: FieldValue.serverTimestamp(),
      });

      const schedule: FeeSchedule = {
        id: copyRef.id,
        schoolId,
        board,
        medium,
        stream,
        status: "draft",
        duplicatedFromId: scheduleId,
        years,
        standards: standards.map((std, idx) => ({
          ...std,
          order: idx,
          fees: Array.isArray(std.fees) ? [...std.fees] : [],
        })),
        source: {
          type: (sourceMeta.type as FeeSchedule["source"]["type"]) ?? "FRC",
          url: typeof sourceMeta.url === "string" ? sourceMeta.url : undefined,
          retrievedAt: nowIso,
        },
        notes: [...notes],
        dismissedFootnoteSuggestions: [],
        createdAt: nowIso,
        updatedAt: nowIso,
      };

      const slug = schoolSnap.data()?.slug;
      return {
        kind: "duplicated" as const,
        slug: typeof slug === "string" ? slug : "",
        schedule,
      };
    });

    if (txResult.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Schedule not found." };
    }
    if (txResult.kind === "archived") {
      return {
        ok: false,
        code: "SCHOOL_ARCHIVED",
        error:
          "Archived schools cannot have new schedules added. Un-archive the school first.",
      };
    }

    updateTag("schools");
    if (txResult.slug) {
      updateTag(`school:${txResult.slug}`);
    }

    return { ok: true, data: { schedule: txResult.schedule } };
  } catch (err) {
    console.error("[ShalaCheck] duplicateFeeSchedule failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not duplicate schedule. Please try again.",
    };
  }
}

export async function updateFeeScheduleIdentity(
  schoolId: string,
  scheduleId: string,
  rawInput: unknown
): Promise<
  ActionResult<{
    board: FeeSchedule["board"];
    medium: FeeSchedule["medium"];
    stream: string | null;
    status: "published";
    updatedAt: string;
  }>
> {
  const actor = await verifyAdminSession();
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }
  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(scheduleId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid identifier." };
  }

  const parsed = updateScheduleIdentitySchema.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error:
        parsed.error.issues[0]?.message ??
        "Check the board, medium, and stream values.",
    };
  }

  const { board, medium, streamChoice, customStream } = parsed.data;
  const stream = normalizeStreamValue(streamChoice, customStream);
  const identityKey = buildScheduleIdentityKey(board, medium, stream);

  const firestore = db;
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const feeRef = schoolRef.collection("feeSchedules").doc(scheduleId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const txResult = await firestore.runTransaction(async (tx) => {
      const [schoolSnap, feeSnap, allSchedulesSnap] = await Promise.all([
        tx.get(schoolRef),
        tx.get(feeRef),
        tx.get(schoolRef.collection("feeSchedules")),
      ]);

      if (!schoolSnap.exists || !feeSnap.exists) {
        return { kind: "not_found" as const };
      }

      const duplicateDoc = allSchedulesSnap.docs.find((doc) => {
        if (doc.id === scheduleId) return false;
        const data = doc.data() as Record<string, unknown>;
        const docBoard = typeof data.board === "string" ? data.board : "";
        const docMedium = typeof data.medium === "string" ? data.medium : "";
        const docStream = typeof data.stream === "string" ? data.stream : null;
        return (
          data.identityKey === identityKey ||
          (docBoard &&
            docMedium &&
            buildScheduleIdentityKey(docBoard, docMedium, docStream) ===
              identityKey)
        );
      });

      if (duplicateDoc) {
        return { kind: "duplicate" as const };
      }

      const beforeData = (feeSnap.data() ?? {}) as Record<string, unknown>;
      const updateFields = stripUndefinedDeep({
        board,
        medium,
        stream,
        identityKey,
        status: "published",
        updatedAt: nowIso,
        updatedBy: actor.uid,
      });

      tx.update(feeRef, updateFields);
      tx.set(auditRef, {
        actorUid: actor.uid,
        action: "update_fee_schedule_identity",
        entityType: "feeSchedule",
        entityId: scheduleId,
        schoolId,
        before: {
          board: beforeData.board ?? null,
          medium: beforeData.medium ?? null,
          stream: beforeData.stream ?? null,
          status: beforeData.status ?? "published",
        },
        after: { board, medium, stream, status: "published" },
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug = schoolSnap.data()?.slug;
      return {
        kind: "updated" as const,
        slug: typeof slug === "string" ? slug : "",
      };
    });

    if (txResult.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Schedule not found." };
    }
    if (txResult.kind === "duplicate") {
      return {
        ok: false,
        code: "DUPLICATE_IDENTITY",
        error: getDuplicateScheduleMessage(board, medium, stream),
      };
    }

    updateTag("schools");
    if (txResult.slug) {
      updateTag(`school:${txResult.slug}`);
    }

    return {
      ok: true,
      data: {
        board,
        medium,
        stream,
        status: "published",
        updatedAt: nowIso,
      },
    };
  } catch (err) {
    console.error("[ShalaCheck] updateFeeScheduleIdentity failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not update schedule identity. Please try again.",
    };
  }
}