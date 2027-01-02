"use client";

import { useEffect, useId, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { normalizeIndianPhone } from "@/lib/schemas/reviewer-auth";
import { ReviewForm } from "@/components/public/review-form";
import type {
  OwnerEditableReview,
  ReviewerSessionSummary,
  ReviewerSubmittedSchoolSummary,
} from "@/types";

export interface ReviewableSchoolOption {
  id: string;
  name: string;
  slug: string;
  board: string;
  medium: string;
  city: string;
}

interface WriteReviewFlowProps {
  schools: ReviewableSchoolOption[];
  initialSession: ReviewerSessionSummary;
  initialSchoolSlug?: string;
  initialEditMode?: boolean;
  initialExistingReview?: OwnerEditableReview | null;
  initialSubmittedSummaries?: ReviewerSubmittedSchoolSummary[];
  supportEmail?: string | null;
}

function formatCountdown(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

function formatExpiryDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function WriteReviewFlow({
  schools,
  initialSession,
  initialSchoolSlug,
  initialEditMode = false,
  initialExistingReview = null,
  initialSubmittedSummaries = [],
  supportEmail,
}: WriteReviewFlowProps) {
  const safeSupportEmail =
    supportEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(supportEmail)
      ? supportEmail
      : null;
  const [session, setSession] = useState<ReviewerSessionSummary>(initialSession);
  const [resumedNotice, setResumedNotice] = useState(false);
  const [existingReview, setExistingReview] =
    useState<OwnerEditableReview | null>(initialExistingReview);
  const [submittedSummaries, setSubmittedSummaries] = useState<
    ReviewerSubmittedSchoolSummary[]
  >(initialSubmittedSummaries);

  // OTP state
  const [authStep, setAuthStep] = useState<"phone" | "otp">("phone");
  const [phoneInput, setPhoneInput] = useState("");
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [deliveryFailed, setDeliveryFailed] = useState(false);
  const [otpInput, setOtpInput] = useState("");
  const [otpError, setOtpError] = useState<string | null>(null);
  const [challengeId, setChallengeId] = useState<string | null>(null);
  const [expiresAtMs, setExpiresAtMs] = useState<number | null>(null);
  const [resendAvailableAtMs, setResendAvailableAtMs] = useState<number | null>(
    null
  );
  const [remainingAttempts, setRemainingAttempts] = useState<number | null>(
    null
  );
  const [challengeLockedOrExpired, setChallengeLockedOrExpired] =
    useState(false);
  const [sendingOtp, setSendingOtp] = useState(false);
  const [verifyingOtp, setVerifyingOtp] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const phoneId = useId();
  const otpId = useId();

  // Live 1-second timer only while on the OTP verification step
  useEffect(() => {
    if (session.authenticated || authStep !== "otp") return;
    if (!expiresAtMs && !resendAvailableAtMs) return;
    const interval = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(interval);
  }, [session.authenticated, authStep, expiresAtMs, resendAvailableAtMs]);

  const expirySecondsLeft =
    expiresAtMs !== null ? Math.max(0, Math.ceil((expiresAtMs - nowMs) / 1000)) : 0;
  const resendCooldownLeft =
    resendAvailableAtMs !== null
      ? Math.max(0, Math.ceil((resendAvailableAtMs - nowMs) / 1000))
      : 0;
  const otpExpired =
    authStep === "otp" && expiresAtMs !== null && expirySecondsLeft === 0;
  const canResendNow = resendCooldownLeft === 0 && !sendingOtp;

  const requestOtp = async (isResend: boolean) => {
    setPhoneError(null);
    setOtpError(null);
    setDeliveryFailed(false);

    const normalized = normalizeIndianPhone(phoneInput);
    if (!normalized.ok) {
      setPhoneError(normalized.message);
      if (isResend) setAuthStep("phone");
      return;
    }

    setSendingOtp(true);
    try {
      const res = await fetch("/api/reviewer/otp/send", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "shalacheck",
        },
        body: JSON.stringify({ phone: normalized.e164 }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        error?: string;
        challengeId?: string;
        expiresAt?: string;
        resendAvailableAt?: string;
        retryAfterSeconds?: number;
      };

      if (!res.ok || !data.ok || !data.challengeId) {
        if (data.code === "OTP_DELIVERY_FAILED" || res.status === 502) {
          setDeliveryFailed(true);
          const msg =
            data.error || "Could not send OTP — try again or contact support";
          if (isResend) {
            setOtpError(msg);
          } else {
            setPhoneError(msg);
          }
          return;
        }

        if (data.code === "RESEND_COOLDOWN" && typeof data.retryAfterSeconds === "number") {
          const target = Date.now() + data.retryAfterSeconds * 1000;
          setResendAvailableAtMs(target);
          setNowMs(Date.now());
        }

        const msg =
          data.error || "Could not send OTP — try again or contact support";
        if (isResend) {
          setOtpError(msg);
        } else {
          setPhoneError(msg);
        }
        return;
      }

      const now = Date.now();
      setNowMs(now);
      setChallengeId(data.challengeId);
      setExpiresAtMs(
        data.expiresAt ? new Date(data.expiresAt).getTime() : now + 5 * 60 * 1000
      );
      setResendAvailableAtMs(
        data.resendAvailableAt
          ? new Date(data.resendAvailableAt).getTime()
          : now + 60 * 1000
      );
      setOtpInput("");
      setRemainingAttempts(5);
      setChallengeLockedOrExpired(false);
      setAuthStep("otp");
    } catch {
      setDeliveryFailed(true);
      const msg = "Could not send OTP — try again or contact support";
      if (isResend) {
        setOtpError(msg);
      } else {
        setPhoneError(msg);
      }
    } finally {
      setSendingOtp(false);
    }
  };

  const handleSendSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    await requestOtp(false);
  };

  const handleVerifySubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setOtpError(null);
    setDeliveryFailed(false);

    if (!challengeId) {
      setOtpError("Please request a new OTP code.");
      setChallengeLockedOrExpired(true);
      return;
    }

    const cleanOtp = otpInput.replace(/\D/g, "").slice(0, 6);
    if (!/^\d{6}$/.test(cleanOtp)) {
      setOtpError("Enter the 6-digit verification code sent to your phone.");
      return;
    }

    setVerifyingOtp(true);
    try {
      const res = await fetch("/api/reviewer/otp/verify", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "shalacheck",
        },
        body: JSON.stringify({ challengeId, otp: cleanOtp }),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        error?: string;
        remainingAttempts?: number;
        canResend?: boolean;
        isExistingAccount?: boolean;
        session?: ReviewerSessionSummary;
      };

      if (!res.ok || !data.ok || !data.session?.authenticated) {
        if (typeof data.remainingAttempts === "number") {
          setRemainingAttempts(data.remainingAttempts);
        }
        if (
          data.code === "OTP_EXPIRED" ||
          data.code === "MAX_ATTEMPTS_EXCEEDED" ||
          data.code === "CHALLENGE_NOT_FOUND"
        ) {
          setChallengeLockedOrExpired(true);
        }
        setOtpError(data.error || "Could not verify OTP. Please try again.");
        return;
      }

      // Load reviewer's existing reviews BEFORE mounting ReviewForm so resumed
      // accounts immediately see their existing review or reviewed-school badges.
      let loadedSummaries: ReviewerSubmittedSchoolSummary[] = [];
      let loadedExisting: OwnerEditableReview | null = null;
      try {
        const listRes = await fetch("/api/reviewer/reviews", {
          cache: "no-store",
        });
        if (listRes.ok) {
          const listData = (await listRes.json()) as {
            ok?: boolean;
            reviews?: ReviewerSubmittedSchoolSummary[];
          };
          if (listData.ok && Array.isArray(listData.reviews)) {
            loadedSummaries = listData.reviews;
          }
        }
        if (initialSchoolSlug) {
          const oneRes = await fetch(
            `/api/reviewer/reviews?school=${encodeURIComponent(initialSchoolSlug)}`,
            { cache: "no-store" }
          );
          if (oneRes.ok) {
            const oneData = (await oneRes.json()) as {
              ok?: boolean;
              review?: OwnerEditableReview | null;
            };
            if (oneData.ok && oneData.review) {
              loadedExisting = oneData.review;
            }
          }
        }
      } catch {
        // Non-fatal
      }

      setSubmittedSummaries(loadedSummaries);
      setExistingReview(loadedExisting);
      setResumedNotice(Boolean(data.isExistingAccount));
      // Immediately clear phone & OTP from client memory
      setPhoneInput("");
      setOtpInput("");
      setChallengeId(null);
      setSession(data.session);
    } catch {
      setOtpError("Network error while verifying code. Please try again.");
    } finally {
      setVerifyingOtp(false);
    }
  };

  const handleLogout = async () => {
    setLoggingOut(true);
    try {
      await fetch("/api/reviewer/logout", {
        method: "POST",
        headers: { "X-Requested-With": "shalacheck" },
      });
    } finally {
      setLoggingOut(false);
      setSession({ authenticated: false });
      setResumedNotice(false);
      setExistingReview(null);
      setSubmittedSummaries([]);
      setAuthStep("phone");
      setPhoneInput("");
      setOtpInput("");
      setChallengeId(null);
      setExpiresAtMs(null);
      setResendAvailableAtMs(null);
      setPhoneError(null);
      setOtpError(null);
      setDeliveryFailed(false);
    }
  };

  const expiryLabel = formatExpiryDate(session.expiresAt);

  if (!session.authenticated) {
    return (
      <div className="mx-auto max-w-xl space-y-6">
        <div className="border border-border bg-card p-6 sm:p-8 space-y-6">
          <div className="space-y-2 border-b border-border pb-4">
            <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                {authStep === "phone"
                  ? "Step 1 of 2 · Verify phone once"
                  : "Step 2 of 2 · Enter verification code"}
              </span>
            </div>
            <h2 className="font-display text-2xl font-medium text-foreground">
              {authStep === "phone"
                ? "Verify with your +91 mobile number"
                : "Check your SMS for a 6-digit code"}
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {authStep === "phone"
                ? "One account per phone number prevents spam reviews. Returning numbers automatically resume their existing anonymous session for 30 days."
                : "Enter the 6-digit OTP to unlock anonymous review submission. Your phone number is hashed immediately and never shown on ShalaCheck."}
            </p>
          </div>

          {authStep === "phone" ? (
            <form onSubmit={handleSendSubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <label
                  htmlFor={phoneId}
                  className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                >
                  Indian mobile number (+91)
                </label>
                <div className="flex items-stretch">
                  <span
                    aria-hidden="true"
                    className={`inline-flex h-11 shrink-0 items-center border border-r-0 border-input px-3 font-mono text-sm ${
                      phoneInput.trim().startsWith("+") ||
                      phoneInput.trim().startsWith("00")
                        ? "bg-muted/20 text-muted-foreground"
                        : "bg-muted/40 text-foreground"
                    }`}
                  >
                    {phoneInput.trim().startsWith("+") ||
                    phoneInput.trim().startsWith("00")
                      ? "Intl"
                      : "+91"}
                  </span>
                  <input
                    id={phoneId}
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="98765 43210"
                    value={phoneInput}
                    onChange={(e) => {
                      setPhoneInput(e.target.value);
                      if (phoneError) setPhoneError(null);
                      if (deliveryFailed) setDeliveryFailed(false);
                    }}
                    disabled={sendingOtp}
                    className="h-11 min-w-0 flex-1 border border-input bg-background px-3 font-mono text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30 disabled:opacity-60"
                  />
                </div>
                <p className="text-xs text-muted-foreground">
                  Only Indian (+91) mobile numbers are accepted.
                </p>
              </div>

              {phoneError && (
                <div
                  role="alert"
                  className={`flex items-start gap-2.5 border px-3.5 py-3 text-xs leading-relaxed ${
                    deliveryFailed
                      ? "border-amber-300 bg-amber-50/70 text-amber-950"
                      : "border-destructive/30 bg-destructive/10 text-destructive"
                  }`}
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="space-y-1.5">
                    <p className="font-medium">{phoneError}</p>
                    {deliveryFailed && (
                      <p className="text-xs opacity-90">
                        {safeSupportEmail ? (
                          <>
                            Need help? Contact{" "}
                            <a
                              href={`mailto:${safeSupportEmail}`}
                              className="underline underline-offset-4 font-medium"
                            >
                              {safeSupportEmail}
                            </a>
                            .
                          </>
                        ) : (
                          <>
                            Read our{" "}
                            <Link
                              href="/how-we-verify"
                              className="underline underline-offset-4 font-medium"
                            >
                              verification guide
                            </Link>{" "}
                            or retry manually when ready.
                          </>
                        )}
                      </p>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={sendingOtp}
                className="inline-flex h-11 w-full items-center justify-center border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-foreground/90 disabled:opacity-60"
              >
                {sendingOtp
                  ? "Sending OTP..."
                  : deliveryFailed
                    ? "Try again"
                    : "Send OTP"}
              </button>

              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Limits: max 3 OTP requests per phone number per hour, 5
                verification attempts per code. Session persists for 30 days.
              </p>
            </form>
          ) : (
            <form onSubmit={handleVerifySubmit} className="space-y-4" noValidate>
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor={otpId}
                    className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                  >
                    6-digit OTP
                  </label>
                  <span
                    className={`font-mono text-[11px] tabular-nums ${
                      otpExpired ? "font-medium text-amber-800" : "text-muted-foreground"
                    }`}
                  >
                    {otpExpired
                      ? "Code expired"
                      : `Expires in ${formatCountdown(expirySecondsLeft)}`}
                  </span>
                </div>
                <input
                  id={otpId}
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="000000"
                  value={otpInput}
                  onChange={(e) => {
                    setOtpInput(e.target.value.replace(/\D/g, "").slice(0, 6));
                    if (otpError) setOtpError(null);
                  }}
                  disabled={verifyingOtp || challengeLockedOrExpired || otpExpired}
                  className="h-12 w-full border border-input bg-background px-4 font-mono text-xl tracking-[0.4em] text-foreground placeholder:text-muted-foreground/50 focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30 disabled:opacity-60"
                />
                {remainingAttempts !== null && remainingAttempts < 5 && (
                  <p className="font-mono text-[11px] text-muted-foreground">
                    Verification attempts remaining: {remainingAttempts}/5
                  </p>
                )}
              </div>

              {(otpError || otpExpired) && (
                <div
                  role="alert"
                  className="flex items-start gap-2.5 border border-destructive/30 bg-destructive/10 px-3.5 py-3 text-xs leading-relaxed text-destructive"
                >
                  <AlertTriangle
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p className="font-medium">
                      {otpError ||
                        "This OTP has expired. Request a new verification code below."}
                    </p>
                    {deliveryFailed && safeSupportEmail && (
                      <p>
                        Contact{" "}
                        <a
                          href={`mailto:${safeSupportEmail}`}
                          className="underline underline-offset-4 font-medium"
                        >
                          {safeSupportEmail}
                        </a>
                        .
                      </p>
                    )}
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={
                  verifyingOtp || challengeLockedOrExpired || otpExpired
                }
                className="inline-flex h-11 w-full items-center justify-center border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-foreground/90 disabled:opacity-50"
              >
                {verifyingOtp ? "Verifying..." : "Verify & continue"}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setAuthStep("phone");
                    setOtpInput("");
                    setOtpError(null);
                    setDeliveryFailed(false);
                    setChallengeLockedOrExpired(false);
                  }}
                  className="inline-flex items-center gap-1.5 text-muted-foreground hover:text-foreground"
                >
                  <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Change number</span>
                </button>

                <button
                  type="button"
                  onClick={() => requestOtp(true)}
                  disabled={!canResendNow}
                  className="inline-flex items-center gap-1.5 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground disabled:no-underline disabled:text-muted-foreground disabled:opacity-60"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>
                    {sendingOtp
                      ? "Sending..."
                      : resendCooldownLeft > 0
                        ? `Resend OTP in ${resendCooldownLeft}s`
                        : "Resend OTP"}
                  </span>
                </button>
              </div>
            </form>
          )}
        </div>

        <div className="flex items-start gap-3 border border-border bg-muted/15 p-4 text-xs leading-relaxed text-muted-foreground">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-foreground" aria-hidden="true" />
          <p>
            <span className="font-medium text-foreground">
              Privacy guarantee:
            </span>{" "}
            Your mobile number is never stored in our database and never shown
            on public school pages. Only a one-way cryptographic hash is stored
            to prevent duplicate reviews.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Verified Anonymous Session Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border border-border bg-card px-5 py-4">
        <div className="flex items-start gap-3">
          <ShieldCheck
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-foreground">
              Verified anonymous reviewer
              {session.reviewerId ? (
                <span className="ml-2 font-mono text-xs text-muted-foreground">
                  {session.reviewerId}
                </span>
              ) : null}
            </p>
            <p className="text-xs text-muted-foreground">
              {resumedNotice ? "Existing verified account resumed. " : ""}
              Your phone number is never shown publicly.
              {expiryLabel ? ` Session active until ${expiryLabel}.` : ""}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleLogout}
          disabled={loggingOut}
          className="inline-flex h-8 shrink-0 items-center gap-1.5 border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60"
        >
          <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
          <span>{loggingOut ? "Signing out..." : "Sign out"}</span>
        </button>
      </div>

      <ReviewForm
        schools={schools}
        initialSchoolSlug={initialSchoolSlug}
        initialEditMode={initialEditMode}
        initialExistingReview={existingReview}
        initialSubmittedSummaries={submittedSummaries}
        onSessionExpired={() => {
          setSession({ authenticated: false });
          setAuthStep("phone");
          setPhoneError(
            "Your session expired. Verify your phone number to continue."
          );
        }}
      />
    </div>
  );
}
