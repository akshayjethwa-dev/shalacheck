"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, MessageSquareText, Save, Trash2 } from "lucide-react";
import {
  SCHOOL_RESPONDER_ROLES,
  validateSchoolResponseText,
} from "@/lib/reviews/school-response";
import { isSchoolClaimed } from "@/lib/facts/school-submitted";
import { postSchoolResponseAsAdmin } from "@/app/admin/actions/review-moderation-actions";
import type { School, SchoolResponderRole } from "@/types";

export interface SchoolResponseReviewItem {
  id: string;
  role: string;
  childClassBand: string;
  yearsAtSchool: string;
  wouldRecommend: "yes" | "no";
  ratings: Record<string, number | undefined>;
  worksWell: string;
  couldBeBetter: string;
  submittedAt: string;
  schoolResponse?: string;
  schoolRespondedAt?: string;
  schoolResponderRole?: SchoolResponderRole;
}

interface DraftState {
  text: string;
  responderRole: SchoolResponderRole;
  savedAt: string;
}

function getDraftKey(schoolId: string, reviewId: string): string {
  return `shalacheck_school_resp_draft:${schoolId}:${reviewId}`;
}

function readDraft(schoolId: string, reviewId: string): DraftState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(getDraftKey(schoolId, reviewId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DraftState>;
    if (!parsed || typeof parsed.text !== "string") return null;
    const role = SCHOOL_RESPONDER_ROLES.includes(
      parsed.responderRole as SchoolResponderRole
    )
      ? (parsed.responderRole as SchoolResponderRole)
      : "Principal";
    return {
      text: parsed.text,
      responderRole: role,
      savedAt: typeof parsed.savedAt === "string" ? parsed.savedAt : "",
    };
  } catch {
    return null;
  }
}

function formatDateLabel(iso: string | undefined): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function computeAverageRating(ratings: Record<string, number | undefined>): string {
  const vals = Object.values(ratings).filter(
    (v): v is number => typeof v === "number" && Number.isFinite(v)
  );
  if (vals.length === 0) return "No ratings";
  const avg = vals.reduce((s, n) => s + n, 0) / vals.length;
  return `${avg.toFixed(1)}/5`;
}

interface SchoolResponsesManagerProps {
  school: School;
  initialReviews: SchoolResponseReviewItem[];
}

