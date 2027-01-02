"use client";

import { useEffect, useId, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Flag,
  Loader2,
  MessageSquareText,
  RotateCcw,
  Star,
  ThumbsUp,
} from "lucide-react";
import {
  CLASS_BAND_LABELS,
  LANGUAGE_LABELS,
  REJECTION_REASON_CATEGORIES,
  ROLE_LABELS,
  summarizeRatings,
} from "@/lib/reviews/moderation";
import {
  isCommunityRole,
  isOlderReview,
} from "@/lib/reviews/bayesian-aggregate";
import {
  HOMEWORK_LOAD_LABELS,
  TEACHER_CHANGES_LABELS,
  TRANSPORT_MODE_LABELS,
} from "@/lib/reviews/operational-aggregate";
import {
  DEFAULT_REVIEW_LIST_QUERY,
  REVIEW_CLASS_BAND_FILTER_OPTIONS,
  REVIEW_RATING_FILTER_OPTIONS,
  REVIEW_ROLE_FILTER_OPTIONS,
  REVIEW_SORT_OPTIONS,
  applyReviewListQuery,
  buildReviewListSearchParams,
  parseReviewListQuery,
  type ReviewClassBandFilter,
  type ReviewListQueryState,
  type ReviewRatingFilter,
  type ReviewRoleFilter,
  type ReviewSortKey,
} from "@/lib/reviews/list-query";
import { SCORED_RATING_DIMENSIONS } from "@/lib/schemas/review";
import type {
  PublicSchoolReview,
  ReviewRejectionReasonCategory,
} from "@/types";

interface PublishedReviewsListProps {
  schoolSlug: string;
  schoolName: string;
  initialReviews: PublicSchoolReview[];
  initialQuery?: ReviewListQueryState;
  referenceMs?: number;
}

function formatDate(iso: string | undefined): string {
  if (!iso) return "—";
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms) || ms <= 0) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(ms));
}

