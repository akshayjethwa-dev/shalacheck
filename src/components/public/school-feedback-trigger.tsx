"use client";

import { useEffect, useId, useState } from "react";
import { CheckCircle2, Flag, MessageSquarePlus, Paperclip, X } from "lucide-react";
import {
  ALLOWED_FLAG_EVIDENCE_TYPES,
  MAX_FLAG_EVIDENCE_BYTES,
} from "@/lib/flags/data-flag";
import type { SchoolTabId } from "@/lib/schools/tabs";

interface SchoolFeedbackTriggerProps {
  schoolSlug: string;
  schoolName: string;
  section: SchoolTabId;
  mode: "flag" | "review";
  label: string;
  blockRef?: string;
  variant?: "primary" | "outline" | "link";
}

export function SchoolFeedbackTrigger({
  schoolSlug,
  schoolName,
  section,
  mode,
  label,
  blockRef,
  variant = "outline",
}: SchoolFeedbackTriggerProps) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const [contact, setContact] = useState("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ticketId, setTicketId] = useState<string | null>(null);

  const titleId = useId();
  const messageId = useId();
  const contactId = useId();
  const fileId = useId();

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const resetAndClose = () => {
    setOpen(false);
    setError(null);
    if (ticketId) {
      setMessage("");
      setContact("");
      setEvidenceFile(null);
      setTicketId(null);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setEvidenceFile(null);
      return;
    }
    if (file.size > MAX_FLAG_EVIDENCE_BYTES) {
      setError("Evidence file must be 450 KB or smaller (PDF, PNG, JPG, or WebP).");
      e.target.value = "";
      return;
    }
    const allowed = new Set<string>(ALLOWED_FLAG_EVIDENCE_TYPES);
    if (!allowed.has(file.type)) {
      setError("Only PDF, PNG, JPEG, or WebP files are accepted.");
      e.target.value = "";
      return;
    }
    setEvidenceFile(file);
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setError(null);

    if (message.trim().length < 10) {
      setError("Please share at least 10 characters so our editors can verify it.");
      return;
    }

    setSubmitting(true);
    try {
      let res: Response;
      if (mode === "flag") {
        const fd = new FormData();
        fd.append("kind", "flag");
        fd.append("section", section);
        if (blockRef) fd.append("blockRef", blockRef);
        fd.append("message", message.trim());
        if (contact.trim()) {
          fd.append("contact", contact.trim());
          if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.trim())) {
            fd.append("contactEmail", contact.trim());
          }
        }
        if (evidenceFile) {
          fd.append("evidence", evidenceFile);
        }
        res = await fetch(
          `/api/schools/${encodeURIComponent(schoolSlug)}/feedback`,
          { method: "POST", body: fd }
        );
      } else {
        res = await fetch(
          `/api/schools/${encodeURIComponent(schoolSlug)}/feedback`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              kind: mode,
              section,
              message: message.trim(),
              contactEmail: contact.trim(),
            }),
          }
        );
      }

      const data = (await res.json()) as {
        ok?: boolean;
        id?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setError(data.error || "Could not submit right now. Please try again.");
        return;
      }
      setTicketId(data.id ?? "submitted");
    } catch {
      setError("Network error while submitting. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  const triggerClassName =
    variant === "primary"
      ? "inline-flex h-10 items-center justify-center gap-1.5 border border-foreground bg-foreground px-4 text-sm font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap"
      : variant === "link"
        ? "inline-flex items-center gap-1.5 text-xs font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground whitespace-nowrap"
        : "inline-flex h-9 items-center justify-center gap-1.5 border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap";

  const Icon = mode === "review" ? MessageSquarePlus : Flag;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={triggerClassName}
      >
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>{label}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onClick={resetAndClose}
          role="dialog"
          aria-modal="true"
          aria-labelledby={titleId}
        >
          <div
            className="w-full max-w-lg border border-border bg-background p-6 shadow-lg"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-4 border-b border-border pb-4">
              <div className="space-y-1">
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  {mode === "review" ? "Parent experience" : "Data correction"}
                </p>
                <h2
                  id={titleId}
                  className="font-display text-xl font-medium text-foreground"
                >
                  {mode === "review"
                    ? `Share experience at ${schoolName}`
                    : "Flag incorrect data"}
                </h2>
                {mode === "flag" && blockRef && (
                  <p className="text-xs text-muted-foreground">
                    Block: {blockRef}
                  </p>
                )}
              </div>
              <button
                type="button"
                aria-label="Close dialog"
                onClick={resetAndClose}
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center border border-border text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            {ticketId ? (
              <div className="space-y-4 py-6 text-sm">
                <div className="flex items-start gap-2.5 border border-emerald-200 bg-emerald-50 p-4 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200">
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0"
                    aria-hidden="true"
                  />
                  <div className="space-y-1">
                    <p>
                      {mode === "review"
                        ? "Thank you. Your submission has been queued for verification before appearing on the public profile."
                        : "Thank you. Your flag has been queued for admin review — public data will only change after an editor verifies the source."}
                    </p>
                    {mode === "flag" && ticketId !== "submitted" && (
                      <p className="font-mono text-[11px]">
                        Ticket ID: {ticketId}
                      </p>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetAndClose}
                  className="inline-flex h-9 items-center justify-center border border-foreground bg-foreground px-4 text-xs font-medium text-background transition-colors hover:bg-foreground/90"
                >
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <p className="text-xs leading-relaxed text-muted-foreground">
                  {mode === "review"
                    ? "Parent reports are reviewed before publishing to prevent spam and protect accuracy. Avoid including student names or private contact details."
                    : `Tell us what is wrong in the ${section.replace("-", " ")} data for ${schoolName}. Flags create a review ticket and never edit public figures directly.`}
                </p>

                <div className="space-y-1.5">
                  <label
                    htmlFor={messageId}
                    className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                  >
                    {mode === "review" ? "Your experience" : "What is wrong"}
                  </label>
                  <textarea
                    id={messageId}
                    rows={4}
                    required
                    minLength={10}
                    maxLength={1500}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder={
                      mode === "review"
                        ? "Share honest observations on teaching, campus, communication, or fees..."
                        : "Describe the incorrect figure, right value, or official source URL..."
                    }
                    className="w-full border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
                  />
                </div>

                {mode === "flag" && (
                  <div className="space-y-1.5">
                    <label
                      htmlFor={fileId}
                      className="flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                    >
                      <Paperclip className="h-3 w-3" aria-hidden="true" />
                      Evidence upload (optional · PDF/PNG/JPG/WebP, max 450 KB)
                    </label>
                    <input
                      id={fileId}
                      type="file"
                      accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
                      onChange={handleFileChange}
                      className="block w-full text-xs text-muted-foreground file:mr-3 file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground hover:file:bg-muted/80"
                    />
                    {evidenceFile && (
                      <p className="text-[11px] text-foreground">
                        Attached: {evidenceFile.name} (
                        {Math.round(evidenceFile.size / 1024)} KB)
                      </p>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label
                    htmlFor={contactId}
                    className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                  >
                    {mode === "flag"
                      ? "Contact (optional email or phone)"
                      : "Email (optional, for verification follow-up)"}
                  </label>
                  <input
                    id={contactId}
                    type={mode === "flag" ? "text" : "email"}
                    maxLength={120}
                    value={contact}
                    onChange={(e) => setContact(e.target.value)}
                    placeholder={
                      mode === "flag" ? "you@example.com or phone" : "you@example.com"
                    }
                    className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
                  />
                </div>

                {error && (
                  <p
                    role="alert"
                    className="border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                  >
                    {error}
                  </p>
                )}

                <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
                  <button
                    type="button"
                    onClick={resetAndClose}
                    className="inline-flex h-9 items-center justify-center border border-border bg-background px-4 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="inline-flex h-9 items-center justify-center border border-foreground bg-foreground px-4 text-xs font-medium text-background transition-colors hover:bg-foreground/90 disabled:opacity-60"
                  >
                    {submitting
                      ? "Submitting..."
                      : mode === "review"
                        ? "Submit experience"
                        : "Submit flag"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </>
  );
}
