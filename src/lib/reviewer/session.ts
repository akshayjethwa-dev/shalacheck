import "server-only";
import { cookies } from "next/headers";
import { FieldValue, Timestamp } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import {
  OTP_EXPIRES_MS,
  OTP_MAX_VERIFY_ATTEMPTS,
  OTP_RESEND_COOLDOWN_MS,
  REVIEWER_SESSION_COOKIE,
  REVIEWER_SESSION_MAX_AGE_MS,
} from "@/lib/reviewer/constants";
import {
  generateChallengeId,
  generateReviewerId,
  generateSessionToken,
  hashOtpCode,
  hashSessionToken,
  verifyOtpHash,
} from "@/lib/reviewer/security";
import type { ReviewerSessionSummary } from "@/types";

interface StoredChallenge {
  challengeId: string;
  submitterPhoneHash: string;
  otpHash: string;
  ipHash: string;
  attempts: number;
  maxAttempts: number;
  consumed: boolean;
  locked: boolean;
  deliveryFailed: boolean;
  createdAtMs: number;
  expiresAtMs: number;
  resendAvailableAtMs: number;
}

interface StoredReviewerAccount {
  reviewerId: string;
  submitterPhoneHash: string;
  verifiedAt: string;
  lastLoginAt: string;
  createdAt: string;
}

interface StoredReviewerSession {
  reviewerId: string;
  submitterPhoneHash: string;
  verifiedAt: string;
  createdAtMs: number;
  expiresAtMs: number;
  revoked: boolean;
}

// In-memory fallback used strictly when Firestore Admin SDK is unconfigured (local preview).
const memoryChallenges = new Map<string, StoredChallenge>();
const memoryAccounts = new Map<string, StoredReviewerAccount>();
const memorySessions = new Map<string, StoredReviewerSession>();

export async function getActiveResendCooldownSeconds(
  phoneHash: string
): Promise<number> {
  const now = Date.now();

  if (db) {
    try {
      const snap = await db
        .collection("otpChallenges")
        .where("submitterPhoneHash", "==", phoneHash)
        .orderBy("createdAtMs", "desc")
        .limit(3)
        .get();

      for (const doc of snap.docs) {
        const d = doc.data() as Partial<StoredChallenge>;
        if (d.deliveryFailed || d.consumed) continue;
        if (typeof d.resendAvailableAtMs === "number" && d.resendAvailableAtMs > now) {
          return Math.max(1, Math.ceil((d.resendAvailableAtMs - now) / 1000));
        }
      }
      return 0;
    } catch {
      // Fall back to scanning without composite index if index hasn't deployed yet
      try {
        const snap = await db
          .collection("otpChallenges")
          .where("submitterPhoneHash", "==", phoneHash)
          .limit(10)
          .get();
        let maxRemaining = 0;
        for (const doc of snap.docs) {
          const d = doc.data() as Partial<StoredChallenge>;
          if (d.deliveryFailed || d.consumed) continue;
          if (
            typeof d.resendAvailableAtMs === "number" &&
            d.resendAvailableAtMs > now
          ) {
            const rem = Math.ceil((d.resendAvailableAtMs - now) / 1000);
            if (rem > maxRemaining) maxRemaining = rem;
          }
        }
        return maxRemaining;
      } catch {
        return 0;
      }
    }
  }

  let maxRemaining = 0;
  for (const ch of memoryChallenges.values()) {
    if (
      ch.submitterPhoneHash === phoneHash &&
      !ch.deliveryFailed &&
      !ch.consumed &&
      ch.resendAvailableAtMs > now
    ) {
      const rem = Math.ceil((ch.resendAvailableAtMs - now) / 1000);
      if (rem > maxRemaining) maxRemaining = rem;
    }
  }
  return maxRemaining;
}

