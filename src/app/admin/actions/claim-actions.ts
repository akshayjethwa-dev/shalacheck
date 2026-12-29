// src/app/admin/actions/claim-actions.ts
"use server";

import { revalidatePath, updateTag } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import { approveClaimSchema, rejectClaimSchema } from "@/lib/schemas/claim";
import {
  sendClaimApprovedEmail,
  sendClaimRejectedEmail,
} from "@/lib/claims/email";
import type { ActionResult } from "./school-actions";

export async function approveSchoolClaim(
  claimId: string
): Promise<ActionResult<{ emailSent: boolean }>> {
  const actor = await verifyAdminSession();

  const parsed = approveClaimSchema.safeParse({ claimId });
  if (!parsed.success || !isValidFirestoreDocId(parsed.data.claimId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid claim identifier." };
  }

  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }

  const firestore = db;
  const claimRef = firestore.collection("claims").doc(parsed.data.claimId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const result = await firestore.runTransaction(async (tx) => {
      const claimSnap = await tx.get(claimRef);
      if (!claimSnap.exists) return { kind: "not_found" as const };

      const claimData = (claimSnap.data() ?? {}) as Record<string, unknown>;
      if (claimData.status !== "pending") {
        return { kind: "not_pending" as const, status: String(claimData.status) };
      }

      const schoolId = String(claimData.schoolId ?? "");
      if (!isValidFirestoreDocId(schoolId)) {
        return { kind: "invalid_school" as const };
      }

      const schoolRef = firestore.collection("schools").doc(schoolId);
      const schoolSnap = await tx.get(schoolRef);
      if (!schoolSnap.exists) return { kind: "school_missing" as const };

      const schoolData = (schoolSnap.data() ?? {}) as Record<string, unknown>;
      const prevClaimStatus = String(schoolData.claimStatus ?? "unclaimed");
      const schoolSlug = String(schoolData.slug ?? claimData.schoolSlug ?? "");
      const schoolName = String(schoolData.name ?? claimData.schoolName ?? "");

      tx.update(claimRef, {
        status: "approved",
        reviewedBy: actor.uid,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      });

      tx.update(schoolRef, {
        claimStatus: "claimed",
        updatedAt: nowIso,
        updatedBy: actor.uid,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "approve_school_claim",
        entityType: "claim",
        entityId: claimRef.id,
        schoolId,
        before: {
          claimStatus: "pending",
          schoolClaimStatus: prevClaimStatus,
        },
        after: {
          claimStatus: "approved",
          schoolClaimStatus: "claimed",
          referenceId: claimData.referenceId ?? null,
          claimantEmail: claimData.email ?? null,
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      return {
        kind: "approved" as const,
        schoolSlug,
        schoolName,
        referenceId: String(claimData.referenceId ?? claimRef.id),
        claimantName: String(claimData.claimantName ?? ""),
        email: String(claimData.email ?? ""),
      };
    });

    if (result.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Claim record not found." };
    }
    if (result.kind === "not_pending") {
      return {
        ok: false,
        code: "INVALID_STATE",
        error: `Claim has already been ${result.status}.`,
      };
    }
    if (result.kind === "school_missing" || result.kind === "invalid_school") {
      return { ok: false, code: "SCHOOL_NOT_FOUND", error: "Linked school not found." };
    }

    updateTag("schools");
    if (result.schoolSlug) {
      updateTag(`school:${result.schoolSlug}`);
    }
    revalidatePath("/admin/claims");

    const emailResult = result.email
      ? await sendClaimApprovedEmail({
          to: result.email,
          claimantName: result.claimantName,
          schoolName: result.schoolName,
          referenceId: result.referenceId,
        })
      : { sent: false };

    return { ok: true, data: { emailSent: emailResult.sent } };
  } catch (err) {
    console.error("[ShalaCheck] approveSchoolClaim failed:", err);
    return { ok: false, code: "INTERNAL_ERROR", error: "Could not approve claim." };
  }
}

export async function rejectSchoolClaim(
  claimId: string,
  reason: string
): Promise<ActionResult<{ emailSent: boolean }>> {
  const actor = await verifyAdminSession();

  const parsed = rejectClaimSchema.safeParse({ claimId, reason });
  if (!parsed.success) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: parsed.error.issues[0]?.message ?? "Provide a rejection reason.",
    };
  }
  if (!isValidFirestoreDocId(parsed.data.claimId)) {
    return { ok: false, code: "INVALID_ID", error: "Invalid claim identifier." };
  }

  if (!db) {
    return {
      ok: false,
      code: "CONFIG_MISSING",
      error: "Firebase Admin credentials are not configured on the server.",
    };
  }

  const firestore = db;
  const claimRef = firestore.collection("claims").doc(parsed.data.claimId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  try {
    const result = await firestore.runTransaction(async (tx) => {
      const claimSnap = await tx.get(claimRef);
      if (!claimSnap.exists) return { kind: "not_found" as const };

      const claimData = (claimSnap.data() ?? {}) as Record<string, unknown>;
      if (claimData.status !== "pending") {
        return { kind: "not_pending" as const, status: String(claimData.status) };
      }

      tx.update(claimRef, {
        status: "rejected",
        rejectionReason: parsed.data.reason,
        reviewedBy: actor.uid,
        reviewedAt: nowIso,
        updatedAt: nowIso,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "reject_school_claim",
        entityType: "claim",
        entityId: claimRef.id,
        schoolId: String(claimData.schoolId ?? ""),
        before: { claimStatus: "pending" },
        after: {
          claimStatus: "rejected",
          rejectionReason: parsed.data.reason,
          referenceId: claimData.referenceId ?? null,
          claimantEmail: claimData.email ?? null,
        },
        timestamp: FieldValue.serverTimestamp(),
      });

      return {
        kind: "rejected" as const,
        schoolName: String(claimData.schoolName ?? ""),
        referenceId: String(claimData.referenceId ?? claimRef.id),
        claimantName: String(claimData.claimantName ?? ""),
        email: String(claimData.email ?? ""),
      };
    });

    if (result.kind === "not_found") {
      return { ok: false, code: "NOT_FOUND", error: "Claim record not found." };
    }
    if (result.kind === "not_pending") {
      return {
        ok: false,
        code: "INVALID_STATE",
        error: `Claim has already been ${result.status}.`,
      };
    }

    revalidatePath("/admin/claims");

    const emailResult = result.email
      ? await sendClaimRejectedEmail({
          to: result.email,
          claimantName: result.claimantName,
          schoolName: result.schoolName,
          referenceId: result.referenceId,
          reason: parsed.data.reason,
        })
      : { sent: false };

    return { ok: true, data: { emailSent: emailResult.sent } };
  } catch (err) {
    console.error("[ShalaCheck] rejectSchoolClaim failed:", err);
    return { ok: false, code: "INTERNAL_ERROR", error: "Could not reject claim." };
  }
}
