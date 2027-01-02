import { NextResponse } from "next/server";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import { sanitizeClaimFileName } from "@/lib/schemas/claim";
import { ALLOWED_SCHOOL_FACT_EVIDENCE_TYPES } from "@/lib/facts/school-submitted";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string; factId: string }> }
) {
  try {
    await verifyAdminSession();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Administrator session required." },
      { status: 401 }
    );
  }

  const { id: schoolId, factId } = await context.params;
  if (!isValidFirestoreDocId(schoolId) || !isValidFirestoreDocId(factId)) {
    return NextResponse.json(
      { ok: false, error: "Invalid identifier." },
      { status: 400 }
    );
  }

  if (!db) {
    return NextResponse.json(
      { ok: false, error: "Database not configured." },
      { status: 503 }
    );
  }

  try {
    const snap = await db.collection("schoolFactEvidence").doc(factId).get();
    if (!snap.exists) {
      return NextResponse.json(
        { ok: false, error: "Evidence file not found." },
        { status: 404 }
      );
    }
    const data = (snap.data() ?? {}) as Record<string, unknown>;
    if (data.schoolId !== schoolId) {
      return NextResponse.json(
        { ok: false, error: "Evidence file does not belong to this school." },
        { status: 403 }
      );
    }

    const rawMime = typeof data.mimeType === "string" ? data.mimeType : "";
    const allowed = new Set<string>(ALLOWED_SCHOOL_FACT_EVIDENCE_TYPES);
    const mimeType = allowed.has(rawMime) ? rawMime : "application/octet-stream";
    const fileName = sanitizeClaimFileName(
      typeof data.fileName === "string" ? data.fileName : "evidence"
    );
    const b64 = typeof data.contentBase64 === "string" ? data.contentBase64 : "";
    if (!b64) {
      return NextResponse.json(
        { ok: false, error: "Evidence content is missing." },
        { status: 404 }
      );
    }

    return new NextResponse(Buffer.from(b64, "base64"), {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[ShalaCheck] Failed to download school fact evidence:", err);
    return NextResponse.json(
      { ok: false, error: "Could not download evidence file." },
      { status: 500 }
    );
  }
}
