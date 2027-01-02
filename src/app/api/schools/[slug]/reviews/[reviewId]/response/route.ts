import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { cookies } from "next/headers";
import { getAuth } from "firebase-admin/auth";
import { FieldValue } from "firebase-admin/firestore";
import {
  ADMIN_SESSION_COOKIE,
  isValidSameOriginRequest,
} from "@/lib/auth/constants";
import { adminApp, db } from "@/lib/firebase/admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import {
  schoolResponseSchema,
  validateSchoolResponseText,
} from "@/lib/reviews/school-response";

async function verifyResponderAuthority(
  schoolId: string
): Promise<{ uid: string; email: string | null; isAdmin: boolean } | null> {
  if (!adminApp || !db) return null;
  const token = (await cookies()).get(ADMIN_SESSION_COOKIE)?.value;
  if (!token) return null;

  try {
    const auth = getAuth(adminApp);
    const decoded = await auth.verifySessionCookie(token, true);
    const userRecord = await auth.getUser(decoded.uid);
    if (userRecord.disabled) return null;

    if (userRecord.customClaims?.role === "admin") {
      return {
        uid: userRecord.uid,
        email: userRecord.email ?? null,
        isAdmin: true,
      };
    }

    // Also allow the verified claimant whose email holds an approved claim for this school.
    const email = (userRecord.email ?? "").trim().toLowerCase();
    if (email && userRecord.emailVerified) {
      const claimSnap = await db
        .collection("claims")
        .where("schoolId", "==", schoolId)
        .where("status", "==", "approved")
        .get();
      const matched = claimSnap.docs.some(
        (d) => String(d.data()?.email ?? "").trim().toLowerCase() === email
      );
      if (matched) {
        return {
          uid: userRecord.uid,
          email: userRecord.email ?? null,
          isAdmin: false,
        };
      }
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * POST /api/schools/[slug]/reviews/[reviewId]/response
 * Allows a claimed school (or admin on its behalf) to post exactly one moderated
 * "School response" to a published review. Never edits the reviewer's text,
 * rating, or publication status.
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

  const parsed = schoolResponseSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      {
        ok: false,
        code: "VALIDATION_ERROR",
        error:
          parsed.error.issues[0]?.message ?? "Please enter a valid school response.",
      },
      { status: 400 }
    );
  }

  if (!db) {
    return NextResponse.json(
      { ok: false, code: "CONFIG_MISSING", error: "Database is not configured." },
      { status: 503 }
    );
  }

  const schoolSnap = await db
    .collection("schools")
    .where("slug", "==", schoolSlug)
    .limit(1)
    .get();
  if (schoolSnap.empty) {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "School not found." },
      { status: 404 }
    );
  }

  const schoolDoc = schoolSnap.docs[0]!;
  const schoolData = (schoolDoc.data() ?? {}) as Record<string, unknown>;
  const claimStatus = String(schoolData.claimStatus ?? "unclaimed");

  if (claimStatus !== "claimed" && claimStatus !== "verified") {
    return NextResponse.json(
      {
        ok: false,
        code: "SCHOOL_UNCLAIMED",
        error: "Only claimed or verified schools can post a school response.",
      },
      { status: 403 }
    );
  }

  const actor = await verifyResponderAuthority(schoolDoc.id);
  if (!actor) {
    return NextResponse.json(
      {
        ok: false,
        code: "UNAUTHORIZED",
        error: "Sign in as the claimed school representative or an admin to respond.",
      },
      { status: 401 }
    );
  }

  const firestore = db;
  const reviewRef = firestore.collection("schoolReviews").doc(reviewId);
  const auditRef = firestore.collection("auditLog").doc();
  const nowIso = new Date().toISOString();

  const txResult = await firestore.runTransaction(async (tx) => {
    const reviewSnap = await tx.get(reviewRef);
    if (!reviewSnap.exists) return { kind: "not_found" as const };

    const reviewData = (reviewSnap.data() ?? {}) as Record<string, unknown>;
    if (String(reviewData.schoolId ?? "") !== schoolDoc.id) {
      return { kind: "wrong_school" as const };
    }
    if (reviewData.status !== "verified") {
      return { kind: "not_published" as const };
    }
    if (
      typeof reviewData.schoolResponse === "string" &&
      reviewData.schoolResponse.trim().length > 0
    ) {
      return { kind: "already_responded" as const };
    }

    const mod = validateSchoolResponseText(
      parsed.data.response,
      typeof reviewData.authorUid === "string" ? reviewData.authorUid : undefined
    );
    if (!mod.allowed) {
      return { kind: "moderation_blocked" as const, error: mod.error ?? "Response failed moderation." };
    }

    // Strictly write ONLY school response fields — never touch reviewer text, ratings, or status.
    tx.update(reviewRef, {
      schoolResponse: mod.sanitizedText,
      schoolRespondedAt: nowIso,
      schoolResponderRole: parsed.data.responderRole,
      schoolResponseMaskedProfanity: mod.maskedProfanity,
      schoolResponseModerationFlags: mod.flags,
      schoolResponseBy: actor.uid,
      updatedAt: nowIso,
    });

    tx.set(auditRef, {
      actorUid: actor.uid,
      actorEmail: actor.email,
      action: "post_school_response",
      entityType: "schoolReview",
      entityId: reviewId,
      schoolId: schoolDoc.id,
      before: { hasSchoolResponse: false },
      after: {
        hasSchoolResponse: true,
        schoolResponderRole: parsed.data.responderRole,
        maskedProfanity: mod.maskedProfanity,
        postedByAdmin: actor.isAdmin,
      },
      timestamp: FieldValue.serverTimestamp(),
    });

    return {
      kind: "ok" as const,
      schoolResponse: mod.sanitizedText,
      schoolRespondedAt: nowIso,
      schoolResponderRole: parsed.data.responderRole,
      maskedProfanity: mod.maskedProfanity,
    };
  });

  if (txResult.kind === "not_found" || txResult.kind === "wrong_school") {
    return NextResponse.json(
      { ok: false, code: "NOT_FOUND", error: "Published review not found for this school." },
      { status: 404 }
    );
  }
  if (txResult.kind === "not_published") {
    return NextResponse.json(
      { ok: false, code: "INVALID_STATE", error: "Only published reviews can receive a school response." },
      { status: 409 }
    );
  }
  if (txResult.kind === "already_responded") {
    return NextResponse.json(
      { ok: false, code: "ALREADY_RESPONDED", error: "This review already has a school response." },
      { status: 409 }
    );
  }
  if (txResult.kind === "moderation_blocked") {
    return NextResponse.json(
      { ok: false, code: "MODERATION_BLOCKED", error: txResult.error },
      { status: 400 }
    );
  }

  revalidateTag(`school:${schoolSlug}`, "max");

  return NextResponse.json(
    {
      ok: true,
      schoolResponse: txResult.schoolResponse,
      schoolRespondedAt: txResult.schoolRespondedAt,
      schoolResponderRole: txResult.schoolResponderRole,
      maskedProfanity: txResult.maskedProfanity,
    },
    { status: 201 }
  );
}
