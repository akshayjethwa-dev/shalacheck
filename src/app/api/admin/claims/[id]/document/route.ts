// src/app/api/admin/claims/[id]/document/route.ts
import { NextResponse } from "next/server";
import { db } from "@/lib/firebase/admin";
import { verifyAdminSession } from "@/lib/auth/verify-admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import { sanitizeClaimFileName } from "@/lib/schemas/claim";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    await verifyAdminSession();
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  if (!db || !isValidFirestoreDocId(id)) {
    return NextResponse.json({ error: "Document not found" }, { status: 404 });
  }

  const snap = await db.collection("claimAttachments").doc(id).get();
  if (!snap.exists) {
    return NextResponse.json({ error: "Attachment not stored inline" }, { status: 404 });
  }

  const data = snap.data() as {
    fileName?: string;
    mimeType?: string;
    dataBase64?: string;
  };
  if (!data.dataBase64 || !data.mimeType) {
    return NextResponse.json({ error: "Corrupted attachment" }, { status: 404 });
  }

  const safeName = sanitizeClaimFileName(data.fileName ?? "claim-document");
  const buffer = Buffer.from(data.dataBase64, "base64");

  return new NextResponse(buffer, {
    status: 200,
    headers: {
      "Content-Type": data.mimeType,
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "no-store",
    },
  });
}
