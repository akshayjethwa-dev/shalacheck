import { NextResponse } from "next/server";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import { ALLOWED_FLAG_EVIDENCE_TYPES } from "@/lib/flags/data-flag";
import { sanitizeClaimFileName } from "@/lib/schemas/claim";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await verifyAdminSession();
  } catch {
    return NextResponse.json(
      { ok: false, error: "Administrator session required." },
      { status: 401 }
    );
  }

  const { id } = await context.params;
  if (!isValidFirestoreDocId(id)) {
    return NextResponse.json(
      { ok: false, error: "Invalid flag ID." },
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
    const snap = await db.collection("dataFlagEvidence").doc(id).get();
    if (!snap.exists) {
      return NextResponse.json(
        { ok: false, error: "Evidence file not found." },
        { status: 404 }
      );
    }

    const data = (snap.data() ?? {}) as Record<string, unknown>;
    const rawMime = typeof data.mimeType === "string" ? data.mimeType : "";
    const allowed = new Set<string>(ALLOWED_FLAG_EVIDENCE_TYPES);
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

    const buffer = Buffer.from(b64, "base64");
    return new NextResponse(buffer, {
      status: 200,
      headers: {
        "Content-Type": mimeType,
        "Content-Disposition": `attachment; filename="${fileName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("[ShalaCheck] Failed to download flag evidence:", err);
    return NextResponse.json(
      { ok: false, error: "Could not download evidence file." },
      { status: 500 }
    );
  }
}
