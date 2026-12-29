// src/app/api/claims/route.ts
import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import {
  MAX_INLINE_FIRESTORE_ATTACHMENT_BYTES,
  claimSubmissionSchema,
  doesEmailMatchSchoolDomain,
  extractEmailDomain,
  extractSchoolKnownDomain,
  sanitizeClaimFileName,
  validateClaimDocumentMeta,
} from "@/lib/schemas/claim";
import {
  checkAndConsumeClaimRateLimit,
  extractRequestIp,
  generateClaimReferenceId,
  hashClientIp,
  verifyDocumentMagicBytes,
  verifyRecaptchaV3,
} from "@/lib/claims/security";
import { sendClaimConfirmationEmail } from "@/lib/claims/email";
import type { SchoolClaimDocumentMeta } from "@/types";

export async function POST(req: Request) {
  const clientIp = extractRequestIp(req.headers);
  const ipHash = hashClientIp(clientIp);

  // 1. Rate limit: 5 submissions per hour per IP
  const limit = await checkAndConsumeClaimRateLimit(ipHash);
  if (!limit.allowed) {
    return NextResponse.json(
      {
        ok: false,
        code: "RATE_LIMITED",
        error: "Too many claim submissions from this network. Please try again later.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(limit.retryAfterSeconds) },
      }
    );
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    return NextResponse.json(
      { ok: false, code: "BAD_REQUEST", error: "Expected multipart form data." },
      { status: 400 }
    );
  }

  const parsed = claimSubmissionSchema.safeParse({
    schoolSlug: String(formData.get("schoolSlug") ?? ""),
    claimantName: String(formData.get("claimantName") ?? ""),
    role: String(formData.get("role") ?? ""),
    email: String(formData.get("email") ?? ""),
    recaptchaToken: String(formData.get("recaptchaToken") ?? "") || undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error: parsed.error.issues[0]?.message ?? "Please check the claim form fields.",
        fieldErrors: parsed.error.flatten().fieldErrors,
      },
      { status: 400 }
    );
  }

  // 2. reCAPTCHA v3 check (enforced when RECAPTCHA_SECRET_KEY is configured)
  const recaptcha = await verifyRecaptchaV3(
    parsed.data.recaptchaToken,
    "submit_claim",
    0.5
  );
  if (!recaptcha.ok) {
    return NextResponse.json(
      {
        ok: false,
        code: "RECAPTCHA_FAILED",
        error: recaptcha.error ?? "Security verification failed.",
      },
      { status: 400 }
    );
  }

  if (!db) {
    return NextResponse.json(
      {
        ok: false,
        code: "CONFIG_MISSING",
        error:
          "Database is not configured on this server yet. Configure Firebase Admin credentials to accept live claim submissions.",
      },
      { status: 503 }
    );
  }

  // 3. Look up published school by slug
  const schoolSnap = await db
    .collection("schools")
    .where("slug", "==", parsed.data.schoolSlug)
    .where("status", "==", "published")
    .limit(1)
    .get();

  if (schoolSnap.empty) {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "Published school not found." },
      { status: 404 }
    );
  }

  const schoolDoc = schoolSnap.docs[0]!;
  const schoolData = schoolDoc.data() as Record<string, unknown>;
  const claimStatus =
    typeof schoolData.claimStatus === "string"
      ? schoolData.claimStatus
      : "unclaimed";

  if (claimStatus !== "unclaimed") {
    return NextResponse.json(
      {
        ok: false,
        code: "ALREADY_CLAIMED",
        error: "This school profile has already been claimed.",
      },
      { status: 409 }
    );
  }

  const schoolName = String(schoolData.name ?? "");
  const infraRaw =
    schoolData.infrastructure && typeof schoolData.infrastructure === "object"
      ? (schoolData.infrastructure as { disclosureUrl?: string; udiseUrl?: string })
      : {};
  const schoolKnownDomain = extractSchoolKnownDomain({
    infrastructure: {
      disclosureUrl:
        typeof infraRaw.disclosureUrl === "string"
          ? infraRaw.disclosureUrl
          : undefined,
      udiseUrl:
        typeof infraRaw.udiseUrl === "string" ? infraRaw.udiseUrl : undefined,
      facilities: [],
    },
  });

  const emailDomain = extractEmailDomain(parsed.data.email);
  const domainMatch = doesEmailMatchSchoolDomain(
    parsed.data.email,
    schoolKnownDomain
  );
  const requiresManualReview = !domainMatch;

  // 4. Validate optional/required verification document
  const fileEntry = formData.get("document");
  const hasFile =
    fileEntry instanceof File && fileEntry.size > 0 && fileEntry.name.length > 0;

  if (requiresManualReview && !hasFile) {
    return NextResponse.json(
      {
        ok: false,
        code: "DOCUMENT_REQUIRED",
        error: schoolKnownDomain
          ? `Your email domain (@${emailDomain}) does not match @${schoolKnownDomain}. Upload an official authorization document for manual review.`
          : "We do not have an official domain on file for this school. Upload an official authorization document for manual review.",
      },
      { status: 400 }
    );
  }

  let documentMeta: SchoolClaimDocumentMeta | null = null;
  let inlineAttachmentBase64: string | null = null;

  if (hasFile) {
    const file = fileEntry as File;
    const safeFileName = sanitizeClaimFileName(file.name);
    const metaError = validateClaimDocumentMeta(
      safeFileName,
      file.type,
      file.size
    );
    if (metaError) {
      return NextResponse.json(
        { ok: false, code: "INVALID_DOCUMENT", error: metaError },
        { status: 400 }
      );
    }

    const bytes = new Uint8Array(await file.arrayBuffer());
    if (!verifyDocumentMagicBytes(bytes, file.type)) {
      return NextResponse.json(
        {
          ok: false,
          code: "INVALID_DOCUMENT",
          error:
            "Uploaded file content does not match its declared PDF or image format.",
        },
        { status: 400 }
      );
    }

    const canStoreInline = file.size <= MAX_INLINE_FIRESTORE_ATTACHMENT_BYTES;
    documentMeta = {
      fileName: safeFileName,
      mimeType: file.type,
      sizeBytes: file.size,
      storedInline: canStoreInline,
    };

    if (canStoreInline) {
      inlineAttachmentBase64 = Buffer.from(bytes).toString("base64");
    }
  }

  // 5. Persist claim record (and optional inline attachment) in Firestore
  const referenceId = generateClaimReferenceId();
  const nowIso = new Date().toISOString();
  const claimRef = db.collection("claims").doc();

  const claimPayload = {
    id: claimRef.id,
    referenceId,
    schoolId: schoolDoc.id,
    schoolName,
    schoolSlug: parsed.data.schoolSlug,
    claimantName: parsed.data.claimantName,
    role: parsed.data.role,
    email: parsed.data.email.toLowerCase(),
    emailDomain,
    schoolKnownDomain,
    domainMatch,
    requiresManualReview,
    document: documentMeta,
    status: "pending" as const,
    rejectionReason: null,
    reviewedBy: null,
    reviewedAt: null,
    submitterIpHash: ipHash,
    createdAt: nowIso,
    updatedAt: nowIso,
    createdAtServer: FieldValue.serverTimestamp(),
  };

  try {
    const batch = db.batch();
    batch.set(claimRef, claimPayload);
    if (inlineAttachmentBase64 && documentMeta) {
      const attachmentRef = db.collection("claimAttachments").doc(claimRef.id);
      batch.set(attachmentRef, {
        claimId: claimRef.id,
        fileName: documentMeta.fileName,
        mimeType: documentMeta.mimeType,
        sizeBytes: documentMeta.sizeBytes,
        dataBase64: inlineAttachmentBase64,
        createdAt: nowIso,
      });
    }
    await batch.commit();
  } catch (err) {
    console.error("[ShalaCheck] Failed to persist school claim:", err);
    return NextResponse.json(
      { ok: false, code: "INTERNAL_ERROR", error: "Could not submit claim right now." },
      { status: 500 }
    );
  }

  // 6. Send confirmation email with reference ID
  const emailResult = await sendClaimConfirmationEmail({
    to: parsed.data.email,
    claimantName: parsed.data.claimantName,
    schoolName,
    referenceId,
    requiresManualReview,
  });

  return NextResponse.json(
    {
      ok: true,
      id: claimRef.id,
      referenceId,
      requiresManualReview,
      emailSent: emailResult.sent,
    },
    { status: 201 }
  );
}
