"use client";

import { useState } from "react";
import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import type { FactCompleteness } from "@/types";

interface FactCompletenessCellProps {
  schoolId: string;
  factCompleteness: FactCompleteness;
}

export function FactCompletenessCell({
  schoolId,
  factCompleteness,
}: FactCompletenessCellProps) {
  const { percentage, filledCount, totalCount, missingFields, isLow, academicYear } =
    factCompleteness;
  const [tooltipPos, setTooltipPos] = useState<{
    top: number;
    left: number;
    openUp: boolean;
  } | null>(null);

  const missingSummary =
    missingFields.length > 0
      ? `Missing fields (${missingFields.length}): ${missingFields.join(", ")}`
      : `All ${totalCount} key fields filled`;

  const barColor = isLow
    ? "bg-amber-500"
    : percentage >= 75
      ? "bg-emerald-600 dark:bg-emerald-500"
      : "bg-foreground/70";

  const showTooltip = (el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    const estimatedWidth = 264;
    const left = Math.max(
      12,
      Math.min(rect.left, window.innerWidth - estimatedWidth - 12)
    );
    const spaceBelow = window.innerHeight - rect.bottom;
    const openUp = spaceBelow < 150;
    const top = openUp ? rect.top - 8 : rect.bottom + 8;
    setTooltipPos({ top, left, openUp });
  };

  const hideTooltip = () => setTooltipPos(null);

  return (
    <div className="inline-flex flex-col gap-1 min-w-[140px]">
      <Link
        href={`/admin/schools/${schoolId}/facts`}
        title={missingSummary}
        aria-label={`Facts completeness ${percentage}%. ${missingSummary}`}
        onMouseEnter={(e) => showTooltip(e.currentTarget)}
        onMouseLeave={hideTooltip}
        onFocus={(e) => showTooltip(e.currentTarget)}
        onBlur={hideTooltip}
        className="inline-flex items-center gap-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 rounded"
      >
        <div
          className="h-1.5 w-16 overflow-hidden rounded-full bg-muted shrink-0"
          aria-hidden="true"
        >
          <div
            className={`h-full rounded-full transition-all ${barColor}`}
            style={{ width: `${percentage}%` }}
          />
        </div>
        <span
          className={`text-xs font-medium tabular-nums ${
            isLow ? "text-amber-800 dark:text-amber-400" : "text-foreground"
          }`}
        >
          {percentage}%
        </span>
        <span className="font-mono text-[10px] text-muted-foreground tabular-nums">
          ({filledCount}/{totalCount})
        </span>
        {isLow && (
          <AlertTriangle
            className="size-3.5 shrink-0 text-amber-600"
            aria-hidden="true"
          />
        )}
        {!isLow && missingFields.length === 0 && (
          <CheckCircle2
            className="size-3.5 shrink-0 text-emerald-600"
            aria-hidden="true"
          />
        )}
      </Link>

      {tooltipPos && (
        <div
          role="tooltip"
          style={{
            position: "fixed",
            top: `${tooltipPos.top}px`,
            left: `${tooltipPos.left}px`,
            transform: tooltipPos.openUp ? "translateY(-100%)" : undefined,
          }}
          className="pointer-events-none z-50 w-64 rounded-md border border-border bg-popover p-3 text-xs text-popover-foreground shadow-lg"
        >
          <div className="flex items-baseline justify-between gap-2 border-b border-border pb-1.5">
            <span className="font-medium text-foreground">
              Facts: {percentage}% ({filledCount}/{totalCount})
            </span>
            {academicYear && (
              <span className="font-mono text-[10px] text-muted-foreground">
                {academicYear}
              </span>
            )}
          </div>
          {missingFields.length === 0 ? (
            <p className="mt-1.5 text-emerald-700 dark:text-emerald-400">
              All key fields are filled.
            </p>
          ) : (
            <div className="mt-1.5 space-y-1">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Missing fields ({missingFields.length})
              </p>
              <p className="leading-relaxed text-foreground">
                {missingFields.join(" · ")}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
