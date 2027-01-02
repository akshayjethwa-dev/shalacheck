"use server";

import { revalidatePath } from "next/cache";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import type { ActionResult } from "./school-actions";
import type { DataFlagStatus } from "@/lib/flags/data-flag";

const updateFlagSchema = z.object({
  flagId: z.string().trim().min(1).max(128),
  status: z.enum(["open", "resolved", "dismissed"]),
  resolutionNote: z.string().trim().max(1000).optional(),
});

export async function updateDataFlagStatusAction(raw: {
  flagId: string;
  status: DataFlagStatus;
  resolutionNote?: string;
}): Promise<ActionResult<{ flagId: string; status: DataFlagStatus; resolvedAt: string | null }>> {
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

  const parsed = updateFlagSchema.safeParse(raw);
  if (!parsed.success || !isValidFirestoreDocId(parsed.data.flagId)) {
    return {
      ok: false,
      code: "VALIDATION_ERROR",
      error: "Invalid flag update request.",
    };
  }

  const nowIso = new Date().toISOString();
  const flagRef = db.collection("dataFlags").doc(parsed.data.flagId);

  try {
    await db.runTransaction(async (tx) => {
      const snap = await tx.get(flagRef);
      if (!snap.exists) {
        throw new Error("FLAG_NOT_FOUND");
      }
      const data = (snap.data() ?? {}) as Record<string, unknown>;
      const resolvedAt = parsed.data.status === "open" ? null : nowIso;

      tx.update(flagRef, {
        status: parsed.data.status,
        resolutionNote: parsed.data.resolutionNote?.trim() || null,
        resolvedBy: parsed.data.status === "open" ? null : session.uid,
        resolvedAt,
        updatedAt: nowIso,
        serverUpdatedAt: FieldValue.serverTimestamp(),
      });

      // Only updates the ticket status and writes auditLog — never directly edits school data.
      tx.set(db!.collection("auditLog").doc(), {
        action: `data_flag_${parsed.data.status}`,
        entityType: "dataFlag",
        entityId: parsed.data.flagId,
        schoolId: typeof data.schoolId === "string" ? data.schoolId : null,
        resolutionNote: parsed.data.resolutionNote?.trim() || null,
        actorUid: session.uid,
        actorEmail: session.email ?? null,
        createdAt: nowIso,
        serverCreatedAt: FieldValue.serverTimestamp(),
      });
    });

    revalidatePath("/admin/flags");
    return {
      ok: true,
      data: {
        flagId: parsed.data.flagId,
        status: parsed.data.status,
        resolvedAt: parsed.data.status === "open" ? null : nowIso,
      },
    };
  } catch (err) {
    if (err instanceof Error && err.message === "FLAG_NOT_FOUND") {
      return {
        ok: false,
        code: "NOT_FOUND",
        error: "Data flag ticket not found.",
      };
    }
    console.error("[ShalaCheck] Failed to update data flag:", err);
    return {
      ok: false,
      code: "INTERNAL_ERROR",
      error: "Could not update flag ticket right now.",
    };
  }
}
