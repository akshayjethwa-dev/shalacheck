import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import { sanitizeClaimFileName } from "@/lib/schemas/claim";
import { verifyDocumentMagicBytes } from "@/lib/claims/security";
import { resolvePtrFromInputs } from "@/lib/schemas/school-facts";
import {
  ALLOWED_SCHOOL_FACT_EVIDENCE_TYPES,
  MAX_SCHOOL_FACT_EVIDENCE_BYTES,
  buildSchoolSubmittedDocId,
  isSchoolClaimed,
  schoolSubmittedFactsSchema,
} from "@/lib/facts/school-submitted";
import type { SchoolFactFieldKey, SchoolFactsFields } from "@/types";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  let actor;
  try {
    actor = await verifyAdminSession();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Administrator session required." },
      { status: 401 }
    );
  }

  const { id: schoolId } = await context.params;
  if (!isValidFirestoreDocId(schoolId)) {
    return NextResponse.json(
      { ok: false, error: "Invalid school identifier." },
      { status: 400 }
    );
  }

  if (!db) {
    return NextResponse.json(
      { ok: false, error: "Database is not configured on this server." },
      { status: 503 }
    );
  }

  const schoolSnap = await db.collection("schools").doc(schoolId).get();
  if (!schoolSnap.exists) {
    return NextResponse.json(
      { ok: false, error: "School not found." },
      { status: 404 }
    );
  }
  const schoolData = (schoolSnap.data() ?? {}) as Record<string, unknown>;
  if (!isSchoolClaimed(String(schoolData.claimStatus ?? "unclaimed"))) {
    return NextResponse.json(
      {
        ok: false,
        code: "SCHOOL_UNCLAIMED",
        error: "Only claimed or verified schools can submit school-provided facts.",
      },
      { status: 400 }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Expected multipart form data." },
      { status: 400 }
    );
  }

  const rawPayload = formData.get("payload");
  if (typeof rawPayload !== "string" || rawPayload.length > 20_000) {
    return NextResponse.json(
      { ok: false, error: "Invalid facts payload." },
      { status: 400 }
    );
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawPayload);
  } catch {
    return NextResponse.json(
      { ok: false, error: "Facts payload must be valid JSON." },
      { status: 400 }
    );
  }

  const parsed = schoolSubmittedFactsSchema.safeParse(parsedJson);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error: parsed.error.issues[0]?.message ?? "Please check the submitted fact fields.",
      },
      { status: 400 }
    );
  }

  const cleanedFields: SchoolFactsFields = {};
  for (const [key, val] of Object.entries(parsed.data.fields)) {
    if (val !== undefined) {
      (cleanedFields as Record<string, unknown>)[key] = val;
    }
  }
  if (Object.keys(cleanedFields).length === 0) {
    return NextResponse.json(
      { ok: false, error: "Provide at least one fact value to submit." },
      { status: 400 }
    );
  }

  // Validate required evidence upload (PDF/PNG/JPEG/WebP <= 450 KB, magic-byte verified)
  const fileEntry = formData.get("evidence");
  if (!(fileEntry instanceof File) || fileEntry.size === 0) {
    return NextResponse.json(
      { ok: false, error: "Upload a supporting evidence file (PDF, PNG, JPG, or WebP)." },
      { status: 400 }
    );
  }
  if (fileEntry.size > MAX_SCHOOL_FACT_EVIDENCE_BYTES) {
    return NextResponse.json(
      { ok: false, error: "Evidence file must be 450 KB or smaller." },
      { status: 400 }
    );
  }
  const allowedMimes = new Set<string>(ALLOWED_SCHOOL_FACT_EVIDENCE_TYPES);
  if (!allowedMimes.has(fileEntry.type)) {
    return NextResponse.json(
      { ok: false, error: "Only PDF, PNG, JPEG, or WebP evidence files are accepted." },
      { status: 400 }
    );
  }

  const bytes = new Uint8Array(await fileEntry.arrayBuffer());
  if (!verifyDocumentMagicBytes(bytes, fileEntry.type)) {
    return NextResponse.json(
      { ok: false, error: "Uploaded file contents do not match the declared file type." },
      { status: 400 }
    );
  }

  const evidenceMeta = {
    fileName: sanitizeClaimFileName(fileEntry.name || "evidence"),
    mimeType: fileEntry.type,
    sizeBytes: bytes.byteLength,
  };
  const evidenceBase64 = Buffer.from(bytes).toString("base64");

  const ptrOutcome = resolvePtrFromInputs({
    enrolmentTotal: cleanedFields.enrolmentTotal,
    teachersTotal: cleanedFields.teachersTotal,
    suppliedPtr: cleanedFields.ptr,
  });
  if (ptrOutcome.ptr !== undefined && cleanedFields.ptr === undefined) {
    cleanedFields.ptr = ptrOutcome.ptr;
  }

  const fieldSources: Partial<Record<SchoolFactFieldKey, "SCHOOL_SUBMITTED">> = {};
  for (const key of Object.keys(cleanedFields) as SchoolFactFieldKey[]) {
    fieldSources[key] = "SCHOOL_SUBMITTED";
  }

  // Strictly isolated doc ID — NEVER overwrites UDISE+ or CBSE_DISCLOSURE records.
  const docId = buildSchoolSubmittedDocId(schoolId, parsed.data.academicYear);
  const nowIso = new Date().toISOString();

  const factDocRef = db.collection("schoolFacts").doc(docId);
  const evidenceDocRef = db.collection("schoolFactEvidence").doc(docId);
  const auditRef = db.collection("auditLog").doc();

  try {
    await db.runTransaction(async (tx) => {
      const existingSnap = await tx.get(factDocRef);
      const prevVersion =
        existingSnap.exists && typeof existingSnap.data()?.version === "number"
          ? (existingSnap.data()!.version as number)
          : 0;

      tx.set(factDocRef, {
        schoolId,
        academicYear: parsed.data.academicYear,
        source: "SCHOOL_SUBMITTED",
        ...(parsed.data.sourceUrl ? { sourceUrl: parsed.data.sourceUrl } : {}),
        retrievedAt: nowIso,
        fields: cleanedFields,
        fieldSources,
        ...(ptrOutcome.flagged
          ? { ptrFlagged: true, ptrFlagReason: ptrOutcome.reason }
          : {}),
        approvalStatus: "pending",
        evidenceMeta,
        submittedBy: actor.email ?? actor.uid,
        ...(parsed.data.submittedNote
          ? { submittedNote: parsed.data.submittedNote }
          : {}),
        version: prevVersion + 1,
        updatedAt: nowIso,
        updatedAtServer: FieldValue.serverTimestamp(),
      });

      tx.set(evidenceDocRef, {
        factId: docId,
        schoolId,
        fileName: evidenceMeta.fileName,
        mimeType: evidenceMeta.mimeType,
        sizeBytes: evidenceMeta.sizeBytes,
        contentBase64: evidenceBase64,
        uploadedBy: actor.uid,
        createdAt: nowIso,
      });

      tx.set(auditRef, {
        actorUid: actor.uid,
        actorEmail: actor.email ?? null,
        action: "submit_school_facts_for_approval",
        entityType: "schoolFacts",
        entityId: docId,
        schoolId,
        before: existingSnap.exists
          ? { approvalStatus: existingSnap.data()?.approvalStatus ?? null }
          : null,
        after: {
          source: "SCHOOL_SUBMITTED",
          academicYear: parsed.data.academicYear,
          approvalStatus: "pending",
          fieldCount: Object.keys(cleanedFields).length,
          evidenceFileName: evidenceMeta.fileName,
        },
        timestamp: FieldValue.serverTimestamp(),
      });
    });

    revalidatePath(`/admin/schools/${schoolId}/school-submitted`);
    revalidatePath(`/admin/schools/${schoolId}/facts`);

    return NextResponse.json(
      { ok: true, id: docId, approvalStatus: "pending" },
      { status: 201 }
    );
  } catch (err) {
    console.error("[ShalaCheck] Failed to save school-submitted facts:", err);
    return NextResponse.json(
      { ok: false, error: "Could not save submission right now." },
      { status: 500 }
    );
  }
}
