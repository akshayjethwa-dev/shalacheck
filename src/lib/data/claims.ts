// src/lib/data/claims.ts
import "server-only";
import { db } from "@/lib/firebase/admin";
import type { SchoolClaim } from "@/types";

function toIso(value: unknown): string {
  if (typeof value === "string" && value.trim()) return value;
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof (value as { toDate?: unknown }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  return new Date(0).toISOString();
}

function normalizeClaimDoc(
  id: string,
  data: Record<string, unknown>
): SchoolClaim {
  const docMetaRaw =
    data.document && typeof data.document === "object"
      ? (data.document as Record<string, unknown>)
      : null;

  return {
    id,
    referenceId: String(data.referenceId ?? id.slice(0, 8).toUpperCase()),
    schoolId: String(data.schoolId ?? ""),
    schoolName: String(data.schoolName ?? ""),
    schoolSlug: String(data.schoolSlug ?? ""),
    claimantName: String(data.claimantName ?? ""),
    role: String(data.role ?? ""),
    email: String(data.email ?? ""),
    emailDomain: String(data.emailDomain ?? ""),
    schoolKnownDomain:
      typeof data.schoolKnownDomain === "string" ? data.schoolKnownDomain : null,
    domainMatch: Boolean(data.domainMatch),
    requiresManualReview: Boolean(data.requiresManualReview),
    document: docMetaRaw
      ? {
          fileName: String(docMetaRaw.fileName ?? "document"),
          mimeType: String(docMetaRaw.mimeType ?? "application/octet-stream"),
          sizeBytes:
            typeof docMetaRaw.sizeBytes === "number" ? docMetaRaw.sizeBytes : 0,
          storedInline: Boolean(docMetaRaw.storedInline),
        }
      : null,
    status:
      data.status === "approved" || data.status === "rejected"
        ? data.status
        : "pending",
    rejectionReason:
      typeof data.rejectionReason === "string" ? data.rejectionReason : null,
    reviewedBy: typeof data.reviewedBy === "string" ? data.reviewedBy : null,
    reviewedAt: typeof data.reviewedAt === "string" ? data.reviewedAt : null,
    createdAt: toIso(data.createdAt),
    updatedAt: toIso(data.updatedAt ?? data.createdAt),
  };
}

export async function getAllClaimsForAdmin(): Promise<SchoolClaim[]> {
  if (!db) return [];

  try {
    const snap = await db
      .collection("claims")
      .orderBy("createdAt", "desc")
      .limit(200)
      .get();

    return snap.docs.map((doc) =>
      normalizeClaimDoc(doc.id, (doc.data() ?? {}) as Record<string, unknown>)
    );
  } catch (err) {
    console.warn("[ShalaCheck] Failed to fetch claims inbox:", err);
    return [];
  }
}

export async function getPendingClaimsCount(): Promise<number> {
  if (!db) return 0;

  try {
    const snap = await db
      .collection("claims")
      .where("status", "==", "pending")
      .count()
      .get();
    return snap.data().count;
  } catch {
    return 0;
  }
}
