import { NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { isValidSameOriginRequest } from "@/lib/auth/constants";
import { db } from "@/lib/firebase/admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import { schoolFlagTicketSchema } from "@/lib/reviews/school-response";

/**
 * POST /api/schools/[slug]/reviews/[reviewId]/flag
 * Creates a moderation ticket ONLY. Under ShalaCheck's no-pay-to-delete policy,
 * this endpoint NEVER deletes, hides, or changes the status of any review.
 */
export async function POST(
  req: Request,
  context: { params: Promise<{ slug: string; reviewId: string }> }
) {
  if (!isValidSameOriginRequest(req.headers)) {
    return NextResponse.json(
      { ok: false, code: "FORBIDDEN", error: "Invalid request origin." },
      { status: 403 }
    );
  }

  const { slug, reviewId } = await context.params;
  const schoolSlug = slug.trim().toLowerCase();
  if (!/^[a-z0-9-]+$/.test(schoolSlug) || !isValidFirestoreDocId(reviewId)) {
    return NextResponse.json(
      { ok: false, code: "VALIDATION_ERROR", error: "Invalid school or review identifier." },
      { status: 400 }
    );
  }

  let rawBody: unknown;
  try {
    rawBody = await req.json();
  } catch {
    return NextResponse.json(
      { ok: false, code: "BAD_REQUEST", error: "Invalid JSON payload." },
      { status: 400 }
    );
  }

  const parsed = schoolFlagTicketSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error:
          parsed.error.issues[0]?.message ?? "Please complete the flag form.",
      },
      { status: 400 }
    );
  }

  if (!db) {
    return NextResponse.json(
      {
        ok: false,
        code: "CONFIG_MISSING",
        error: "Database is not configured right now.",
      },
      { status: 503 }
    );
  }

  // Read-only lookup on the review to confirm it exists for this school.
  const reviewSnap = await db.collection("schoolReviews").doc(reviewId).get();
  if (!reviewSnap.exists) {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "Review not found." },
      { status: 404 }
    );
  }

  const reviewData = (reviewSnap.data() ?? {}) as Record<string, unknown>;
  if (
    String(reviewData.schoolSlug ?? "") !== schoolSlug ||
    reviewData.status === "deleted"
  ) {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "Review not found for this school." },
      { status: 404 }
    );
  }

  const nowIso = new Date().toISOString();
  const ticketRef = db.collection("moderationTickets").doc();

  await ticketRef.set({
    schoolId: String(reviewData.schoolId ?? ""),
    schoolSlug,
    schoolName: String(reviewData.schoolName ?? ""),
    reviewId,
    reasonCategory: parsed.data.reasonCategory,
    details: parsed.data.details,
    reporterRole: parsed.data.reporterRole,
    status: "open",
    createdAt: nowIso,
    createdAtServer: FieldValue.serverTimestamp(),
  });

  await db.collection("auditLog").add({
    actorUid: "public:flag-ticket",
    actorEmail: null,
    action: "create_review_moderation_ticket",
    entityType: "moderationTicket",
    entityId: ticketRef.id,
    schoolId: String(reviewData.schoolId ?? ""),
    before: null,
    after: {
      reviewId,
      reasonCategory: parsed.data.reasonCategory,
      reporterRole: parsed.data.reporterRole,
      ticketStatus: "open",
      reviewStatusChanged: false,
    },
    timestamp: FieldValue.serverTimestamp(),
  });

  return NextResponse.json(
    {
      ok: true,
      ticketId: ticketRef.id,
      status: "open",
      message:
        "Moderation ticket submitted for independent human review. Flagging never deletes or hides a review automatically.",
    },
    { status: 201 }
  );
}
