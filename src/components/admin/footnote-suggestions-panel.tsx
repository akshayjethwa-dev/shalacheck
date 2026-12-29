"use client";

import { AlertTriangle, Check, Clock, Loader2, TrendingDown, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FootnoteSuggestion } from "@/lib/fees/footnote-suggestions";

interface FootnoteSuggestionsPanelProps {
  suggestions: FootnoteSuggestion[];
  busyId: string | null;
  hasUnsavedChanges: boolean;
  dbConfigured: boolean;
  justSaved: boolean;
  onAccept: (suggestion: FootnoteSuggestion) => void;
  onDismiss: (suggestion: FootnoteSuggestion) => void;
}

function SuggestionIcon({ kind }: { kind: FootnoteSuggestion["kind"] }) {
  if (kind === "latest_year_unapproved") {
    return <Clock className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" aria-hidden="true" />;
  }
  if (kind === "drop_without_rebound") {
    return <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />;
  }
  return <TrendingDown className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />;
}

export function FootnoteSuggestionsPanel({
  suggestions,
  busyId,
  hasUnsavedChanges,
  dbConfigured,
  justSaved,
  onAccept,
  onDismiss,
}: FootnoteSuggestionsPanelProps) {
  if (suggestions.length === 0) {
    return null;
  }

  return (
    <section
      aria-labelledby="footnote-suggestions-heading"
      className="rounded-lg border border-amber-200 bg-amber-50/40 overflow-hidden dark:border-amber-800/60 dark:bg-amber-950/20"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-200/80 bg-amber-50/70 px-4 py-2.5 dark:border-amber-800/50 dark:bg-amber-950/35">
        <div className="space-y-0.5">
          <h2
            id="footnote-suggestions-heading"
            className="text-sm font-semibold text-foreground"
          >
            Suggested footnotes ({suggestions.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            {justSaved
              ? "Detected after your latest save. Accept to append below the public fee table, or dismiss."
              : "Detected on the last saved schedule. Accept to append below the public fee table, or dismiss."}
          </p>
        </div>

        {hasUnsavedChanges && (
          <span className="text-[11px] font-medium text-amber-800 dark:text-amber-300">
            Save matrix changes to act on suggestions
          </span>
        )}
      </div>

      <ul className="divide-y divide-amber-200/70 dark:divide-amber-800/40">
        {suggestions.map((suggestion) => {
          const isBusy = busyId === suggestion.id;
          const disabled = !dbConfigured || hasUnsavedChanges || busyId !== null;

          return (
            <li
              key={suggestion.id}
              className="flex flex-wrap items-start justify-between gap-4 px-4 py-3"
            >
              <div className="flex min-w-0 flex-1 items-start gap-2.5">
                <SuggestionIcon kind={suggestion.kind} />
                <div className="min-w-0 space-y-1">
                  <p className="text-xs font-semibold text-foreground">
                    {suggestion.title}
                  </p>
                  <p className="text-sm text-foreground">
                    &ldquo;{suggestion.text}&rdquo;
                  </p>
                  <p className="text-xs text-muted-foreground tabular-nums">
                    {suggestion.detail}
                  </p>
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={disabled}
                  onClick={() => onAccept(suggestion)}
                  className="cursor-pointer whitespace-nowrap shrink-0"
                >
                  {isBusy ? (
                    <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="size-3.5" aria-hidden="true" />
                  )}
                  <span>Accept</span>
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={disabled}
                  onClick={() => onDismiss(suggestion)}
                  className="cursor-pointer whitespace-nowrap shrink-0"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  <span>Dismiss</span>
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
