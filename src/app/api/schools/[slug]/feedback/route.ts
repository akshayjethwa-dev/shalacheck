import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { recordAnalyticsEvent } from "@/lib/analytics/server";
import { z } from "zod";
import { db } from "@/lib/firebase/admin";
import { consumeRateLimit } from "@/lib/rate-limit/firestore-rate-limit";
import {
  extractRequestIp,
  hashClientIp,
  verifyDocumentMagicBytes,
} from "@/lib/claims/security";
import { sanitizeClaimFileName } from "@/lib/schemas/claim";
import {
  ALLOWED_FLAG_EVIDENCE_TYPES,
  FLAG_DAILY_RATE_LIMIT,
  FLAG_DAILY_WINDOW_MS,
  MAX_FLAG_EVIDENCE_BYTES,
  type DataFlagEvidenceMeta,
} from "@/lib/flags/data-flag";

const feedbackSchema = z.object({
  kind: z.enum(["flag", "review"]),
  section: z.enum([
    "overview",
    "fees",
    "facts",
    "parent-experience",
    "compare",
  ]),
  blockRef: z.string().trim().max(160).optional().or(z.literal("")),
  message: z
    .string()
    .trim()
    .min(10, "Please share at least 10 characters of detail.")
    .max(1500, "Please keep your message under 1,500 characters."),
  contactEmail: z
    .string()
    .trim()
    .email("Enter a valid email address or leave this blank.")
    .optional()
    .or(z.literal("")),
  contact: z
    .string()
    .trim()
    .max(120, "Contact info must be 120 characters or fewer.")
    .optional()
    .or(z.literal("")),
});

