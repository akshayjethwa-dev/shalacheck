"use server";

import { revalidatePath, updateTag } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import type { ActionResult } from "./school-actions";

export async function approveSchoolSubmittedFactsAction(
  schoolId: string,
  factId: string
): Promise<ActionResult<{ factId: string; approvalStatus: "approved" }>> {
  const actor = await verifyAdminSession();

  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(factId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid identifier." };
  }
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured.",
    };
  }

  const firestore = db;
  const factRef = firestore.collection("schoolFacts").doc(factId);
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const res = await firestore.runTransaction(async (tx) => {
      const [factSnap, schoolSnap] = await Promise.all([
        tx.get(factRef),
        tx.get(schoolRef),
      ]);
      if (!factSnap.exists) return { kind: "not_found" as const };

      const data = (factSnap.data() ?? {}) as Record<string, unknown>;
      if (data.schoolId !== schoolId || data.source !== "SCHOOL_SUBMITTED") {
        return { kind: "invalid_source" as const };
      }

      tx.update(factRef, {
        approvalStatus: "approved",
        lastVerifiedAt: nowIso,
        reviewedBy: actor.email ?? actor.uid,
        reviewedAt: nowIso,
        rejectionNote: FieldValue.delete(),
        updatedAt: nowIso,
        updatedAtServer: FieldValue.serverTimestamp(),
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "approve_school_submitted_facts",
        entityType: "schoolFacts",
        entityId: factId,
        schoolId,
        before: { approvalStatus: data.approvalStatus ?? "pending" },
        after: {
          approvalStatus: "approved",
          source: "SCHOOL_SUBMITTED",
          academicYear: data.academicYear ?? null,
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug =
        typeof schoolSnap.data()?.slug === "string"
          ? (schoolSnap.data()!.slug as string)
          : "";
      return { kind: "ok" as const, slug };
    });

    if (res.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Submitted fact record not found." };
    }
    if (res.kind === "invalid_source") {
      return {
        ok: false,
        code: "INVALID_STATE",
        error: "Only SCHOOL_SUBMITTED records for this school can be approved here.",
      };
    }

    updateTag("schools");
    if (res.slug) updateTag(`school:${res.slug}`);
    revalidatePath(`/admin/schools/${schoolId}/school-submitted`);
    revalidatePath(`/admin/schools/${schoolId}/facts`);

    return { ok: true, data: { factId, approvalStatus: "approved" } };
  } catch (err) {
    console.error("[ShalaCheck] approveSchoolSubmittedFactsAction failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not approve submitted facts.",
    };
  }
}

export async function rejectSchoolSubmittedFactsAction(
  schoolId: string,
  factId: string,
  reason: string
): Promise<ActionResult<{ factId: string; approvalStatus: "rejected" }>> {
  const actor = await verifyAdminSession();

  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(factId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid identifier." };
  }
  const cleanReason = reason.trim().slice(0, 500);
  if (cleanReason.length < 5) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Enter a brief reason (at least 5 characters) when rejecting.",
    };
  }
  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured.",
    };
  }

  const firestore = db;
  const factRef = firestore.collection("schoolFacts").doc(factId);
  const schoolRef = firestore.collection("schools").doc(schoolId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const res = await firestore.runTransaction(async (tx) => {
      const [factSnap, schoolSnap] = await Promise.all([
        tx.get(factRef),
        tx.get(schoolRef),
      ]);
      if (!factSnap.exists) return { kind: "not_found" as const };
      const data = (factSnap.data() ?? {}) as Record<string, unknown>;
      if (data.schoolId !== schoolId || data.source !== "SCHOOL_SUBMITTED") {
        return { kind: "invalid_source" as const };
      }

      tx.update(factRef, {
        approvalStatus: "rejected",
        rejectionNote: cleanReason,
        reviewedBy: actor.email ?? actor.uid,
        reviewedAt: nowIso,
        updatedAt: nowIso,
        updatedAtServer: FieldValue.serverTimestamp(),
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "reject_school_submitted_facts",
        entityType: "schoolFacts",
        entityId: factId,
        schoolId,
        before: { approvalStatus: data.approvalStatus ?? "pending" },
        after: {
          approvalStatus: "rejected",
          rejectionNote: cleanReason,
          source: "SCHOOL_SUBMITTED",
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      const slug =
        typeof schoolSnap.data()?.slug === "string"
          ? (schoolSnap.data()!.slug as string)
          : "";
      return { kind: "ok" as const, slug };
    });

    if (res.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Submitted fact record not found." };
    }
    if (res.kind === "invalid_source") {
      return {
        ok: false,
        code: "INVALID_STATE",
        error: "Only SCHOOL_SUBMITTED records for this school can be rejected here.",
      };
    }

    updateTag("schools");
    if (res.slug) updateTag(`school:${res.slug}`);
    revalidatePath(`/admin/schools/${schoolId}/school-submitted`);
    revalidatePath(`/admin/schools/${schoolId}/facts`);

    return { ok: true, data: { factId, approvalStatus: "rejected" } };
  } catch (err) {
    console.error("[ShalaCheck] rejectSchoolSubmittedFactsAction failed:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not reject submitted facts.",
    };
  }
}