export async function createOtpChallenge(params: {
  phoneHash: string;
  otp: string;
  ipHash: string;
}): Promise<{
  challengeId: string;
  expiresAt: string;
  resendAvailableAt: string;
}> {
  const challengeId = generateChallengeId();
  const now = Date.now();
  const expiresAtMs = now + OTP_EXPIRES_MS;
  const resendAvailableAtMs = now + OTP_RESEND_COOLDOWN_MS;
  const otpHash = hashOtpCode(challengeId, params.otp);

  const record: StoredChallenge = {
    challengeId,
    submitterPhoneHash: params.phoneHash,
    otpHash,
    ipHash: params.ipHash,
    attempts: 0,
    maxAttempts: OTP_MAX_VERIFY_ATTEMPTS,
    consumed: false,
    locked: false,
    deliveryFailed: false,
    createdAtMs: now,
    expiresAtMs,
    resendAvailableAtMs,
  };

  if (db) {
    await db
      .collection("otpChallenges")
      .doc(challengeId)
      .set({
        ...record,
        expiresAt: Timestamp.fromMillis(expiresAtMs),
        createdAt: FieldValue.serverTimestamp(),
      });
  } else {
    memoryChallenges.set(challengeId, record);
  }

  return {
    challengeId,
    expiresAt: new Date(expiresAtMs).toISOString(),
    resendAvailableAt: new Date(resendAvailableAtMs).toISOString(),
  };
}

export async function markOtpChallengeDeliveryFailed(
  challengeId: string
): Promise<void> {
  if (db) {
    await db.collection("otpChallenges").doc(challengeId).set(
      {
        deliveryFailed: true,
        consumed: true,
      },
      { merge: true }
    );
    return;
  }

  const existing = memoryChallenges.get(challengeId);
  if (existing) {
    existing.deliveryFailed = true;
    existing.consumed = true;
  }
}

export type VerifyChallengeResult =
  | {
      ok: true;
      token: string;
      session: ReviewerSessionSummary;
      isExistingAccount: boolean;
    }
  | {
      ok: false;
      code:
        | "CHALLENGE_NOT_FOUND"
        | "OTP_EXPIRED"
        | "MAX_ATTEMPTS_EXCEEDED"
        | "INVALID_OTP";
      error: string;
      remainingAttempts?: number;
      canResend?: boolean;
    };

/**
 * Verifies an OTP challenge atomically (enforcing 5 attempts max and 5-minute expiry).
 * Guarantees one reviewer account per `submitterPhoneHash` and resumes existing accounts.
 */
