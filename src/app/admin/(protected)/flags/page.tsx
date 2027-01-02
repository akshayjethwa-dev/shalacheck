import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/firebase/admin";
import { isAdminDbConfigured } from "@/lib/data/schools";
import {
  normalizeFlagStatus,
  type DataFlagEvidenceMeta,
  type DataFlagRecord,
} from "@/lib/flags/data-flag";
import { FlagsInbox } from "@/components/admin/flags-inbox";

async function loadDataFlags(): Promise<DataFlagRecord[]> {
  if (!db) return [];

  try {
    const snap = await db
      .collection("dataFlags")
      .orderBy("createdAt", "desc")
      .limit(200)
      .get();

    return snap.docs.map((doc) => {
      const d = (doc.data() ?? {}) as Record<string, unknown>;
      const rawEv =
        d.evidence && typeof d.evidence === "object"
          ? (d.evidence as Record<string, unknown>)
          : null;
      const evidence: DataFlagEvidenceMeta | null =
        rawEv &&
        typeof rawEv.fileName === "string" &&
        typeof rawEv.mimeType === "string" &&
        typeof rawEv.sizeBytes === "number"
          ? {
              fileName: rawEv.fileName,
              mimeType: rawEv.mimeType,
              sizeBytes: rawEv.sizeBytes,
            }
          : null;

      return {
        id: doc.id,
        schoolId: typeof d.schoolId === "string" ? d.schoolId : "",
        schoolSlug: typeof d.schoolSlug === "string" ? d.schoolSlug : "",
        schoolName:
          typeof d.schoolName === "string" ? d.schoolName : undefined,
        section: typeof d.section === "string" ? d.section : "facts",
        blockRef: typeof d.blockRef === "string" ? d.blockRef : null,
        message: typeof d.message === "string" ? d.message : "",
        contact: typeof d.contact === "string" ? d.contact : null,
        contactEmail:
          typeof d.contactEmail === "string" ? d.contactEmail : null,
        evidence,
        status: normalizeFlagStatus(d.status),
        resolutionNote:
          typeof d.resolutionNote === "string" ? d.resolutionNote : null,
        resolvedBy: typeof d.resolvedBy === "string" ? d.resolvedBy : null,
        resolvedAt: typeof d.resolvedAt === "string" ? d.resolvedAt : null,
        createdAt:
          typeof d.createdAt === "string"
            ? d.createdAt
            : new Date(0).toISOString(),
      };
    });
  } catch (err) {
    console.warn("[ShalaCheck] Failed to load dataFlags:", err);
    return [];
  }
}

export default async function AdminFlagsPage() {
  const dbConfigured = isAdminDbConfigured();
  const flags = dbConfigured ? await loadDataFlags() : [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to Admin Overview</span>
        </Link>
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Data Correction Flags
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Review reader-submitted reports of incorrect or outdated facts and
            fee schedules. Verify evidence before updating school records.
          </p>
        </div>
      </div>

      {!dbConfigured ? (
        <div className="rounded-lg border border-border bg-card p-6 text-center">
          <p className="text-sm font-medium text-foreground">
            Firestore is not connected yet
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Add your Firebase Admin credentials from{" "}
            <code className="font-mono">.env.example</code> to review live data
            flag tickets.
          </p>
        </div>
      ) : (
        <FlagsInbox initialFlags={flags} />
      )}
    </div>
  );
}
