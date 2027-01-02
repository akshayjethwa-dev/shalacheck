"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Flag,
  HelpCircle,
  Loader2,
  MessageSquareText,
  Search,
  Star,
  ThumbsDown,
  ThumbsUp,
  XCircle,
} from "lucide-react";
import {
  postSchoolResponseAsAdmin,
  publishReview,
  rejectReview,
  requestReviewClarification,
  resolveModerationAlert,
  resolveModerationTicket,
} from "@/app/admin/actions/review-moderation-actions";
import {
  CLASS_BAND_LABELS,
  LANGUAGE_LABELS,
  REJECTION_REASON_CATEGORIES,
  REJECTION_REASON_LABELS,
  ROLE_LABELS,
  summarizeRatings,
} from "@/lib/reviews/moderation";
import { SCHOOL_RESPONDER_ROLES } from "@/lib/reviews/school-response";
import type {
  AdminModerationReview,
  ModerationAlert,
  ModerationTicket,
  ReviewerReviewRatings,
  ReviewRejectionReasonCategory,
  SchoolResponderRole,
} from "@/types";

interface ReviewsModerationQueueProps {
  initialReviews: AdminModerationReview[];
  initialAlerts?: ModerationAlert[];
  initialTickets?: ModerationTicket[];
}

type QueueTab = "pending" | "flagged" | "rejected" | "published";

type ActivePanel =
  | { reviewId: string; mode: "reject" }
  | { reviewId: string; mode: "clarify" }
  | { reviewId: string; mode: "confirm_publish" }
  | { reviewId: string; mode: "school_response" }
  | null;

const DIMENSION_LABELS: ReadonlyArray<{
  key: keyof ReviewerReviewRatings;
  label: string;
}> = [
  { key: "teachingQuality", label: "Teaching quality" },
  { key: "teacherAttention", label: "Teacher attention" },
  { key: "safety", label: "Safety" },
  { key: "infrastructure", label: "Infrastructure" },
  { key: "administration", label: "Administration" },
  { key: "valueForMoney", label: "Value for money" },
  { key: "activities", label: "Activities" },
  { key: "transport", label: "Transport" },
];

const YEARS_LABELS: Record<AdminModerationReview["yearsAtSchool"], string> = {
  current: "Current",
  left: "Left",
  alumni: "Alumni",
};

function formatDate(iso: string): string {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
}

function truncateText(text: string, maxLen = 180): string {
  const clean = text.trim();
  if (clean.length <= maxLen) return clean;
  return `${clean.slice(0, maxLen).trimEnd()}…`;
}