export async function verifyOtpChallengeAndCreateSession(params: {
  challengeId: string;
  otp: string;
}): Promise<VerifyChallengeResult> {
  const now = Date.now();
  const nowIso = new Date(now).toISOString();
  const sessionExpiresMs = now + REVIEWER_SESSION_MAX_AGE_MS;
  const sessionExpiresIso = new Date(sessionExpiresMs).toISOString();

  if (db) {
    const firestore = db;
    const challengeRef = firestore
      .collection("otpChallenges")
      .doc(params.challengeId);

    const txOutcome = await firestore.runTransaction<
      | {
          status: "ok";
          phoneHash: string;
          reviewerId: string;
          verifiedAt: string;
          isExistingAccount: boolean;
          token: string;
        }
      | {
          status: "error";
          result: Extract<VerifyChallengeResult, { ok: false }>;
        }
    >(async (tx) => {
      const chSnap = await tx.get(challengeRef);
      if (!chSnap.exists) {
        return {
          status: "error",
          result: {
            ok: false,
            code: "CHALLENGE_NOT_FOUND",
            error: "Verification session not found. Request a new OTP.",
            canResend: true,
          },
        };
      }

      const ch = chSnap.data() as StoredChallenge;

      if (ch.deliveryFailed) {
        return {
          status: "error",
          result: {
            ok: false,
            code: "CHALLENGE_NOT_FOUND",
            error: "This OTP was not delivered. Request a new code.",
            canResend: true,
          },
        };
      }

      if (ch.locked) {
        return {
          status: "error",
          result: {
            ok: false,
            code: "MAX_ATTEMPTS_EXCEEDED",
            error:
              "Maximum verification attempts reached for this code. Request a new OTP.",
            remainingAttempts: 0,
            canResend: true,
          },
        };
      }

      if (ch.consumed) {
        return {
          status: "error",
          result: {
            ok: false,
            code: "CHALLENGE_NOT_FOUND",
            error: "This OTP has already been used. Request a new code.",
            canResend: true,
          },
        };
      }

      if (now > ch.expiresAtMs) {
        tx.update(challengeRef, { consumed: true });
        return {
          status: "error",
          result: {
            ok: false,
            code: "OTP_EXPIRED",
            error: "This OTP has expired. Request a new verification code.",
            canResend: true,
          },
        };
      }

      const attempts = typeof ch.attempts === "number" ? ch.attempts : 0;
      const maxAttempts =
        typeof ch.maxAttempts === "number"
          ? ch.maxAttempts
          : OTP_MAX_VERIFY_ATTEMPTS;

      if (attempts >= maxAttempts) {
        tx.update(challengeRef, { locked: true, consumed: true });
        return {
          status: "error",
          result: {
            ok: false,
            code: "MAX_ATTEMPTS_EXCEEDED",
            error:
              "Maximum verification attempts reached for this code. Request a new OTP.",
            remainingAttempts: 0,
            canResend: true,
          },
        };
      }

      const matches = verifyOtpHash(params.challengeId, params.otp, ch.otpHash);
      if (!matches) {
        const nextAttempts = attempts + 1;
        const lockedNow = nextAttempts >= maxAttempts;
        tx.update(challengeRef, {
          attempts: nextAttempts,
          locked: lockedNow,
          ...(lockedNow ? { consumed: true } : {}),
        });
        const remaining = Math.max(0, maxAttempts - nextAttempts);
        return {
          status: "error",
          result: lockedNow
            ? {
                ok: false,
                code: "MAX_ATTEMPTS_EXCEEDED",
                error:
                  "Too many incorrect attempts (5/5). Request a new OTP to try again.",
                remainingAttempts: 0,
                canResend: true,
              }
            : {
                ok: false,
                code: "INVALID_OTP",
                error: `Incorrect code. ${remaining} ${
                  remaining === 1 ? "attempt" : "attempts"
                } remaining.`,
                remainingAttempts: remaining,
                canResend: false,
              },
        };
      }

      // OTP valid — one account per phone hash; resume existing account if found.
      const accountRef = firestore
        .collection("reviewerAccounts")
        .doc(ch.submitterPhoneHash);
      const accountSnap = await tx.get(accountRef);
      const isExistingAccount = accountSnap.exists;

      let reviewerId: string;
      let verifiedAt: string;

      if (isExistingAccount) {
        const existing = accountSnap.data() as StoredReviewerAccount;
        reviewerId = existing.reviewerId;
        verifiedAt = existing.verifiedAt || nowIso;
        tx.update(accountRef, {
          lastLoginAt: nowIso,
          updatedAt: FieldValue.serverTimestamp(),
        });
      } else {
        reviewerId = generateReviewerId();
        verifiedAt = nowIso;
        tx.set(accountRef, {
          reviewerId,
          submitterPhoneHash: ch.submitterPhoneHash,
          verifiedAt,
          lastLoginAt: nowIso,
          createdAt: nowIso,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      const token = generateSessionToken();
      const tokenHash = hashSessionToken(token);
      const sessionRef = firestore.collection("reviewerSessions").doc(tokenHash);

      tx.update(challengeRef, {
        consumed: true,
        verifiedAt: nowIso,
      });

      tx.set(sessionRef, {
        reviewerId,
        submitterPhoneHash: ch.submitterPhoneHash,
        verifiedAt,
        createdAtMs: now,
        expiresAtMs: sessionExpiresMs,
        expiresAt: Timestamp.fromMillis(sessionExpiresMs),
        revoked: false,
        createdAt: FieldValue.serverTimestamp(),
      });

      return {
        status: "ok",
        phoneHash: ch.submitterPhoneHash,
        reviewerId,
        verifiedAt,
        isExistingAccount,
        token,
      };
    });

    if (txOutcome.status === "error") {
      return txOutcome.result;
    }

    return {
      ok: true,
      token: txOutcome.token,
      isExistingAccount: txOutcome.isExistingAccount,
      session: {
        authenticated: true,
        reviewerId: txOutcome.reviewerId,
        verifiedAt: txOutcome.verifiedAt,
        expiresAt: sessionExpiresIso,
      },
    };
  }

  // In-memory fallback when Firestore is unconfigured
  const ch = memoryChallenges.get(params.challengeId);
  if (!ch || ch.deliveryFailed || ch.consumed) {
    return {
      ok: false,
      code: "CHALLENGE_NOT_FOUND",
      error: "Verification session not found or already used. Request a new OTP.",
      canResend: true,
    };
  }
  if (ch.locked || ch.attempts >= ch.maxAttempts) {
    return {
      ok: false,
      code: "MAX_ATTEMPTS_EXCEEDED",
      error:
        "Maximum verification attempts reached for this code. Request a new OTP.",
      remainingAttempts: 0,
      canResend: true,
    };
  }
  if (now > ch.expiresAtMs) {
    ch.consumed = true;
    return {
      ok: false,
      code: "OTP_EXPIRED",
      error: "This OTP has expired. Request a new verification code.",
      canResend: true,
    };
  }
  if (!verifyOtpHash(params.challengeId, params.otp, ch.otpHash)) {
    ch.attempts += 1;
    if (ch.attempts >= ch.maxAttempts) {
      ch.locked = true;
      ch.consumed = true;
      return {
        ok: false,
        code: "MAX_ATTEMPTS_EXCEEDED",
        error:
          "Too many incorrect attempts (5/5). Request a new OTP to try again.",
        remainingAttempts: 0,
        canResend: true,
      };
    }
    const remaining = ch.maxAttempts - ch.attempts;
    return {
      ok: false,
      code: "INVALID_OTP",
      error: `Incorrect code. ${remaining} ${
        remaining === 1 ? "attempt" : "attempts"
      } remaining.`,
      remainingAttempts: remaining,
      canResend: false,
    };
  }

  ch.consumed = true;
  const existingAccount = memoryAccounts.get(ch.submitterPhoneHash);
  const isExistingAccount = Boolean(existingAccount);
  const reviewerId = existingAccount?.reviewerId ?? generateReviewerId();
  const verifiedAt = existingAccount?.verifiedAt ?? nowIso;

  memoryAccounts.set(ch.submitterPhoneHash, {
    reviewerId,
    submitterPhoneHash: ch.submitterPhoneHash,
    verifiedAt,
    lastLoginAt: nowIso,
    createdAt: existingAccount?.createdAt ?? nowIso,
  });

  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);
  memorySessions.set(tokenHash, {
    reviewerId,
    submitterPhoneHash: ch.submitterPhoneHash,
    verifiedAt,
    createdAtMs: now,
    expiresAtMs: sessionExpiresMs,
    revoked: false,
  });

  return {
    ok: true,
    token,
    isExistingAccount,
    session: {
      authenticated: true,
      reviewerId,
      verifiedAt,
      expiresAt: sessionExpiresIso,
    },
  };
}

export interface VerifiedReviewerContext {
  reviewerId: string;
  submitterPhoneHash: string;
  verifiedAt: string;
  expiresAt: string;
}

export async function verifyReviewerSessionToken(
  token: string | undefined
): Promise<VerifiedReviewerContext | null> {
  if (!token || token.length < 20) return null;
  const tokenHash = hashSessionToken(token);
  const now = Date.now();

  if (db) {
    try {
      const snap = await db.collection("reviewerSessions").doc(tokenHash).get();
      if (!snap.exists) return null;
      const d = snap.data() as Partial<StoredReviewerSession>;
      if (
        d.revoked ||
        typeof d.expiresAtMs !== "number" ||
        d.expiresAtMs <= now ||
        typeof d.reviewerId !== "string" ||
        typeof d.submitterPhoneHash !== "string"
      ) {
        return null;
      }
      return {
        reviewerId: d.reviewerId,
        submitterPhoneHash: d.submitterPhoneHash,
        verifiedAt: typeof d.verifiedAt === "string" ? d.verifiedAt : new Date(now).toISOString(),
        expiresAt: new Date(d.expiresAtMs).toISOString(),
      };
    } catch {
      return null;
    }
  }

  const mem = memorySessions.get(tokenHash);
  if (!mem || mem.revoked || mem.expiresAtMs <= now) return null;
  return {
    reviewerId: mem.reviewerId,
    submitterPhoneHash: mem.submitterPhoneHash,
    verifiedAt: mem.verifiedAt,
    expiresAt: new Date(mem.expiresAtMs).toISOString(),
  };
}

export async function getReviewerSessionFromCookies(): Promise<ReviewerSessionSummary> {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get(REVIEWER_SESSION_COOKIE)?.value;
    const verified = await verifyReviewerSessionToken(token);
    if (!verified) return { authenticated: false };
    return {
      authenticated: true,
      reviewerId: verified.reviewerId,
      verifiedAt: verified.verifiedAt,
      expiresAt: verified.expiresAt,
    };
  } catch {
    return { authenticated: false };
  }
}

export async function revokeReviewerSessionToken(
  token: string | undefined
): Promise<void> {
  if (!token || token.length < 20) return;
  const tokenHash = hashSessionToken(token);

  if (db) {
    try {
      await db.collection("reviewerSessions").doc(tokenHash).set(
        {
          revoked: true,
          revokedAt: FieldValue.serverTimestamp(),
        },
        { merge: true }
      );
    } catch {
      // Best-effort revocation
    }
    return;
  }

  const mem = memorySessions.get(tokenHash);
  if (mem) mem.revoked = true;
}
