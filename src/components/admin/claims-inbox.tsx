"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Download,
  FilePlus2,
  Loader2,
  XCircle,
} from "lucide-react";
import {
  approveSchoolClaim,
  rejectSchoolClaim,
} from "@/app/admin/actions/claim-actions";
import type { SchoolClaim } from "@/types";

interface ClaimsInboxProps {
  initialClaims: SchoolClaim[];
}

type StatusTab = "pending" | "approved" | "rejected" | "all";

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function formatDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
}

export function ClaimsInbox({ initialClaims }: ClaimsInboxProps) {
  const router = useRouter();
  const [claims, setClaims] = useState<SchoolClaim[]>(initialClaims);
  const [tab, setTab] = useState<StatusTab>("pending");

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [rejectTarget, setRejectTarget] = useState<SchoolClaim | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [rejectError, setRejectError] = useState<string | null>(null);

  const counts = useMemo(() => {
    const c = { pending: 0, approved: 0, rejected: 0, all: claims.length };
    for (const claim of claims) {
      c[claim.status] += 1;
    }
    return c;
  }, [claims]);

  const visibleClaims = useMemo(() => {
    if (tab === "all") return claims;
    return claims.filter((c) => c.status === tab);
  }, [claims, tab]);

  const handleApprove = async (claim: SchoolClaim) => {
    setFeedback(null);
    setBusyId(claim.id);
    try {
      const res = await approveSchoolClaim(claim.id);
      if (!res.ok) {
        setFeedback({
          kind: "error",
          text: res.error ?? "Could not approve claim.",
        });
        return;
      }

      const nowIso = new Date().toISOString();
      setClaims((prev) =>
        prev.map((c) =>
          c.id === claim.id
            ? { ...c, status: "approved", reviewedAt: nowIso, updatedAt: nowIso }
            : c
        )
      );
      setFeedback({
        kind: "success",
        text: `Approved ${claim.referenceId} (${claim.schoolName}). School marked as claimed and logged to auditLog.${
          res.data?.emailSent ? " Approval email sent." : ""
        }`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectConfirm = async () => {
    if (!rejectTarget) return;
    setRejectError(null);

    if (rejectReason.trim().length < 10) {
      setRejectError("Provide a rejection reason (at least 10 characters).");
      return;
    }

    setBusyId(rejectTarget.id);
    try {
      const res = await rejectSchoolClaim(rejectTarget.id, rejectReason.trim());
      if (!res.ok) {
        setRejectError(res.error ?? "Could not reject claim.");
        return;
      }

      const nowIso = new Date().toISOString();
      const targetRef = rejectTarget.referenceId;
      const targetSchool = rejectTarget.schoolName;
      setClaims((prev) =>
        prev.map((c) =>
          c.id === rejectTarget.id
            ? {
                ...c,
                status: "rejected",
                rejectionReason: rejectReason.trim(),
                reviewedAt: nowIso,
                updatedAt: nowIso,
              }
            : c
        )
      );
      setRejectTarget(null);
      setRejectReason("");
      setFeedback({
        kind: "success",
        text: `Rejected ${targetRef} (${targetSchool}) and logged to auditLog.${
          res.data?.emailSent ? " Rejection email sent." : ""
        }`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const tabs: Array<{ key: StatusTab; label: string; count: number }> = [
    { key: "pending", label: "Pending", count: counts.pending },
    { key: "approved", label: "Approved", count: counts.approved },
    { key: "rejected", label: "Rejected", count: counts.rejected },
    { key: "all", label: "All", count: counts.all },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-3">
        <div
          role="tablist"
          aria-label="Filter claims by status"
          className="flex flex-wrap items-center gap-2"
        >
          {tabs.map((t) => {
            const active = tab === t.key;
            return (
              <button
                key={t.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(t.key)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "bg-foreground text-background"
                    : "bg-muted/50 text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <span>{t.label}</span>
                <span className="font-mono text-xs tabular-nums opacity-80">
                  {t.count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.kind === "error" ? "alert" : "status"}
          className={`flex items-start gap-2.5 rounded-lg border px-4 py-3 text-sm ${
            feedback.kind === "error"
              ? "border-destructive/40 bg-destructive/5 text-destructive"
              : "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/30 dark:text-emerald-200"
          }`}
        >
          {feedback.kind === "error" ? (
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          )}
          <span>{feedback.text}</span>
        </div>
      )}

      {visibleClaims.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center text-sm text-muted-foreground">
          No {tab === "all" ? "" : `${tab} `}school claims in the inbox.
        </div>
      ) : (
        <div className="space-y-4">
          {visibleClaims.map((claim) => {
            const isBusy = busyId === claim.id;
            return (
              <article
                key={claim.id}
                className="rounded-lg border border-border bg-card p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span className="font-mono font-medium text-muted-foreground">
                        {claim.referenceId}
                      </span>
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium capitalize ${
                          claim.status === "approved"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : claim.status === "rejected"
                            ? "border-destructive/40 bg-destructive/5 text-destructive"
                            : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                        }`}
                      >
                        {claim.status}
                      </span>
                      {claim.requiresManualReview && (
                        <span className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                          <AlertTriangle className="size-3" aria-hidden="true" />
                          Manual review (domain mismatch)
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-semibold text-foreground">
                      <Link
                        href={`/schools/${claim.schoolSlug}`}
                        className="hover:underline underline-offset-4"
                      >
                        {claim.schoolName}
                      </Link>
                    </h2>
                    <p className="text-xs text-muted-foreground">
                      Submitted {formatDate(claim.createdAt)} ·{" "}
                      <span className="font-medium text-foreground">
                        {claim.claimantName}
                      </span>{" "}
                      ({claim.role}) ·{" "}
                      <span className="font-mono">{claim.email}</span>
                    </p>
                  </div>

                  {claim.status === "pending" && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleApprove(claim)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-foreground bg-foreground px-3 text-xs font-medium text-background transition-colors hover:bg-foreground/90 disabled:opacity-60 whitespace-nowrap"
                      >
                        {isBusy ? (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        ) : (
                          <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        )}
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectTarget(claim);
                          setRejectReason("");
                          setRejectError(null);
                        }}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-60 whitespace-nowrap"
                      >
                        <XCircle className="size-3.5" aria-hidden="true" />
                        Reject
                      </button>
                    </div>
                  )}

                  {claim.status === "approved" && (
                    <Link
                      href={`/admin/schools/${claim.schoolId}/fees/new?sourceType=SchoolSubmitted`}
                      className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
                    >
                      <FilePlus2 className="size-3.5" aria-hidden="true" />
                      Upload SchoolSubmitted fee circular
                    </Link>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
                  <div>
                    Domain check:{" "}
                    {claim.domainMatch ? (
                      <span className="font-medium text-foreground">
                        Matched (@{claim.schoolKnownDomain})
                      </span>
                    ) : claim.schoolKnownDomain ? (
                      <span>
                        @{claim.emailDomain} vs. @{claim.schoolKnownDomain}
                      </span>
                    ) : (
                      <span>No known school domain on file</span>
                    )}
                  </div>

                  {claim.document ? (
                    <div className="flex items-center gap-2">
                      <span>
                        Document: {claim.document.fileName} (
                        {formatBytes(claim.document.sizeBytes)})
                      </span>
                      {claim.document.storedInline && (
                        <a
                          href={`/api/admin/claims/${claim.id}/document`}
                          className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                        >
                          <Download className="size-3" aria-hidden="true" />
                          Download
                        </a>
                      )}
                    </div>
                  ) : (
                    <span>No document attached</span>
                  )}
                </div>

                {claim.status === "rejected" && claim.rejectionReason && (
                  <p className="rounded border border-destructive/20 bg-destructive/5 px-3 py-2 text-xs text-destructive">
                    <span className="font-medium">Rejection reason:</span>{" "}
                    {claim.rejectionReason}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Reject reason modal */}
      {rejectTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="reject-claim-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-md rounded-lg border border-border bg-card p-6 shadow-lg space-y-4">
            <div className="space-y-1">
              <h3
                id="reject-claim-title"
                className="text-lg font-semibold text-foreground"
              >
                Reject claim {rejectTarget.referenceId}
              </h3>
              <p className="text-xs text-muted-foreground">
                Provide a clear reason for rejecting{" "}
                <span className="font-medium text-foreground">
                  {rejectTarget.claimantName}
                </span>
                &apos;s claim for {rejectTarget.schoolName}. This reason is
                logged and emailed to the claimant.
              </p>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="reject-reason-input"
                className="text-xs font-medium text-foreground"
              >
                Rejection reason *
              </label>
              <textarea
                id="reject-reason-input"
                rows={4}
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                placeholder="e.g., Submitted document is not on official school letterhead or lacks principal signature."
                className="w-full rounded-lg border border-input bg-background p-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
              {rejectError && (
                <p className="text-xs text-destructive">{rejectError}</p>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={busyId === rejectTarget.id}
                onClick={() => setRejectTarget(null)}
                className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === rejectTarget.id}
                onClick={handleRejectConfirm}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-destructive px-4 text-xs font-medium text-white hover:bg-destructive/90 disabled:opacity-60"
              >
                {busyId === rejectTarget.id && (
                  <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                )}
                Confirm rejection
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
