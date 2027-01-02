// src/app/api/reviews/submit/route.ts
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";
import { z } from "zod";
import { db } from "@/lib/firebase/admin";
import { REVIEWER_SESSION_COOKIE } from "@/lib/reviewer/constants";
import { verifyReviewerSessionToken } from "@/lib/reviewer/session";

// Minimal validation — the WriteReviewFlow submits whatever shape it owns.
// Extra fields are allowed through so we do not silently drop data. Tighten
// this once the flow's payload is final.
const SubmitReviewSchema = z
  .object({
    schoolId: z.string().min(1),
    schoolSlug: z.string().min(1).regex(/^[a-z0-9-]+$/),
  })
  .passthrough();

export async function POST(req: NextRequest) {
  // 1. Read the reviewer session cookie
  const cookieValue = req.cookies.get(REVIEWER_SESSION_COOKIE)?.value;
  if (!cookieValue) {
    return NextResponse.json(
      { error: "Not verified. Please complete phone verification." },
      { status: 401 }
    );
  }

  // 2. Verify the session token (same call page.tsx makes)
  let session;
  try {
    session = await verifyReviewerSessionToken(cookieValue);
  } catch {
    session = null;
  }
  if (!session) {
    return NextResponse.json(
      { error: "Session expired. Please verify your phone again." },
      { status: 401 }
    );
  }

  // 3. Validate the payload
  let body: z.infer<typeof SubmitReviewSchema>;
  try {
    body = SubmitReviewSchema.parse(await req.json());
  } catch {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }

  // 4. Verify the school exists, is published, and the slug matches
  const schoolRef = db.collection("schools").doc(body.schoolId);
  const schoolSnap = await schoolRef.get();
  if (!schoolSnap.exists) {
    return NextResponse.json({ error: "School not found" }, { status: 404 });
  }
  const schoolData = schoolSnap.data()!;
  if (schoolData.status !== "published") {
    return NextResponse.json({ error: "School not published" }, { status: 404 });
  }
  if (schoolData.slug !== body.schoolSlug) {
    return NextResponse.json(
      { error: "School slug mismatch" },
      { status: 400 }
    );
  }

  // 5. One review per reviewer per school — composite doc ID enforces it at
  //    the database level. An edit writes to the same doc.
  const reviewId = `${session.reviewerId}_${body.schoolId}`;
  const reviewRef = db.collection("schoolReviews").doc(reviewId);

  // 6. Detect edit vs new
  const existing = await reviewRef.get();
  const isEdit = existing.exists;

  // 7. Write as pending — moderation gate. The public read rule only allows
  //    status == 'published', so pending reviews are invisible to the site.
  await reviewRef.set(
    {
      ...body,
      authorUid: session.reviewerId,
      submitterPhoneHash: session.submitterPhoneHash,
      status: "pending",
      ...(isEdit
        ? { editedAt: FieldValue.serverTimestamp() }
        : { submittedAt: FieldValue.serverTimestamp() }),
      updatedAt: FieldValue.serverTimestamp(),
    },
    { merge: true }
  );

  // 8. Audit log — Admin SDK bypasses rules, so this works even though
  //    auditLog has `allow create: if false` for clients.
  await db.collection("auditLog").add({
    actorType: "reviewer",
    actorId: session.reviewerId,
    action: isEdit ? "review_edit" : "review_submit",
    entityType: "schoolReview",
    entityId: reviewId,
    schoolId: body.schoolId,
    timestamp: FieldValue.serverTimestamp(),
  });

  return NextResponse.json({ ok: true, reviewId, isEdit });
}