export async function POST(
  request: Request,
  context: { params: Promise<{ slug: string }> }
) {
  const { slug } = await context.params;
  if (!slug || !/^[a-z0-9-]+$/.test(slug)) {
    return NextResponse.json(
      { ok: false, error: "Invalid school identifier." },
      { status: 400 }
    );
  }

  const contentType = request.headers.get("content-type") ?? "";
  let rawFields: Record<string, unknown>;
  let evidenceFile: File | null = null;

  if (contentType.includes("multipart/form-data")) {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        { ok: false, error: "Could not read uploaded form data." },
        { status: 400 }
      );
    }

    rawFields = {
      kind: String(formData.get("kind") ?? "flag"),
      section: String(formData.get("section") ?? "facts"),
      blockRef: String(formData.get("blockRef") ?? ""),
      message: String(formData.get("message") ?? ""),
      contactEmail: String(formData.get("contactEmail") ?? ""),
      contact: String(formData.get("contact") ?? ""),
    };

    const maybeFile = formData.get("evidence");
    if (maybeFile instanceof File && maybeFile.size > 0) {
      evidenceFile = maybeFile;
    }
  } else {
    try {
      rawFields = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json(
        { ok: false, error: "Invalid request payload." },
        { status: 400 }
      );
    }
  }

  const parsed = feedbackSchema.safeParse(rawFields);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        error:
          parsed.error.issues[0]?.message ?? "Please check the form details.",
      },
      { status: 400 }
    );
  }

  // Validate optional evidence file strictly (type + size + magic bytes)
  let evidenceMeta: DataFlagEvidenceMeta | null = null;
  let evidenceBase64: string | null = null;
  if (evidenceFile && parsed.data.kind === "flag") {
    if (evidenceFile.size > MAX_FLAG_EVIDENCE_BYTES) {
      return NextResponse.json(
        {
          ok: false,
          error: "Evidence file must be 450 KB or smaller (PDF, PNG, JPG, or WebP).",
        },
        { status: 400 }
      );
    }
    const allowedSet = new Set<string>(ALLOWED_FLAG_EVIDENCE_TYPES);
    if (!allowedSet.has(evidenceFile.type)) {
      return NextResponse.json(
        {
          ok: false,
          error: "Only PDF, PNG, JPEG, or WebP evidence files are accepted.",
        },
        { status: 400 }
      );
    }
    const arrayBuf = await evidenceFile.arrayBuffer();
    const buffer = Buffer.from(arrayBuf);
    const bytesOk = verifyDocumentMagicBytes(buffer, evidenceFile.type);
    if (!bytesOk) {
      return NextResponse.json(
        {
          ok: false,
          error: "Uploaded file contents do not match the declared file type.",
        },
        { status: 400 }
      );
    }

    evidenceMeta = {
      fileName: sanitizeClaimFileName(evidenceFile.name || "evidence"),
      mimeType: evidenceFile.type,
      sizeBytes: evidenceFile.size,
    };
    evidenceBase64 = buffer.toString("base64");
  }

  // Enforce strict rate limiting:
  // - Data flags: 5 per day per IP (per S12.3 AC)
  // - Reviews: 10 per hour per IP
  const ip = extractRequestIp(request.headers);
  const ipHash = hashClientIp(ip);
  const isFlag = parsed.data.kind === "flag";
  const limit = await consumeRateLimit({
    key: isFlag ? `data_flag_daily_${ipHash}` : `school_feedback_${ipHash}`,
    maxRequests: isFlag ? FLAG_DAILY_RATE_LIMIT : 10,
    windowMs: isFlag ? FLAG_DAILY_WINDOW_MS : 60 * 60 * 1000,
  });

  if (!limit.allowed) {
    const retryAfterSec = Math.max(
      1,
      Math.ceil((limit.retryAfterMs ?? 60_000) / 1000)
    );
    return NextResponse.json(
      {
        ok: false,
        error: isFlag
          ? "Daily limit reached (5 data flags per day per network). Please try again tomorrow."
          : "Too many submissions from this network. Please try again later.",
      },
      {
        status: 429,
        headers: { "Retry-After": String(retryAfterSec) },
      }
    );
  }

  if (!db) {
    return NextResponse.json(
      {
        ok: false,
        code: "CONFIG_MISSING",
        error:
          "Live submissions are not connected yet because Firebase Admin credentials are not configured on this server.",
      },
      { status: 503 }
    );
  }

  try {
    const schoolSnap = await db
      .collection("schools")
      .where("slug", "==", slug)
      .where("status", "==", "published")
      .limit(1)
      .get();

    if (schoolSnap.empty) {
      return NextResponse.json(
        { ok: false, error: "Published school not found." },
        { status: 404 }
      );
    }

    const schoolDoc = schoolSnap.docs[0]!;
    const schoolData = (schoolDoc.data() ?? {}) as Record<string, unknown>;
    const schoolName =
      typeof schoolData.name === "string" ? schoolData.name : slug;

    const collectionName =
      parsed.data.kind === "review" ? "parentReviewDrafts" : "dataFlags";
    const ref = db.collection(collectionName).doc();
    const nowIso = new Date().toISOString();

    // Flag submissions ONLY create a moderation ticket — never mutate public school data.
    await ref.set({
      id: ref.id,
      schoolId: schoolDoc.id,
      schoolSlug: slug,
      schoolName,
      kind: parsed.data.kind,
      section: parsed.data.section,
      blockRef: parsed.data.blockRef || null,
      message: parsed.data.message,
      contact: parsed.data.contact || parsed.data.contactEmail || null,
      contactEmail: parsed.data.contactEmail || null,
      evidence: evidenceMeta,
      status: isFlag ? "open" : "pending",
      submitterIpHash: ipHash,
      createdAt: nowIso,
      createdAtServer: FieldValue.serverTimestamp(),
    });

    if (isFlag && evidenceMeta && evidenceBase64) {
      await db.collection("dataFlagEvidence").doc(ref.id).set({
        flagId: ref.id,
        fileName: evidenceMeta.fileName,
        mimeType: evidenceMeta.mimeType,
        sizeBytes: evidenceMeta.sizeBytes,
        contentBase64: evidenceBase64,
        createdAt: nowIso,
        createdAtServer: FieldValue.serverTimestamp(),
      });
    }

    if (isFlag) {
      const normalizedSection =
        parsed.data.section === "overview" ||
        parsed.data.section === "fees" ||
        parsed.data.section === "facts" ||
        parsed.data.section === "parent-experience" ||
        parsed.data.section === "compare"
          ? parsed.data.section
          : "other";
      await recordAnalyticsEvent({
        name: "flag_incorrect",
        props: {
          schoolSlug: slug,
          section: normalizedSection,
          hasEvidence: Boolean(evidenceMeta),
        },
        eventId: `flag:${ref.id}`,
        source: "server",
      });
    }

    return NextResponse.json({ ok: true, id: ref.id }, { status: 201 });
  } catch (err) {
    console.error("[ShalaCheck] Failed to record school feedback:", err);
    return NextResponse.json(
      { ok: false, error: "Could not save your submission right now." },
      { status: 500 }
    );
  }
}
