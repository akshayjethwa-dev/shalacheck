"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Upload,
} from "lucide-react";
import {
  CLAIM_ROLE_OPTIONS,
  MAX_CLAIM_DOCUMENT_BYTES,
  doesEmailMatchSchoolDomain,
  extractEmailDomain,
  validateClaimDocumentMeta,
} from "@/lib/schemas/claim";

declare global {
  interface Window {
    grecaptcha?: {
      ready: (cb: () => void) => void;
      execute: (siteKey: string, options: { action: string }) => Promise<string>;
    };
  }
}

interface ClaimSchoolFormProps {
  schoolSlug: string;
  schoolName: string;
  schoolKnownDomain: string | null;
  recaptchaSiteKey: string;
}

interface SubmittedResult {
  referenceId: string;
  requiresManualReview: boolean;
  emailSent: boolean;
}

export function ClaimSchoolForm({
  schoolSlug,
  schoolName,
  schoolKnownDomain,
  recaptchaSiteKey,
}: ClaimSchoolFormProps) {
  const [claimantName, setClaimantName] = useState("");
  const [role, setRole] =
    useState<(typeof CLAIM_ROLE_OPTIONS)[number]>("Principal");
  const [email, setEmail] = useState("");
  const [documentFile, setDocumentFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState<SubmittedResult | null>(null);

  // Dynamically load reCAPTCHA v3 script when configured
  useEffect(() => {
    if (!recaptchaSiteKey) return;
    if (document.getElementById("shalacheck-recaptcha-v3")) return;

    const script = document.createElement("script");
    script.id = "shalacheck-recaptcha-v3";
    script.src = `https://www.google.com/recaptcha/api.js?render=${encodeURIComponent(
      recaptchaSiteKey
    )}`;
    script.async = true;
    document.head.appendChild(script);
  }, [recaptchaSiteKey]);

  const emailDomain = useMemo(() => extractEmailDomain(email), [email]);
  const domainEvaluated = email.includes("@") && emailDomain.includes(".");
  const domainMatches = domainEvaluated
    ? doesEmailMatchSchoolDomain(email, schoolKnownDomain)
    : null;

  const requiresDocument =
    !schoolKnownDomain || (domainEvaluated && domainMatches === false);

  const handleFileChange = (file: File | null) => {
    setError(null);
    if (!file) {
      setDocumentFile(null);
      return;
    }
    const validationError = validateClaimDocumentMeta(
      file.name,
      file.type,
      file.size
    );
    if (validationError) {
      setDocumentFile(null);
      setError(validationError);
      return;
    }
    setDocumentFile(file);
  };

  const getRecaptchaToken = async (): Promise<string> => {
    if (!recaptchaSiteKey || !window.grecaptcha) return "";
    return new Promise((resolve) => {
      window.grecaptcha!.ready(async () => {
        try {
          const token = await window.grecaptcha!.execute(recaptchaSiteKey, {
            action: "submit_claim",
          });
          resolve(token);
        } catch {
          resolve("");
        }
      });
    });
  };

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (claimantName.trim().length < 2) {
      setError("Please enter your full name.");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setError("Please enter a valid official school email address.");
      return;
    }
    if (requiresDocument && !documentFile) {
      setError(
        schoolKnownDomain
          ? `Your email domain (@${emailDomain || "unknown"}) does not match @${schoolKnownDomain}. Upload a verification document for manual review.`
          : "Upload an official verification document (PDF or image) for manual review."
      );
      return;
    }

    setSubmitting(true);
    try {
      const recaptchaToken = await getRecaptchaToken();
      const body = new FormData();
      body.set("schoolSlug", schoolSlug);
      body.set("claimantName", claimantName.trim());
      body.set("role", role);
      body.set("email", email.trim());
      if (recaptchaToken) {
        body.set("recaptchaToken", recaptchaToken);
      }
      if (documentFile) {
        body.set("document", documentFile);
      }

      const res = await fetch("/api/claims", {
        method: "POST",
        body,
      });

      const payload = (await res.json()) as {
        ok?: boolean;
        error?: string;
        referenceId?: string;
        requiresManualReview?: boolean;
        emailSent?: boolean;
      };

      if (!res.ok || !payload.ok || !payload.referenceId) {
        setError(payload.error ?? "Could not submit your claim. Please retry.");
        return;
      }

      setSubmitted({
        referenceId: payload.referenceId,
        requiresManualReview: Boolean(payload.requiresManualReview),
        emailSent: Boolean(payload.emailSent),
      });
    } catch {
      setError("Network error submitting your claim. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="border border-border bg-card p-6 sm:p-7 space-y-4">
        <div className="flex items-start gap-3">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-foreground"
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-medium text-foreground">
              Claim submitted for review
            </h2>
            <p className="text-sm text-muted-foreground">
              Your request to claim{" "}
              <span className="font-medium text-foreground">{schoolName}</span>{" "}
              has been logged with status <span className="font-medium text-foreground">pending</span>.
            </p>
          </div>
        </div>

        <div className="border border-border bg-muted/20 px-4 py-3">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Reference ID
          </p>
          <p className="mt-0.5 font-mono text-lg font-medium text-foreground tabular-nums">
            {submitted.referenceId}
          </p>
        </div>

        <div className="space-y-1.5 text-sm text-muted-foreground">
          {submitted.requiresManualReview && (
            <p>
              Because your email domain did not match an official domain on
              file, this claim is flagged for manual document review.
            </p>
          )}
          <p>
            {submitted.emailSent
              ? `A confirmation email with your reference ID has been sent to ${email}.`
              : `Save your reference ID above for follow-up. Confirmation emails will be delivered once outbound email is configured on the server.`}
          </p>
        </div>

        <div className="pt-2">
          <Link
            href={`/schools/${schoolSlug}`}
            className="inline-flex h-10 items-center justify-center border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-foreground/90"
          >
            Return to school profile
          </Link>
        </div>
      </div>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border border-border bg-card p-6 sm:p-7 space-y-6"
      noValidate
    >
      <div className="space-y-1 border-b border-border pb-4">
        <h2 className="font-display text-2xl font-medium text-foreground">
          Submit a claim request
        </h2>
        <p className="text-sm text-muted-foreground">
          {schoolKnownDomain ? (
            <>
              Official school domain on file:{" "}
              <span className="font-mono text-foreground">
                @{schoolKnownDomain}
              </span>
              . Claims using a different email domain require a verification
              document and manual review.
            </>
          ) : (
            <>
              No verified school domain is on file yet, so please attach an
              official authorization document for manual review.
            </>
          )}
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2.5 border border-destructive/40 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="claimant-name"
            className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
          >
            Claimant name *
          </label>
          <input
            id="claimant-name"
            name="claimantName"
            type="text"
            required
            autoComplete="name"
            value={claimantName}
            onChange={(e) => setClaimantName(e.target.value)}
            placeholder="Full name"
            className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="claimant-role"
            className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
          >
            Role at school *
          </label>
          <select
            id="claimant-role"
            name="role"
            required
            value={role}
            onChange={(e) =>
              setRole(e.target.value as (typeof CLAIM_ROLE_OPTIONS)[number])
            }
            className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          >
            {CLAIM_ROLE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="claimant-email"
          className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
        >
          Official school email *
        </label>
        <input
          id="claimant-email"
          name="email"
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder={
            schoolKnownDomain
              ? `principal@${schoolKnownDomain}`
              : "principal@yourschool.edu.in"
          }
          className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
        />
        {domainEvaluated && schoolKnownDomain && (
          <p className="text-xs text-muted-foreground">
            {domainMatches
              ? `Email domain matches @${schoolKnownDomain}. Document upload is optional.`
              : `Email domain (@${emailDomain}) does not match @${schoolKnownDomain}. Document upload is required and this claim will be flagged for manual review.`}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="claim-document"
          className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
        >
          Verification document {requiresDocument ? "*" : "(optional)"}
        </label>
        <label
          htmlFor="claim-document"
          className="flex cursor-pointer flex-col items-start gap-2 border border-dashed border-border bg-muted/15 px-4 py-4 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between"
        >
          <div className="flex items-center gap-3 min-w-0">
            <Upload
              className="h-4 w-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0">
              <p className="truncate text-sm font-medium text-foreground">
                {documentFile
                  ? documentFile.name
                  : "Upload school letterhead or authorization PDF/image"}
              </p>
              <p className="text-xs text-muted-foreground">
                PDF, PNG, JPG, or WebP · Max{" "}
                {Math.round(MAX_CLAIM_DOCUMENT_BYTES / (1024 * 1024))} MB
              </p>
            </div>
          </div>
          <span className="shrink-0 text-xs font-medium text-foreground underline underline-offset-4">
            {documentFile ? "Replace file" : "Choose file"}
          </span>
        </label>
        <input
          id="claim-document"
          name="document"
          type="file"
          accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => handleFileChange(e.target.files?.[0] ?? null)}
        />
      </div>

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
        <p className="text-xs text-muted-foreground">
          Protected against automated abuse (max 5 submissions per hour per
          network).
          {recaptchaSiteKey ? " Secured by reCAPTCHA v3." : ""}
        </p>

        <button
          type="submit"
          disabled={submitting}
          className="inline-flex h-10 shrink-0 items-center justify-center gap-2 border border-foreground bg-foreground px-6 text-sm font-medium text-background transition-colors hover:bg-foreground/90 disabled:cursor-not-allowed disabled:opacity-60 whitespace-nowrap"
        >
          {submitting && (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
          {submitting ? "Submitting claim…" : "Submit claim"}
        </button>
      </div>
    </form>
  );
}