export function SchoolResponsesManager({
  school,
  initialReviews,
}: SchoolResponsesManagerProps) {
  const router = useRouter();
  const claimed = isSchoolClaimed(school.claimStatus);

  const [reviews, setReviews] =
    useState<SchoolResponseReviewItem[]>(initialReviews);
  const [filter, setFilter] = useState<"all" | "needs_response" | "responded">(
    "needs_response"
  );
  const [activeReviewId, setActiveReviewId] = useState<string | null>(null);
  const [draftText, setDraftText] = useState("");
  const [responderRole, setResponderRole] =
    useState<SchoolResponderRole>("Principal");
  const [draftSavedNotice, setDraftSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const openDraft = (reviewId: string) => {
    const saved = readDraft(school.id, reviewId);
    setActiveReviewId(reviewId);
    setDraftText(saved?.text ?? "");
    setResponderRole(saved?.responderRole ?? "Principal");
    setDraftSavedNotice(
      saved?.savedAt ? `Draft restored (${formatDateLabel(saved.savedAt)})` : null
    );
    setError(null);
  };

  const handleSaveDraft = (reviewId: string) => {
    const nowIso = new Date().toISOString();
    try {
      const payload: DraftState = {
        text: draftText,
        responderRole,
        savedAt: nowIso,
      };
      window.localStorage.setItem(
        getDraftKey(school.id, reviewId),
        JSON.stringify(payload)
      );
      setDraftSavedNotice(`Draft saved locally (${formatDateLabel(nowIso)})`);
      setError(null);
    } catch {
      setError("Could not save draft in browser storage.");
    }
  };

  const handleClearDraft = (reviewId: string) => {
    try {
      window.localStorage.removeItem(getDraftKey(school.id, reviewId));
    } catch {
      // Ignore storage errors
    }
    setDraftText("");
    setDraftSavedNotice(null);
    setError(null);
  };

  const handleSubmit = async (reviewId: string) => {
    setError(null);
    const mod = validateSchoolResponseText(draftText);
    if (!mod.allowed) {
      setError(mod.error ?? "Response did not pass moderation checks.");
      return;
    }

    setSubmitting(true);
    const res = await postSchoolResponseAsAdmin(
      reviewId,
      draftText,
      responderRole
    );
    setSubmitting(false);

    if (!res.ok || !res.data) {
      setError(res.error ?? "Could not publish school response.");
      return;
    }

    try {
      window.localStorage.removeItem(getDraftKey(school.id, reviewId));
    } catch {
      // Ignore storage errors
    }

    setReviews((prev) =>
      prev.map((r) =>
        r.id === reviewId
          ? {
              ...r,
              schoolResponse: res.data!.schoolResponse,
              schoolRespondedAt: res.data!.schoolRespondedAt,
              schoolResponderRole: res.data!
                .schoolResponderRole as SchoolResponderRole,
            }
          : r
      )
    );
    setActiveReviewId(null);
    setDraftText("");
    setDraftSavedNotice(null);
    router.refresh();
  };

  const needsResponseCount = reviews.filter((r) => !r.schoolResponse).length;
  const respondedCount = reviews.filter((r) => Boolean(r.schoolResponse)).length;

  const filtered = reviews.filter((r) => {
    if (filter === "needs_response") return !r.schoolResponse;
    if (filter === "responded") return Boolean(r.schoolResponse);
    return true;
  });

  const livePreview =
    activeReviewId && draftText.trim().length > 0
      ? validateSchoolResponseText(draftText)
      : null;

  return (
    <div className="space-y-6">
      {!claimed && (
        <div className="border border-border bg-card p-5 space-y-1">
          <h2 className="text-sm font-semibold text-foreground">
            Claim required before posting responses
          </h2>
          <p className="text-xs text-muted-foreground">
            Only claimed or verified schools can publish official responses to
            reviews. Approve a school claim first to unlock right-of-reply
            submission.
          </p>
        </div>
      )}

      {/* Filter bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex border border-border bg-muted/40 p-0.5">
          {(
            [
              ["needs_response", `Needs response (${needsResponseCount})`],
              ["responded", `Responded (${respondedCount})`],
              ["all", `All published (${reviews.length})`],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              aria-pressed={filter === id}
              className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === id
                  ? "bg-background text-foreground"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Read-only reviews · one moderated response per review · no reviewer
          identity shown
        </p>
      </div>

      {filtered.length === 0 ? (
        <div className="border border-border bg-card px-6 py-10 text-center text-sm text-muted-foreground">
          No published reviews match this filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((review) => {
            const isOpen = activeReviewId === review.id;
            return (
              <article
                key={review.id}
                className="border border-border bg-card p-5 space-y-4"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                    <span className="font-semibold capitalize text-foreground">
                      {review.role}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{review.childClassBand.replace(/_/g, " ")}</span>
                    <span aria-hidden="true">·</span>
                    <span>{review.yearsAtSchool}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums text-foreground">
                      {computeAverageRating(review.ratings)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {review.wouldRecommend === "yes"
                        ? "Would recommend"
                        : "Would not recommend"}
                    </span>
                  </div>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {formatDateLabel(review.submittedAt)}
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-4 text-sm sm:grid-cols-2">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">
                      What works well
                    </p>
                    <p className="whitespace-pre-wrap text-foreground">
                      {review.worksWell}
                    </p>
                  </div>
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-muted-foreground">
                      What could be better
                    </p>
                    <p className="whitespace-pre-wrap text-foreground">
                      {review.couldBeBetter}
                    </p>
                  </div>
                </div>

                {review.schoolResponse ? (
                  <div className="border border-border bg-muted/20 p-4 space-y-1.5">
                    <p className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <CheckCircle2 className="size-3.5 text-emerald-700" aria-hidden="true" />
                      <span>School response</span>
                      <span className="font-normal text-muted-foreground">
                        · {review.schoolResponderRole ?? "Authorized Representative"} ·{" "}
                        {formatDateLabel(review.schoolRespondedAt)}
                      </span>
                    </p>
                    <p className="whitespace-pre-wrap text-sm text-foreground">
                      {review.schoolResponse}
                    </p>
                  </div>
                ) : !isOpen ? (
                  <div className="pt-1">
                    <button
                      type="button"
                      disabled={!claimed}
                      onClick={() => openDraft(review.id)}
                      className="inline-flex h-9 items-center gap-1.5 border border-foreground bg-foreground px-3.5 text-xs font-medium text-background transition-colors hover:bg-foreground/90 disabled:opacity-40"
                    >
                      <MessageSquareText className="size-3.5" aria-hidden="true" />
                      <span>Draft school response</span>
                    </button>
                  </div>
                ) : (
                  <div className="space-y-4 border border-border bg-muted/20 p-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-foreground">
                        Draft official school response
                      </h3>
                      {draftSavedNotice && (
                        <span className="text-[11px] text-muted-foreground">
                          {draftSavedNotice}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                      <label className="space-y-1">
                        <span className="text-xs font-medium text-foreground">
                          Responder role
                        </span>
                        <select
                          value={responderRole}
                          onChange={(e) =>
                            setResponderRole(
                              e.target.value as SchoolResponderRole
                            )
                          }
                          className="h-9 w-full border border-input bg-background px-3 text-xs text-foreground"
                        >
                          {SCHOOL_RESPONDER_ROLES.map((role) => (
                            <option key={role} value={role}>
                              {role}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="flex items-end text-[11px] text-muted-foreground">
                        Checked automatically for PII, reviewer identity,
                        profanity, and spam links.
                      </div>
                    </div>

                    <label className="block space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-foreground">
                          Response text
                        </span>
                        <span className="font-mono text-muted-foreground tabular-nums">
                          {draftText.length} / 1500
                        </span>
                      </div>
                      <textarea
                        rows={4}
                        maxLength={1500}
                        value={draftText}
                        onChange={(e) => {
                          setDraftText(e.target.value);
                          if (error) setError(null);
                        }}
                        placeholder="Write a respectful, factual response addressing the points raised without identifying the reviewer or any student..."
                        className="w-full border border-input bg-background px-3 py-2 text-sm text-foreground"
                      />
                    </label>

                    {livePreview && (
                      <div className="border border-border bg-background p-3 space-y-1 text-xs">
                        <p className="font-medium text-muted-foreground">
                          Public preview · School response · {responderRole}
                        </p>
                        {livePreview.allowed ? (
                          <p className="whitespace-pre-wrap text-foreground">
                            {livePreview.sanitizedText}
                          </p>
                        ) : (
                          <p className="text-destructive">
                            Moderation check: {livePreview.error}
                          </p>
                        )}
                      </div>
                    )}

                    {error && (
                      <p
                        role="alert"
                        className="border border-destructive/30 bg-destructive/10 px-3 py-2 text-xs text-destructive"
                      >
                        {error}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleSaveDraft(review.id)}
                          className="inline-flex h-8 items-center gap-1.5 border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          <Save className="size-3.5" aria-hidden="true" />
                          <span>Save draft</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleClearDraft(review.id)}
                          className="inline-flex h-8 items-center gap-1.5 border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-foreground"
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          <span>Clear</span>
                        </button>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveReviewId(null);
                            setError(null);
                          }}
                          className="h-8 border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => void handleSubmit(review.id)}
                          className="h-8 border border-foreground bg-foreground px-3.5 text-xs font-medium text-background hover:bg-foreground/90 disabled:opacity-50"
                        >
                          {submitting ? "Submitting…" : "Submit school response"}
                        </button>
                      </div>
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
