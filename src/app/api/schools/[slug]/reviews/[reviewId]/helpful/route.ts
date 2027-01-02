import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { FieldValue } from "firebase-admin/firestore";
import { isValidSameOriginRequest } from "@/lib/auth/constants";
import { db } from "@/lib/firebase/admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import { REVIEWER_SESSION_COOKIE } from "@/lib/reviewer/constants";
import { verifyReviewerSessionToken } from "@/lib/reviewer/session";

/**
 * POST /api/schools/[slug]/reviews/[reviewId]/helpful
 * Records one helpful vote per verified reviewer account per published review.
 * No downvote exists in v1.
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

  const cookieStore = await cookies();
  const token = cookieStore.get(REVIEWER_SESSION_COOKIE)?.value;
  const reviewer = await verifyReviewerSessionToken(token);

  if (!reviewer) {
    return NextResponse.json(
      {
        ok: false,
        code: "UNAUTHENTICATED",
        error: "Verify your phone number on /write-review to mark reviews as helpful.",
      },
      { status: 401 }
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

  if (!db) {
    return NextResponse.json(
      { ok: false, code: "CONFIG_MISSING", error: "Database is not configured." },
      { status: 503 }
    );
  }

  const firestore = db;
  const reviewRef = firestore.collection("schoolReviews").doc(reviewId);
  const voteDocId = `${reviewId}_${reviewer.reviewerId}`;
  const voteRef = firestore.collection("reviewHelpfulVotes").doc(voteDocId);

  const txResult = await firestore.runTransaction(async (tx) => {
    const [reviewSnap, voteSnap] = await Promise.all([
      tx.get(reviewRef),
      tx.get(voteRef),
    ]);

    if (!reviewSnap.exists) return { kind: "not_found" as const };
    const reviewData = (reviewSnap.data() ?? {}) as Record<string, unknown>;
    if (
      String(reviewData.schoolSlug ?? "") !== schoolSlug ||
      reviewData.status !== "verified"
    ) {
      return { kind: "not_published" as const };
    }

    const currentCount =
      typeof reviewData.helpfulCount === "number" &&
      Number.isFinite(reviewData.helpfulCount) &&
      reviewData.helpfulCount > 0
        ? Math.floor(reviewData.helpfulCount)
        : 0;

    if (voteSnap.exists) {
      return {
        kind: "already_voted" as const,
        helpfulCount: currentCount,
      };
    }

    tx.create(voteRef, {
      reviewId,
      schoolSlug,
      reviewerId: reviewer.reviewerId,
      createdAt: new Date().toISOString(),
      createdAtServer: FieldValue.serverTimestamp(),
    });

    tx.update(reviewRef, {
      helpfulCount: FieldValue.increment(1),
    });

    return {
      kind: "voted" as const,
      helpfulCount: currentCount + 1,
    };
  });

  if (txResult.kind === "not_found" || txResult.kind === "not_published") {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "Published review not found." },
      { status: 404 }
    );
  }

  if (txResult.kind === "voted") {
    revalidateTag(`school:${schoolSlug}`, "max");
  }

  return NextResponse.json(
    {
      ok: true,
      helpfulCount: txResult.helpfulCount,
      alreadyVoted: txResult.kind === "already_voted",
    },
    { status: 200 }
  );
}
