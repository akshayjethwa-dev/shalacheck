"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronUp, Info, Star, Users } from "lucide-react";
import { SCORED_RATING_DIMENSIONS } from "@/lib/schemas/review";
import {
  BAYESIAN_PRIOR_MEAN,
  BAYESIAN_PRIOR_WEIGHT_M,
  MIN_REVIEWS_FOR_BAYESIAN_SCORE,
  OLDER_REVIEW_YEARS,
  formatNotEnoughReviewsLabel,
} from "@/lib/reviews/bayesian-aggregate";
import type {
  BayesianDimensionAggregate,
  StoredParentScoreAggregate,
} from "@/types";

interface ReviewScoreBreakdownProps {
  parent: StoredParentScoreAggregate;
  community: StoredParentScoreAggregate;
  schoolSlug: string;
}

const STAR_LEVELS = [5, 4, 3, 2, 1] as const;

function DimensionCard({
  label,
  hint,
  stats,
}: {
  label: string;
  hint: string;
  stats?: BayesianDimensionAggregate;
}) {
  const [expanded, setExpanded] = useState(false);

  if (!stats || stats.n === 0) {
    return (
      <div className="border border-border bg-background/60 p-4 space-y-1">
        <div className="flex items-baseline justify-between gap-2">
          <p className="text-sm font-medium text-foreground">{label}</p>
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            No ratings yet (n = 0)
          </span>
        </div>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
    );
  }

  const pct = Math.max(0, Math.min(100, (stats.average / 5) * 100));

  return (
    <div className="border border-border bg-background p-4 space-y-2.5">
      <div className="flex items-baseline justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{label}</p>
          <p className="text-[11px] text-muted-foreground truncate">{hint}</p>
        </div>
        <div className="shrink-0 text-right">
          <span className="inline-flex items-baseline gap-1.5 font-mono tabular-nums">
            <span className="text-base font-semibold text-foreground">
              {stats.average.toFixed(2)}
            </span>
            <span className="text-xs text-muted-foreground">
              / 5 (n = {stats.n})
            </span>
          </span>
        </div>
      </div>

      {/* Bayesian average bar */}
      <div
        className="h-1.5 w-full bg-muted overflow-hidden"
        role="img"
        aria-label={`${label}: ${stats.average.toFixed(2)} out of 5 across ${stats.n} ratings`}
      >
        <div
          className="h-full bg-foreground transition-all"
          style={{ width: `${pct}%` }}
        />
      </div>

      {/* Compact inline 1–5 summary + toggle for detailed bars */}
      <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="font-mono tabular-nums">
          Raw avg {stats.rawAverage.toFixed(2)} (n = {stats.n})
        </span>
        <button
          type="button"
          onClick={() => setExpanded((prev) => !prev)}
          aria-expanded={expanded}
          className="inline-flex items-center gap-1 font-medium text-foreground hover:text-muted-foreground transition-colors"
        >
          <span>{expanded ? "Hide distribution" : "1–5 distribution"}</span>
          {expanded ? (
            <ChevronUp className="size-3" aria-hidden="true" />
          ) : (
            <ChevronDown className="size-3" aria-hidden="true" />
          )}
        </button>
      </div>

      {expanded && (
        <div className="space-y-1.5 border-t border-border pt-2.5">
          {STAR_LEVELS.map((star) => {
            const count = stats.distribution[star];
            const share = stats.n > 0 ? Math.round((count / stats.n) * 100) : 0;
            return (
              <div
                key={star}
                className="grid grid-cols-[2.25rem_1fr_3.5rem] items-center gap-2 text-[11px] font-mono tabular-nums"
              >
                <span className="text-muted-foreground">{star}★</span>
                <div className="h-2 bg-muted overflow-hidden">
                  <div
                    className="h-full bg-foreground/75"
                    style={{ width: `${share}%` }}
                  />
                </div>
                <span className="text-right text-foreground">
                  {count} <span className="text-muted-foreground">({share}%)</span>
                </span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ScoreGroupPanel({
  kind,
  aggregate,
  schoolSlug,
}: {
  kind: "parent" | "community";
  aggregate: StoredParentScoreAggregate;
  schoolSlug: string;
}) {
  const isParent = kind === "parent";
  const hasEnough = aggregate.reviewCount >= MIN_REVIEWS_FOR_BAYESIAN_SCORE;
  const olderCount = aggregate.olderReviewCount ?? 0;

  return (
    <section
      aria-labelledby={
        isParent ? "parent-bayesian-score-heading" : "community-bayesian-score-heading"
      }
      className="border border-border bg-card p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            <Users className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              {isParent
                ? "Parent-reported — not official · Verified parents only"
                : "Community Score — not official · Student, alumni & teacher"}
            </span>
          </div>
          <h3
            id={
              isParent
                ? "parent-bayesian-score-heading"
                : "community-bayesian-score-heading"
            }
            className="font-display text-2xl font-medium text-foreground"
          >
            {isParent ? "Parent Score" : "Community Score"}
          </h3>
          <p className="text-xs text-muted-foreground">
            {isParent
              ? "Visually separate from the Official Score (UDISE+/CBSE data). Never blended into a single number."
              : "Separate from the Parent Score. Reviews from students, alumni, and teachers are shown for context and never alter the Parent Score."}
          </p>
        </div>

        <div className="text-left sm:text-right space-y-2">
          {hasEnough && aggregate.averageRating !== null ? (
            <>
              <div className="flex flex-wrap items-baseline sm:justify-end gap-x-5 gap-y-2">
                <div className="inline-flex items-baseline gap-2">
                  <Star
                    className="size-4 fill-amber-500 text-amber-500 self-center"
                    aria-hidden="true"
                  />
                  <span className="font-mono text-3xl font-medium tracking-tight text-foreground tabular-nums">
                    {aggregate.averageRating.toFixed(2)}
                  </span>
                  <span className="font-mono text-sm text-muted-foreground">
                    / 5 (n = {aggregate.reviewCount})
                  </span>
                </div>
                {aggregate.wouldRecommendPct !== null && (
                  <div className="sm:border-l sm:border-border sm:pl-4 text-left">
                    <p className="font-mono text-xl font-medium text-foreground tabular-nums">
                      {aggregate.wouldRecommendPct}%
                    </p>
                    <p className="text-[11px] text-muted-foreground">
                      would recommend
                    </p>
                  </div>
                )}
              </div>
              <p className="font-mono text-[11px] text-muted-foreground tabular-nums">
                Bayesian adjusted (m={aggregate.priorWeightM ?? BAYESIAN_PRIOR_WEIGHT_M}, prior=
                {aggregate.priorMean ?? BAYESIAN_PRIOR_MEAN})
              </p>
            </>
          ) : (
            <div className="space-y-1">
              <p className="font-display text-lg font-medium text-foreground">
                {formatNotEnoughReviewsLabel(aggregate.reviewCount)}
              </p>
              <p className="text-xs text-muted-foreground">
                Numeric score stays hidden until {MIN_REVIEWS_FOR_BAYESIAN_SCORE}{" "}
                verified {isParent ? "parent" : "community"} reviews are published.
              </p>
            </div>
          )}
        </div>
      </div>

      {/* Dimension breakdown — shown when eligible (n >= 5) so no premature numeric score leaks */}
      {hasEnough ? (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
            <p className="font-mono uppercase tracking-wider">
              Per-dimension Bayesian scores (n shown per average)
            </p>
            {olderCount > 0 && (
              <p className="font-mono tabular-nums">
                Includes {olderCount} older{" "}
                {olderCount === 1 ? "review" : "reviews"} (&gt;{OLDER_REVIEW_YEARS}{" "}
                yrs)
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {SCORED_RATING_DIMENSIONS.map((dim) => (
              <DimensionCard
                key={dim.key}
                label={dim.label}
                hint={dim.hint}
                stats={aggregate.dimensions?.[dim.key]}
              />
            ))}
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-3 bg-muted/20 border border-border px-4 py-3 text-xs text-muted-foreground">
          <div className="flex items-start gap-2">
            <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Individual dimension averages and numeric scores are withheld until
              at least {MIN_REVIEWS_FOR_BAYESIAN_SCORE} verified{" "}
              {isParent ? "parent" : "community"} reviews are collected (currently{" "}
              {aggregate.reviewCount} of {MIN_REVIEWS_FOR_BAYESIAN_SCORE}).
            </span>
          </div>
          <Link
            href={`/write-review?school=${encodeURIComponent(schoolSlug)}`}
            className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground whitespace-nowrap"
          >
            Add a review
          </Link>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3 text-[11px] text-muted-foreground">
        <span>
          Formula: (sum + {BAYESIAN_PRIOR_WEIGHT_M} × {BAYESIAN_PRIOR_MEAN}) ÷ (n +{" "}
          {BAYESIAN_PRIOR_WEIGHT_M}) · Reviews older than {OLDER_REVIEW_YEARS}{" "}
          years are marked “Older review” (full weight) · Academic pressure is
          preference only and excluded.
        </span>
        <Link
          href="/how-we-score#parent-score"
          className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground whitespace-nowrap"
        >
          How this is calculated
        </Link>
      </div>
    </section>
  );
}

export function ReviewScoreBreakdown({
  parent,
  community,
  schoolSlug,
}: ReviewScoreBreakdownProps) {
  return (
    <div className="space-y-5">
      <ScoreGroupPanel kind="parent" aggregate={parent} schoolSlug={schoolSlug} />
      {community.reviewCount > 0 && (
        <ScoreGroupPanel
          kind="community"
          aggregate={community}
          schoolSlug={schoolSlug}
        />
      )}
    </div>
  );
}