export function ReviewsModerationQueue({
  initialReviews,
  initialAlerts = [],
  initialTickets = [],
}: ReviewsModerationQueueProps) {
  const router = useRouter();
  const [reviews, setReviews] = useState<AdminModerationReview[]>(initialReviews);
  const [alerts, setAlerts] = useState<ModerationAlert[]>(initialAlerts);
  const [tickets, setTickets] = useState<ModerationTicket[]>(initialTickets);
  const [tab, setTab] = useState<QueueTab>("pending");
  const [query, setQuery] = useState("");
  const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());

  const [busyId, setBusyId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [rejectCategory, setRejectCategory] =
    useState<ReviewRejectionReasonCategory | "">("");
  const [rejectNote, setRejectNote] = useState("");
  const [clarifyNote, setClarifyNote] = useState("");
  const [responseText, setResponseText] = useState("");
  const [responseRole, setResponseRole] =
    useState<SchoolResponderRole>("Principal");
  const [panelError, setPanelError] = useState<string | null>(null);

  const openAlerts = useMemo(
    () => alerts.filter((a) => a.status === "open"),
    [alerts]
  );
  const openTickets = useMemo(
    () => tickets.filter((t) => t.status === "open"),
    [tickets]
  );

  const handleResolveAlert = async (alert: ModerationAlert) => {
    setFeedback(null);
    setBusyId(alert.id);
    try {
      const res = await resolveModerationAlert(alert.id);
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.error ?? "Could not resolve alert." });
        return;
      }
      setAlerts((prev) =>
        prev.map((a) =>
          a.id === alert.id ? { ...a, status: "resolved" } : a
        )
      );
      setFeedback({
        kind: "success",
        text: `Campaign alert for ${alert.schoolName} marked resolved and logged to auditLog.`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleResolveTicket = async (ticket: ModerationTicket) => {
    setFeedback(null);
    setBusyId(ticket.id);
    try {
      const res = await resolveModerationTicket(ticket.id);
      if (!res.ok) {
        setFeedback({ kind: "error", text: res.error ?? "Could not resolve ticket." });
        return;
      }
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id ? { ...t, status: "resolved" } : t
        )
      );
      setFeedback({
        kind: "success",
        text: `Moderation ticket for ${ticket.schoolName} marked resolved and logged to auditLog.`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handlePostSchoolResponse = async (review: AdminModerationReview) => {
    setPanelError(null);
    if (responseText.trim().length < 20) {
      setPanelError("School response must be at least 20 characters.");
      return;
    }
    setBusyId(review.id);
    try {
      const res = await postSchoolResponseAsAdmin(
        review.id,
        responseText.trim(),
        responseRole
      );
      if (!res.ok || !res.data) {
        setPanelError(res.error ?? "Could not post school response.");
        return;
      }
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? {
                ...r,
                schoolResponse: res.data!.schoolResponse,
                schoolRespondedAt: res.data!.schoolRespondedAt,
                schoolResponderRole: res.data!.schoolResponderRole as SchoolResponderRole,
              }
            : r
        )
      );
      setResponseText("");
      closePanel();
      setFeedback({
        kind: "success",
        text: `Posted School response for ${review.schoolName} and logged to auditLog.`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const counts = useMemo(() => {
    let pending = 0;
    let flagged = 0;
    let rejected = 0;
    let published = 0;
    for (const r of reviews) {
      if (r.status === "pending") {
        pending += 1;
        if (r.isFlagged) flagged += 1;
      } else if (r.status === "rejected") {
        rejected += 1;
      } else if (r.status === "verified") {
        published += 1;
      }
    }
    return { pending, flagged, rejected, published };
  }, [reviews]);

  const visibleReviews = useMemo(() => {
    const q = query.trim().toLowerCase();
    return reviews.filter((r) => {
      if (tab === "pending" && r.status !== "pending") return false;
      if (tab === "flagged" && !(r.status === "pending" && r.isFlagged)) {
        return false;
      }
      if (tab === "rejected" && r.status !== "rejected") return false;
      if (tab === "published" && r.status !== "verified") return false;

      if (!q) return true;
      return (
        r.schoolName.toLowerCase().includes(q) ||
        r.worksWell.toLowerCase().includes(q) ||
        r.couldBeBetter.toLowerCase().includes(q) ||
        r.automatedFlags.some((f) => f.toLowerCase().includes(q)) ||
        ROLE_LABELS[r.role].toLowerCase().includes(q)
      );
    });
  }, [reviews, tab, query]);

  const toggleExpanded = (id: string) => {
    setExpandedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const openPanel = (review: AdminModerationReview, mode: "reject" | "clarify") => {
    setPanelError(null);
    if (
      activePanel &&
      activePanel.reviewId === review.id &&
      activePanel.mode === mode
    ) {
      setActivePanel(null);
      return;
    }
    if (mode === "reject") {
      setRejectCategory(review.moderationReasonCategory ?? "");
      setRejectNote(review.moderationNote ?? "");
    } else {
      setClarifyNote(review.clarificationNote ?? "");
    }
    setActivePanel({ reviewId: review.id, mode });
  };

  const closePanel = () => {
    setActivePanel(null);
    setPanelError(null);
  };

  const handlePublish = async (review: AdminModerationReview) => {
    setFeedback(null);
    setBusyId(review.id);
    try {
      const res = await publishReview(review.id);
      if (!res.ok) {
        setFeedback({
          kind: "error",
          text: res.error ?? "Could not publish review.",
        });
        return;
      }

      const nowIso = new Date().toISOString();
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? {
                ...r,
                status: "verified",
                clarificationRequested: false,
                moderationReasonCategory: undefined,
                moderationNote: undefined,
                moderatedAt: nowIso,
                updatedAt: nowIso,
              }
            : r
        )
      );
      if (activePanel?.reviewId === review.id) closePanel();
      setFeedback({
        kind: "success",
        text: `Published review for ${review.schoolName}. Audit log entry recorded${
          res.data?.aggregateRecomputed
            ? " and parent score recomputed."
            : "."
        }`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleRejectConfirm = async (review: AdminModerationReview) => {
    setPanelError(null);
    if (!rejectCategory) {
      setPanelError("Select a rejection reason category.");
      return;
    }

    setFeedback(null);
    setBusyId(review.id);
    try {
      const cleanNote = rejectNote.trim();
      const res = await rejectReview(
        review.id,
        rejectCategory,
        cleanNote || undefined
      );
      if (!res.ok) {
        setPanelError(res.error ?? "Could not reject review.");
        return;
      }

      const nowIso = new Date().toISOString();
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? {
                ...r,
                status: "rejected",
                moderationReasonCategory: rejectCategory,
                moderationNote: cleanNote || undefined,
                clarificationRequested: false,
                moderatedAt: nowIso,
                updatedAt: nowIso,
              }
            : r
        )
      );
      closePanel();
      setRejectCategory("");
      setRejectNote("");
      setFeedback({
        kind: "success",
        text: `Rejected review for ${review.schoolName} (${REJECTION_REASON_LABELS[rejectCategory]}). Audit log entry recorded${
          res.data?.aggregateRecomputed
            ? " and parent score recomputed."
            : "."
        }`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const handleClarificationConfirm = async (review: AdminModerationReview) => {
    setPanelError(null);
    const cleanNote = clarifyNote.trim();
    if (cleanNote.length < 10) {
      setPanelError(
        "Enter a clear clarification request (at least 10 characters)."
      );
      return;
    }

    setFeedback(null);
    setBusyId(review.id);
    try {
      const res = await requestReviewClarification(review.id, cleanNote);
      if (!res.ok) {
        setPanelError(res.error ?? "Could not request clarification.");
        return;
      }

      const nowIso = new Date().toISOString();
      setReviews((prev) =>
        prev.map((r) =>
          r.id === review.id
            ? {
                ...r,
                status: "pending",
                clarificationRequested: true,
                clarificationNote: cleanNote,
                clarificationRequestedAt: nowIso,
                moderatedAt: nowIso,
                updatedAt: nowIso,
              }
            : r
        )
      );
      closePanel();
      setClarifyNote("");
      setFeedback({
        kind: "success",
        text: `Clarification requested for ${review.schoolName}. Review held in Pending and audit log entry recorded.`,
      });
      router.refresh();
    } finally {
      setBusyId(null);
    }
  };

  const tabs: Array<{ key: QueueTab; label: string; count: number }> = [
    { key: "pending", label: "Pending", count: counts.pending },
    { key: "flagged", label: "Flagged", count: counts.flagged },
    { key: "rejected", label: "Rejected", count: counts.rejected },
    { key: "published", label: "Published", count: counts.published },
  ];

  return (
    <div className="space-y-5">
      {openAlerts.length > 0 && (
        <section
          aria-label="Coordinated campaign alerts"
          className="space-y-3 rounded-lg border border-destructive/40 bg-destructive/5 p-4"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-destructive">
            <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Coordinated campaign alerts ({openAlerts.length})
            </span>
          </div>
          <div className="space-y-2.5">
            {openAlerts.map((alert) => (
              <div
                key={alert.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-destructive/25 bg-background p-3 text-xs"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <p className="font-semibold text-foreground">
                    {alert.schoolName}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {alert.reviewIds.length} reviews involved ·{" "}
                      {formatDate(alert.detectedAt)}
                    </span>
                  </p>
                  <p className="text-muted-foreground">{alert.summary}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setTab("flagged");
                      setQuery(alert.schoolName);
                    }}
                    className="rounded border border-border bg-background px-2.5 py-1 font-medium text-foreground hover:bg-muted"
                  >
                    Filter reviews
                  </button>
                  <button
                    type="button"
                    disabled={busyId === alert.id}
                    onClick={() => void handleResolveAlert(alert)}
                    className="rounded bg-foreground px-2.5 py-1 font-medium text-background hover:opacity-90 disabled:opacity-50"
                  >
                    Mark resolved
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {openTickets.length > 0 && (
        <section
          aria-label="Open moderation tickets"
          className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/50 p-4 dark:border-amber-800/70 dark:bg-amber-950/20"
        >
          <div className="flex items-center gap-2 text-sm font-semibold text-amber-950 dark:text-amber-200">
            <Flag className="size-4 shrink-0" aria-hidden="true" />
            <span>
              Flagged review moderation tickets ({openTickets.length})
            </span>
          </div>
          <div className="space-y-2.5">
            {openTickets.map((ticket) => (
              <div
                key={ticket.id}
                className="flex flex-wrap items-start justify-between gap-3 rounded-md border border-amber-300/70 bg-background p-3 text-xs"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <p className="font-semibold text-foreground">
                    {ticket.schoolName}{" "}
                    <span className="font-normal text-muted-foreground">
                      · {REJECTION_REASON_LABELS[ticket.reasonCategory]} ·
                      Reported by {ticket.reporterRole} ·{" "}
                      {formatDate(ticket.createdAt)}
                    </span>
                  </p>
                  <p className="text-muted-foreground">{ticket.details}</p>
                </div>
                <button
                  type="button"
                  disabled={busyId === ticket.id}
                  onClick={() => void handleResolveTicket(ticket)}
                  className="shrink-0 rounded bg-foreground px-2.5 py-1 font-medium text-background hover:opacity-90 disabled:opacity-50"
                >
                  Resolve ticket
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
        <div
          role="tablist"
          aria-label="Filter reviews by moderation status"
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

        <label className="relative block w-full sm:w-64">
          <span className="sr-only">Search reviews</span>
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Filter by school, text, or flag..."
            className="w-full rounded-lg border border-input bg-background py-1.5 pl-8 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </label>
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

      {visibleReviews.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center text-sm text-muted-foreground">
          {query.trim()
            ? `No ${tab} reviews match "${query.trim()}".`
            : `No ${tab} reviews in the moderation queue.`}
        </div>
      ) : (
        <div className="space-y-4">
          {visibleReviews.map((review) => {
            const isBusy = busyId === review.id;
            const expanded = expandedIds.has(review.id);
            const summary = summarizeRatings(review.ratings);
            const hasLongText =
              review.worksWell.trim().length > 180 ||
              review.couldBeBetter.trim().length > 180;
            const showRejectPanel =
              activePanel?.reviewId === review.id && activePanel.mode === "reject";
            const showClarifyPanel =
              activePanel?.reviewId === review.id && activePanel.mode === "clarify";

            return (
              <article
                key={review.id}
                className="rounded-lg border border-border bg-card p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1.5 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium ${
                          review.status === "verified"
                            ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
                            : review.status === "rejected"
                              ? "border-destructive/40 bg-destructive/5 text-destructive"
                              : "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                        }`}
                      >
                        {review.status === "verified"
                          ? "Published"
                          : review.status === "rejected"
                            ? "Rejected"
                            : "Pending"}
                      </span>

                      {review.clarificationRequested && (
                        <span className="inline-flex items-center gap-1 rounded border border-sky-300 bg-sky-50 px-2 py-0.5 text-[11px] font-medium text-sky-900 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-200">
                          <HelpCircle className="size-3" aria-hidden="true" />
                          Clarification requested
                        </span>
                      )}

                      {review.hasAllegationKeywords && (
                        <span className="inline-flex items-center gap-1 rounded border border-destructive/50 bg-destructive/10 px-2 py-0.5 text-[11px] font-medium text-destructive">
                          <AlertTriangle className="size-3" aria-hidden="true" />
                          Allegation — human review required
                        </span>
                      )}

                      {review.automatedModeration && review.status === "rejected" && (
                        <span className="inline-flex items-center rounded border border-border bg-muted px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                          Auto-rejected
                        </span>
                      )}

                      {review.maskedProfanity && (
                        <span className="inline-flex items-center rounded border border-amber-300/70 bg-amber-50/70 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200">
                          Profanity masked
                        </span>
                      )}

                      {review.resubmittedAfterRejection && (
                        <span className="inline-flex items-center rounded border border-border bg-muted/60 px-2 py-0.5 text-[11px] font-medium text-foreground">
                          Resubmitted
                        </span>
                      )}

                      <span className="text-muted-foreground">
                        Submitted {formatDate(review.submittedAt)}
                      </span>

                      {review.editedAt && (
                        <span className="text-muted-foreground">
                          · Edited on {formatDate(review.editedAt)}
                        </span>
                      )}
                    </div>

                    <h2 className="text-base font-semibold text-foreground">
                      {review.schoolSlug ? (
                        <Link
                          href={`/schools/${review.schoolSlug}?tab=parent-experience`}
                          className="hover:underline underline-offset-4"
                        >
                          {review.schoolName}
                        </Link>
                      ) : (
                        review.schoolName
                      )}
                    </h2>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      <span>
                        Role:{" "}
                        <strong className="font-medium text-foreground">
                          {ROLE_LABELS[review.role]}
                        </strong>
                      </span>
                      <span>
                        Class band:{" "}
                        <strong className="font-medium text-foreground">
                          {CLASS_BAND_LABELS[review.childClassBand]}
                        </strong>
                      </span>
                      <span>
                        Association:{" "}
                        <strong className="font-medium text-foreground">
                          {YEARS_LABELS[review.yearsAtSchool]}
                        </strong>
                      </span>
                      <span>
                        Language:{" "}
                        <strong className="font-medium text-foreground">
                          {LANGUAGE_LABELS[review.language]}
                        </strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-col items-start sm:items-end gap-1 shrink-0 rounded-md border border-border bg-muted/20 px-3 py-2 text-xs">
                    <div className="flex items-center gap-1.5 font-semibold text-foreground tabular-nums">
                      <Star
                        className="size-3.5 fill-amber-500 text-amber-500"
                        aria-hidden="true"
                      />
                      <span>
                        {summary.avg !== null
                          ? `${summary.avg.toFixed(1)} / 5`
                          : "No ratings"}
                      </span>
                      <span className="font-normal text-muted-foreground">
                        ({summary.count}/8 dims)
                      </span>
                    </div>
                    <div className="flex items-center gap-1 text-muted-foreground">
                      {review.wouldRecommend === "yes" ? (
                        <>
                          <ThumbsUp
                            className="size-3 text-emerald-600 dark:text-emerald-400"
                            aria-hidden="true"
                          />
                          <span>Recommends</span>
                        </>
                      ) : (
                        <>
                          <ThumbsDown
                            className="size-3 text-destructive"
                            aria-hidden="true"
                          />
                          <span>Does not recommend</span>
                        </>
                      )}
                    </div>
                    {typeof review.academicPressure === "number" && (
                      <div className="text-[11px] text-muted-foreground">
                        Pressure: {review.academicPressure}/5 (not scored)
                      </div>
                    )}
                  </div>
                </div>

                {review.automatedFlags.length > 0 && (
                  <div
                    aria-label="Automated flags"
                    className="flex flex-wrap items-center gap-1.5"
                  >
                    {review.automatedFlags.map((flag) => (
                      <span
                        key={flag}
                        className="inline-flex items-center gap-1 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200"
                      >
                        <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                        {flag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="space-y-2.5 text-sm leading-relaxed">
                  {review.worksWell.trim() && (
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        What works well
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap text-foreground">
                        {expanded
                          ? review.worksWell
                          : truncateText(review.worksWell)}
                      </p>
                    </div>
                  )}

                  {review.couldBeBetter.trim() && (
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                        What could be better
                      </p>
                      <p className="mt-0.5 whitespace-pre-wrap text-foreground">
                        {expanded
                          ? review.couldBeBetter
                          : truncateText(review.couldBeBetter)}
                      </p>
                    </div>
                  )}

                  {!review.worksWell.trim() && !review.couldBeBetter.trim() && (
                    <p className="text-xs italic text-muted-foreground">
                      No written comment provided (ratings-only submission).
                    </p>
                  )}

                  {expanded && (
                    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 rounded-md border border-border bg-muted/20 p-3 text-xs sm:grid-cols-4">
                      {DIMENSION_LABELS.map(({ key, label }) => {
                        const val = review.ratings[key];
                        return (
                          <div
                            key={key}
                            className="flex items-center justify-between gap-2"
                          >
                            <span className="text-muted-foreground">{label}</span>
                            <span className="font-mono font-medium tabular-nums text-foreground">
                              {typeof val === "number" ? `${val}/5` : "—"}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => toggleExpanded(review.id)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground transition-colors"
                  >
                    {expanded ? (
                      <>
                        <ChevronUp className="size-3.5" aria-hidden="true" />
                        Show less
                      </>
                    ) : (
                      <>
                        <ChevronDown className="size-3.5" aria-hidden="true" />
                        {hasLongText
                          ? "Read full review & rating breakdown"
                          : "View rating breakdown"}
                      </>
                    )}
                  </button>
                </div>

                {review.status === "rejected" && review.moderationReasonCategory && (
                  <div className="rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-foreground">
                    <span className="font-semibold text-destructive">
                      Rejected — {REJECTION_REASON_LABELS[review.moderationReasonCategory]}
                    </span>
                    {review.moderationNote && (
                      <span className="text-muted-foreground">
                        : {review.moderationNote}
                      </span>
                    )}
                  </div>
                )}

                {review.clarificationRequested && review.clarificationNote && (
                  <div className="rounded-md border border-sky-300/70 bg-sky-50/70 px-3 py-2 text-xs text-sky-950 dark:border-sky-800/70 dark:bg-sky-950/30 dark:text-sky-100">
                    <span className="font-semibold">Clarification requested:</span>{" "}
                    {review.clarificationNote}
                    {review.clarificationRequestedAt && (
                      <span className="text-sky-800/80 dark:text-sky-300/80">
                        {" "}
                        ({formatDate(review.clarificationRequestedAt)})
                      </span>
                    )}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2 border-t border-border pt-3">
                  {review.status !== "verified" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        if (review.hasAllegationKeywords) {
                          setPanelError(null);
                          setActivePanel(
                            activePanel?.reviewId === review.id &&
                              activePanel.mode === "confirm_publish"
                              ? null
                              : { reviewId: review.id, mode: "confirm_publish" }
                          );
                        } else {
                          void handlePublish(review);
                        }
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white transition-colors hover:bg-emerald-700 disabled:opacity-50 whitespace-nowrap"
                    >
                      {isBusy ? (
                        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                      )}
                      Publish
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={isBusy}
                    onClick={() => openPanel(review, "clarify")}
                    className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap ${
                      showClarifyPanel
                        ? "border-sky-500 bg-sky-50 text-sky-900 dark:bg-sky-950/50 dark:text-sky-100"
                        : "border-border bg-background text-foreground hover:bg-muted"
                    }`}
                  >
                    <HelpCircle className="size-3.5" aria-hidden="true" />
                    Request clarification
                  </button>

                  {review.status === "verified" && !review.schoolResponse && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => {
                        setPanelError(null);
                        setResponseText("");
                        setActivePanel(
                          activePanel?.reviewId === review.id &&
                            activePanel.mode === "school_response"
                            ? null
                            : { reviewId: review.id, mode: "school_response" }
                        );
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:bg-muted disabled:opacity-50 whitespace-nowrap"
                    >
                      <MessageSquareText className="size-3.5" aria-hidden="true" />
                      Post school response
                    </button>
                  )}

                  {review.status !== "rejected" && (
                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => openPanel(review, "reject")}
                      className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-medium transition-colors disabled:opacity-50 whitespace-nowrap ${
                        showRejectPanel
                          ? "border-destructive bg-destructive/10 text-destructive"
                          : "border-destructive/40 bg-background text-destructive hover:bg-destructive/5"
                      }`}
                    >
                      <XCircle className="size-3.5" aria-hidden="true" />
                      Reject
                    </button>
                  )}
                </div>

                {review.schoolResponse && (
                  <div className="rounded-md border border-border bg-muted/20 px-3 py-2 text-xs space-y-1">
                    <p className="font-semibold text-foreground">
                      School response{" "}
                      <span className="font-normal text-muted-foreground">
                        · {review.schoolResponderRole ?? "Representative"} ·{" "}
                        {formatDate(review.schoolRespondedAt ?? "")}
                      </span>
                    </p>
                    <p className="text-foreground whitespace-pre-wrap">
                      {review.schoolResponse}
                    </p>
                  </div>
                )}

                {activePanel?.reviewId === review.id &&
                  activePanel.mode === "school_response" && (
                    <div className="space-y-3 rounded-lg border border-border bg-muted/25 p-4">
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-foreground">
                          Post school response (claimed schools only)
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          Moderated for PII, profanity, spam links, and reviewer
                          identity. Does not edit the reviewer&apos;s text or
                          ratings. One response per review.
                        </p>
                      </div>
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-foreground">
                          Responder role
                        </span>
                        <select
                          value={responseRole}
                          onChange={(e) =>
                            setResponseRole(e.target.value as SchoolResponderRole)
                          }
                          className="h-9 w-full sm:w-64 rounded-md border border-input bg-background px-2.5 text-xs text-foreground"
                        >
                          {SCHOOL_RESPONDER_ROLES.map((r) => (
                            <option key={r} value={r}>
                              {r}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-foreground">
                          Response text (min 20 characters)
                        </span>
                        <textarea
                          rows={3}
                          maxLength={1500}
                          value={responseText}
                          onChange={(e) => setResponseText(e.target.value)}
                          placeholder="Write an official, respectful school response..."
                          className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
                        />
                      </label>
                      {panelError && (
                        <p role="alert" className="text-xs font-medium text-destructive">
                          {panelError}
                        </p>
                      )}
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={closePanel}
                          className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePostSchoolResponse(review)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
                        >
                          {isBusy && (
                            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                          )}
                          Publish school response
                        </button>
                      </div>
                    </div>
                  )}

                {activePanel?.reviewId === review.id &&
                  activePanel.mode === "confirm_publish" && (
                    <div className="space-y-3 rounded-lg border border-amber-300 bg-amber-50/70 p-4 dark:border-amber-800/70 dark:bg-amber-950/30">
                      <div className="space-y-1">
                        <h3 className="text-sm font-semibold text-foreground">
                          Confirm human review before publishing
                        </h3>
                        <p className="text-xs text-muted-foreground">
                          This review contains allegation keyword(s)
                          {review.allegationKeywords &&
                          review.allegationKeywords.length > 0
                            ? `: ${review.allegationKeywords.join(", ")}`
                            : ""}
                          . Reviews with allegation keywords never auto-publish
                          and require explicit moderator sign-off, which is
                          recorded in the audit log.
                        </p>
                      </div>
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={closePanel}
                          className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handlePublish(review)}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {isBusy && (
                            <Loader2
                              className="size-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          )}
                          I reviewed this — Publish
                        </button>
                      </div>
                    </div>
                  )}

                {showRejectPanel && (
                  <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        Reject review
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Select a reason category. This decision and reason are
                        permanently recorded in the audit log.
                      </p>
                    </div>

                    <fieldset className="space-y-2">
                      <legend className="text-xs font-medium text-foreground">
                        Reason category
                      </legend>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {REJECTION_REASON_CATEGORIES.map((cat) => {
                          const checked = rejectCategory === cat.value;
                          return (
                            <label
                              key={cat.value}
                              className={`flex cursor-pointer items-start gap-2 rounded-md border p-2.5 text-xs transition-colors ${
                                checked
                                  ? "border-destructive bg-background"
                                  : "border-border bg-background/60 hover:bg-background"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`reject-reason-${review.id}`}
                                value={cat.value}
                                checked={checked}
                                onChange={() => setRejectCategory(cat.value)}
                                className="mt-0.5 accent-destructive"
                              />
                              <span className="space-y-0.5">
                                <span className="block font-medium text-foreground">
                                  {cat.label}
                                </span>
                                <span className="block text-muted-foreground">
                                  {cat.description}
                                </span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </fieldset>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-foreground">
                        Optional moderator note
                      </span>
                      <textarea
                        rows={2}
                        maxLength={500}
                        value={rejectNote}
                        onChange={(e) => setRejectNote(e.target.value)}
                        placeholder="Add brief context for the audit log..."
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </label>

                    {panelError && (
                      <p role="alert" className="text-xs font-medium text-destructive">
                        {panelError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={closePanel}
                        className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleRejectConfirm(review)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-destructive px-3 py-1.5 text-xs font-medium text-destructive-foreground hover:opacity-90 disabled:opacity-50"
                      >
                        {isBusy && (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        )}
                        Confirm reject
                      </button>
                    </div>
                  </div>
                )}

                {showClarifyPanel && (
                  <div className="space-y-3 rounded-lg border border-sky-300/70 bg-sky-50/50 p-4 dark:border-sky-800/70 dark:bg-sky-950/20">
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        Request clarification
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        Holds the review in Pending and logs what needs
                        clarification. If it was published, it will be removed
                        from the live score until re-approved.
                      </p>
                    </div>

                    <label className="block space-y-1">
                      <span className="text-xs font-medium text-foreground">
                        Clarification request (min 10 characters)
                      </span>
                      <textarea
                        rows={3}
                        maxLength={500}
                        value={clarifyNote}
                        onChange={(e) => setClarifyNote(e.target.value)}
                        placeholder="Describe what details should be clarified or removed before publishing..."
                        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                    </label>

                    {panelError && (
                      <p role="alert" className="text-xs font-medium text-destructive">
                        {panelError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={closePanel}
                        className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleClarificationConfirm(review)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-foreground px-3 py-1.5 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
                      >
                        {isBusy && (
                          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                        )}
                        Save clarification request
                      </button>
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
