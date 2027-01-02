"use client";

import { useState } from "react";
import { Check, Scale } from "lucide-react";
import {
  MAX_COMPARE_SCHOOLS,
} from "@/lib/compare/compare-selection";
import { useCompareSelection } from "@/hooks/use-compare-selection";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

interface AddToCompareButtonProps {
  schoolSlug: string;
  schoolName: string;
  variant?: "card" | "page";
}

export function AddToCompareButton({
  schoolSlug,
  schoolName,
  variant = "card",
}: AddToCompareButtonProps) {
  const { isSelected, toggleSchool } = useCompareSelection();
  const [limitWarning, setLimitWarning] = useState(false);

  const selected = isSelected(schoolSlug);

  const handleClick = () => {
    const wasSelected = selected;
    const result = toggleSchool(schoolSlug);
    if (result === "limit_reached") {
      setLimitWarning(true);
      window.setTimeout(() => setLimitWarning(false), 4500);
    } else {
      setLimitWarning(false);
      if (!wasSelected && result === "added") {
        trackAnalyticsEvent(
          "compare_add",
          { schoolSlug, source: variant },
          { dedupeKey: `compare_add:${variant}:${schoolSlug}` }
        );
      }
    }
  };

  const buttonClasses =
    variant === "page"
      ? selected
        ? "inline-flex h-9 items-center gap-1.5 border border-foreground bg-foreground px-3.5 text-xs font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap"
        : "inline-flex h-9 items-center gap-1.5 border border-border bg-background px-3.5 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap"
      : selected
        ? "inline-flex items-center gap-1 border border-foreground bg-foreground px-2.5 py-1 text-[11px] font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap shrink-0"
        : "inline-flex items-center gap-1 border border-border bg-background px-2.5 py-1 text-[11px] font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0";

  return (
    <div className="inline-flex flex-col items-end gap-1">
      <button
        type="button"
        onClick={handleClick}
        aria-pressed={selected}
        aria-label={
          selected
            ? `Remove ${schoolName} from comparison`
            : `Add ${schoolName} to comparison`
        }
        className={buttonClasses}
      >
        {selected ? (
          <>
            <Check className="size-3" aria-hidden="true" />
            <span>In compare</span>
          </>
        ) : (
          <>
            <Scale className="size-3" aria-hidden="true" />
            <span>Add to compare</span>
          </>
        )}
      </button>
      {limitWarning && (
        <span
          role="alert"
          className="text-[10px] font-medium text-amber-800 dark:text-amber-300 text-right max-w-[190px] leading-tight"
        >
          Max {MAX_COMPARE_SCHOOLS} schools — remove one first.
        </span>
      )}
    </div>
  );
}