export function PublishedReviewsList({
  schoolSlug,
  schoolName,
  initialReviews,
  initialQuery,
  referenceMs,
}: PublishedReviewsListProps) {
  const idPrefix = useId();
  const [reviews, setReviews] = useState<PublicSchoolReview[]>(initialReviews);
  const [query, setQuery] = useState<ReviewListQueryState>(
    initialQuery ?? DEFAULT_REVIEW_LIST_QUERY
  );
  const [votingId, setVotingId] = useState<string | null>(null);
  const [voteNotice, setVoteNotice] = useState<{
    reviewId: string;
    kind: "info" | "error";
    text: string;
    showVerifyLink?: boolean;
  } | null>(null);

  const [flaggingId, setFlaggingId] = useState<string | null>(null);
  const [flagReason, setFlagReason] =
    useState<ReviewRejectionReasonCategory>("unsupported_allegation");
  const [flagRole, setFlagRole] = useState<
    "Principal" | "Trustee" | "Administrator" | "Staff" | "Parent" | "Other"
  >("Administrator");
  const [flagDetails, setFlagDetails] = useState("");
  const [flagBusy, setFlagBusy] = useState(false);
  const [flagMessage, setFlagMessage] = useState<{
    reviewId: string;
    kind: "success" | "error";
    text: string;
  } | null>(null);

  const handleHelpfulVote = async (review: PublicSchoolReview) => {
    if (review.viewerVotedHelpful) return;
    setVoteNotice(null);
    setVotingId(review.id);
    try {
      const res = await fetch(
        `/api/schools/${encodeURIComponent(schoolSlug)}/reviews/${encodeURIComponent(review.id)}/helpful`,
        {
          method: "POST",
          headers: { "X-Requested-With": "shalacheck" },
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        helpfulCount?: number;
        alreadyVoted?: boolean;
        error?: string;
      };

      if (res.status === 401) {
        setVoteNotice({
          reviewId: review.id,
          kind: "info",
          text: "Verify your phone number once to mark reviews as helpful.",
          showVerifyLink: true,
        });
        return;
      }

      if (!res.ok || !data.ok) {
        setVoteNotice({
          reviewId: review.id,
          kind: "error",
          text: data.error || "Could not record helpful vote.",
        });
        return;
      }

      setReviews((prev) =>
        prev.map((item) =>
          item.id === review.id
            ? {
                ...item,
                helpfulCount:
                  typeof data.helpfulCount === "number"
                    ? data.helpfulCount
                    : item.helpfulCount + 1,
                viewerVotedHelpful: true,
              }
            : item
        )
      );
      if (data.alreadyVoted) {
        setVoteNotice({
          reviewId: review.id,
          kind: "info",
          text: "You already marked this review as helpful.",
        });
      }
    } catch {
      setVoteNotice({
        reviewId: review.id,
        kind: "error",
        text: "Network error while saving your vote.",
      });
    } finally {
      setVotingId(null);
    }
  };

  const handleFlagSubmit = async (reviewId: string) => {
    setFlagMessage(null);
    if (flagDetails.trim().length < 10) {
      setFlagMessage({
        reviewId,
        kind: "error",
        text: "Provide brief context (at least 10 characters).",
      });
      return;
    }

    setFlagBusy(true);
    try {
      const res = await fetch(
        `/api/schools/${encodeURIComponent(schoolSlug)}/reviews/${encodeURIComponent(reviewId)}/flag`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "shalacheck",
          },
          body: JSON.stringify({
            reasonCategory: flagReason,
            reporterRole: flagRole,
            details: flagDetails.trim(),
          }),
        }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        message?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setFlagMessage({
          reviewId,
          kind: "error",
          text: data.error || "Could not submit moderation ticket.",
        });
        return;
      }

      setFlagDetails("");
      setFlaggingId(null);
      setFlagMessage({
        reviewId,
        kind: "success",
        text:
          data.message ||
          "Moderation ticket submitted. Flagging never deletes or hides a review automatically.",
      });
    } catch {
      setFlagMessage({
        reviewId,
        kind: "error",
        text: "Network error while submitting moderation ticket.",
      });
    } finally {
      setFlagBusy(false);
    }
  };

  // Keep query state synced with browser back/forward navigation.
  useEffect(() => {
    const syncFromUrl = () => {
      setQuery(parseReviewListQuery(new URLSearchParams(window.location.search)));
    };
    window.addEventListener("popstate", syncFromUrl);
    return () => window.removeEventListener("popstate", syncFromUrl);
  }, []);

  const updateQuery = (patch: Partial<ReviewListQueryState>) => {
    const next: ReviewListQueryState = { ...query, ...patch };
    setQuery(next);
    if (typeof window !== "undefined") {
      const params = buildReviewListSearchParams(window.location.search, next);
      const qs = params.toString();
      const url = qs
        ? `${window.location.pathname}?${qs}${window.location.hash}`
        : `${window.location.pathname}${window.location.hash}`;
      window.history.replaceState(window.history.state, "", url);
    }
  };

  const resetFilters = () => {
    updateQuery(DEFAULT_REVIEW_LIST_QUERY);
  };

  const paginated = useMemo(
    () => applyReviewListQuery(reviews, query),
    [reviews, query]
  );

  if (reviews.length === 0) return null;

  const hasActiveFilters =
    query.sort !== "recent" ||
    query.role !== "all" ||
    query.classBand !== "all" ||
    query.rating !== "all";

  return (
    <section
      aria-labelledby="published-parent-reviews-heading"
      className="space-y-4"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <div className="space-y-0.5">
          <h3
            id="published-parent-reviews-heading"
            className="font-display text-xl font-medium text-foreground"
          >
            Published reviews ({reviews.length})
          </h3>
          <p className="text-xs text-muted-foreground tabular-nums">
            {paginated.totalFiltered === 0
              ? "No reviews match your current filters."
              : `Showing ${paginated.startIndex}–${paginated.endIndex} of ${paginated.totalFiltered} matching ${paginated.totalFiltered === 1 ? "review" : "reviews"}`}
          </p>
        </div>
        <p className="text-xs text-muted-foreground">
          Anonymous, moderated reviews ·{" "}
          <Link
            href="/how-we-verify#no-pay-to-delete"
            className="underline underline-offset-4 hover:text-foreground"
          >
            No-pay-to-delete policy
          </Link>
        </p>
      </div>

      {/* Deep-linkable sort & filter controls */}
      <div className="border border-border bg-muted/15 p-4 space-y-3">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <label htmlFor={`${idPrefix}-sort`} className="block space-y-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Sort by
            </span>
            <select
              id={`${idPrefix}-sort`}
              value={query.sort}
              onChange={(e) =>
                updateQuery({
                  sort: e.target.value as ReviewSortKey,
                  page: 1,
                })
              }
              className="h-9 w-full border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              {REVIEW_SORT_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor={`${idPrefix}-role`} className="block space-y-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Role
            </span>
            <select
              id={`${idPrefix}-role`}
              value={query.role}
              onChange={(e) =>
                updateQuery({
                  role: e.target.value as ReviewRoleFilter,
                  page: 1,
                })
              }
              className="h-9 w-full border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              {REVIEW_ROLE_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor={`${idPrefix}-class-band`} className="block space-y-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Class band
            </span>
            <select
              id={`${idPrefix}-class-band`}
              value={query.classBand}
              onChange={(e) =>
                updateQuery({
                  classBand: e.target.value as ReviewClassBandFilter,
                  page: 1,
                })
              }
              className="h-9 w-full border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              {REVIEW_CLASS_BAND_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor={`${idPrefix}-rating`} className="block space-y-1">
            <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              Rating
            </span>
            <select
              id={`${idPrefix}-rating`}
              value={query.rating}
              onChange={(e) =>
                updateQuery({
                  rating: e.target.value as ReviewRatingFilter,
                  page: 1,
                })
              }
              className="h-9 w-full border border-input bg-background px-2.5 text-xs text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              {REVIEW_RATING_FILTER_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {hasActiveFilters && (
          <div className="flex justify-end">
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              <RotateCcw className="size-3" aria-hidden="true" />
              Reset filters &amp; sort
            </button>
          </div>
        )}
      </div>

      {paginated.items.length === 0 ? (
        <div className="border border-dashed border-border bg-card p-8 text-center space-y-3">
          <p className="text-sm font-medium text-foreground">
            No reviews match the selected filters.
          </p>
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex h-9 items-center gap-1.5 border border-foreground bg-foreground px-4 text-xs font-medium text-background hover:bg-foreground/90"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            Reset filters
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {paginated.items.map((review) => {
            const summary = summarizeRatings(review.ratings);
            const isVoting = votingId === review.id;
            const showFlagForm = flaggingId === review.id;
            const isCommunity = isCommunityRole(review.role);
            const older = isOlderReview(review.createdAt, referenceMs);
            const ratedDimensions = SCORED_RATING_DIMENSIONS.filter(
              (dim) =>
                typeof review.ratings[dim.key] === "number" &&
                review.ratings[dim.key]! >= 1 &&
                review.ratings[dim.key]! <= 5
            );

            return (
              <article
                key={review.id}
                className="border border-border bg-card p-5 sm:p-6 space-y-4"
              >
              <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                    <span className="border border-border bg-muted/40 px-2 py-0.5 font-medium text-foreground">
                      {ROLE_LABELS[review.role]}
                    </span>
                    {isCommunity ? (
                      <span className="border border-border bg-muted/30 px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                        Community · not in Parent Score
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 border border-emerald-300 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200">
                        <CheckCircle2 className="size-2.5" aria-hidden="true" />
                        Verified parent
                      </span>
                    )}
                    <span>· {CLASS_BAND_LABELS[review.childClassBand]}</span>
                    <span>· {LANGUAGE_LABELS[review.language]}</span>
                    <span>· {formatDate(review.createdAt)}</span>
                    {older && (
                      <span className="border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
                        Older review
                      </span>
                    )}
                  </div>
                  {(review.editedAt || review.editedAfterSchoolResponse) && (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[11px] text-muted-foreground">
                      {review.editedAt && (
                        <span>Edited on {formatDate(review.editedAt)}</span>
                      )}
                      {review.editedAfterSchoolResponse && (
                        <span className="text-amber-800 dark:text-amber-300 font-medium">
                          Edited after school response
                        </span>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex items-center gap-2 text-xs">
                  {summary.avg !== null && (
                    <span className="inline-flex items-center gap-1 font-mono font-semibold tabular-nums text-foreground">
                      <Star
                        className="size-3.5 fill-amber-500 text-amber-500"
                        aria-hidden="true"
                      />
                      {summary.avg.toFixed(1)}/5
                    </span>
                  )}
                  <span className="text-muted-foreground">
                    ·{" "}
                    {review.wouldRecommend === "yes"
                      ? "Recommends"
                      : "Does not recommend"}
                  </span>
                </div>
              </div>

              {ratedDimensions.length > 0 && (
                <div className="flex flex-wrap gap-x-4 gap-y-1.5 border border-border bg-muted/15 px-3 py-2 text-[11px]">
                  {ratedDimensions.map((dim) => (
                    <span
                      key={dim.key}
                      className="inline-flex items-center gap-1 text-muted-foreground"
                    >
                      <span>{dim.label}:</span>
                      <span className="font-mono font-semibold text-foreground tabular-nums">
                        {review.ratings[dim.key]}/5
                      </span>
                    </span>
                  ))}
                </div>
              )}

              <div className="space-y-3 text-sm leading-relaxed">
                {review.worksWell.trim() && (
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                      What works well
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-foreground">
                      {review.worksWell}
                    </p>
                  </div>
                )}

                {review.couldBeBetter.trim() && (
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                      What could be better
                    </p>
                    <p className="mt-1 whitespace-pre-wrap text-foreground">
                      {review.couldBeBetter}
                    </p>
                  </div>
                )}

                {typeof review.academicPressure === "number" && (
                  <p className="text-xs text-muted-foreground">
                    Academic pressure: {review.academicPressure}/5 (preference
                    only — not scored)
                  </p>
                )}

                {review.operational && (
                  <div className="border-t border-border pt-2.5 space-y-1">
                    <p className="text-[11px] font-medium text-muted-foreground">
                      Day-to-day reality (not in star ratings)
                    </p>
                    <p className="text-xs text-foreground">
                      {[
                        review.operational.commuteMinutes !== undefined
                          ? `Commute: ${review.operational.commuteMinutes} min`
                          : null,
                        review.operational.transportMode
                          ? `Transport: ${TRANSPORT_MODE_LABELS[review.operational.transportMode]}`
                          : null,
                        review.operational.homeworkLoad
                          ? `Homework: ${HOMEWORK_LOAD_LABELS[review.operational.homeworkLoad]}`
                          : null,
                        review.operational.teacherChanges
                          ? `Teacher changes: ${TEACHER_CHANGES_LABELS[review.operational.teacherChanges]}`
                          : null,
                        review.operational.campusSecurity !== undefined
                          ? `Security: ${review.operational.campusSecurity}/5`
                          : null,
                        review.operational.washroomCleanliness !== undefined
                          ? `Washrooms: ${review.operational.washroomCleanliness}/5`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                )}
              </div>

              {/* School right of reply */}
              {review.schoolResponse && (
                <div className="border-l-2 border-foreground/40 bg-muted/25 px-4 py-3 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                      <MessageSquareText
                        className="size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                      School response
                    </span>
                    <span className="text-muted-foreground">
                      {review.schoolResponderRole
                        ? `${review.schoolResponderRole} · `
                        : ""}
                      {formatDate(review.schoolRespondedAt)}
                    </span>
                  </div>
                  <p className="text-sm leading-relaxed whitespace-pre-wrap text-foreground">
                    {review.schoolResponse}
                  </p>
                </div>
              )}

              {/* Actions: Helpful (upvote only, no downvote in v1) + Flag ticket */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                <button
                  type="button"
                  disabled={isVoting || Boolean(review.viewerVotedHelpful)}
                  onClick={() => void handleHelpfulVote(review)}
                  className={`inline-flex h-8 items-center gap-1.5 border px-3 text-xs font-medium transition-colors ${
                    review.viewerVotedHelpful
                      ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/30 dark:text-emerald-200"
                      : "border-border bg-background text-foreground hover:bg-muted"
                  } disabled:cursor-default`}
                >
                  {isVoting ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <ThumbsUp className="size-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {review.viewerVotedHelpful ? "Helpful" : "Mark helpful"}
                  </span>
                  <span className="font-mono tabular-nums opacity-80">
                    ({review.helpfulCount})
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setFlagMessage(null);
                    setFlaggingId(showFlagForm ? null : review.id);
                  }}
                  className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Flag className="size-3" aria-hidden="true" />
                  <span>Flag for review</span>
                </button>
              </div>

              {voteNotice?.reviewId === review.id && (
                <p
                  role="status"
                  className={`text-xs ${
                    voteNotice.kind === "error"
                      ? "text-destructive"
                      : "text-muted-foreground"
                  }`}
                >
                  {voteNotice.text}{" "}
                  {voteNotice.showVerifyLink && (
                    <Link
                      href="/write-review"
                      className="font-medium text-foreground underline underline-offset-4"
                    >
                      Verify on /write-review
                    </Link>
                  )}
                </p>
              )}

              {flagMessage?.reviewId === review.id && (
                <div
                  role={flagMessage.kind === "error" ? "alert" : "status"}
                  className={`flex items-start gap-2 text-xs ${
                    flagMessage.kind === "error"
                      ? "text-destructive"
                      : "text-emerald-800 dark:text-emerald-300"
                  }`}
                >
                  {flagMessage.kind === "success" && (
                    <CheckCircle2
                      className="mt-0.5 size-3.5 shrink-0"
                      aria-hidden="true"
                    />
                  )}
                  <span>{flagMessage.text}</span>
                </div>
              )}

              {showFlagForm && (
                <div className="space-y-3 border border-border bg-muted/20 p-4 text-xs">
                  <div className="space-y-1">
                    <p className="font-semibold text-foreground">
                      Report this review for {schoolName}
                    </p>
                    <p className="text-muted-foreground">
                      Creates an independent moderation ticket only. Flagging
                      never deletes, hides, or changes the status of a review.
                    </p>
                  </div>

                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1">
                      <span className="font-medium text-foreground">Reason</span>
                      <select
                        value={flagReason}
                        onChange={(e) =>
                          setFlagReason(
                            e.target.value as ReviewRejectionReasonCategory
                          )
                        }
                        className="h-9 w-full border border-input bg-background px-2.5 text-xs text-foreground"
                      >
                        {REJECTION_REASON_CATEGORIES.map((c) => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="block space-y-1">
                      <span className="font-medium text-foreground">
                        Your role
                      </span>
                      <select
                        value={flagRole}
                        onChange={(e) =>
                          setFlagRole(
                            e.target.value as
                              | "Principal"
                              | "Trustee"
                              | "Administrator"
                              | "Staff"
                              | "Parent"
                              | "Other"
                          )
                        }
                        className="h-9 w-full border border-input bg-background px-2.5 text-xs text-foreground"
                      >
                        <option value="Administrator">Administrator</option>
                        <option value="Principal">Principal</option>
                        <option value="Trustee">Trustee</option>
                        <option value="Staff">Staff</option>
                        <option value="Parent">Parent</option>
                        <option value="Other">Other</option>
                      </select>
                    </label>
                  </div>

                  <label className="block space-y-1">
                    <span className="font-medium text-foreground">
                      Context (min 10 characters)
                    </span>
                    <textarea
                      rows={2}
                      maxLength={1000}
                      value={flagDetails}
                      onChange={(e) => setFlagDetails(e.target.value)}
                      placeholder="Explain why a human moderator should inspect this review..."
                      className="w-full border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground"
                    />
                  </label>

                  <div className="flex items-center justify-end gap-2">
                    <button
                      type="button"
                      disabled={flagBusy}
                      onClick={() => setFlaggingId(null)}
                      className="h-8 border border-border bg-background px-3 font-medium text-foreground hover:bg-muted"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={flagBusy}
                      onClick={() => void handleFlagSubmit(review.id)}
                      className="inline-flex h-8 items-center gap-1.5 bg-foreground px-3 font-medium text-background hover:bg-foreground/90 disabled:opacity-50"
                    >
                      {flagBusy && (
                        <Loader2
                          className="size-3.5 animate-spin"
                          aria-hidden="true"
                        />
                      )}
                      Submit ticket
                    </button>
                  </div>
                </div>
              )}
            </article>
          );
        })}
        </div>
      )}

      {paginated.totalPages > 1 && (
        <nav
          aria-label="Reviews pagination"
          className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4 text-xs"
        >
          <p className="font-mono text-muted-foreground tabular-nums">
            Page {paginated.currentPage} of {paginated.totalPages}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={paginated.currentPage <= 1}
              onClick={() => updateQuery({ page: paginated.currentPage - 1 })}
              className="inline-flex h-8 items-center gap-1 border border-border bg-background px-3 font-medium text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
            >
              <ChevronLeft className="size-3.5" aria-hidden="true" />
              Previous
            </button>
            <button
              type="button"
              disabled={paginated.currentPage >= paginated.totalPages}
              onClick={() => updateQuery({ page: paginated.currentPage + 1 })}
              className="inline-flex h-8 items-center gap-1 border border-border bg-background px-3 font-medium text-foreground hover:bg-muted disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Next
              <ChevronRight className="size-3.5" aria-hidden="true" />
            </button>
          </div>
        </nav>
      )}
    </section>
  );
}
