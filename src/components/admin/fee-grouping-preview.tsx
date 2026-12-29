"use client";

import { useMemo } from "react";
import { AlertTriangle, CheckCircle2, Clock, Layers } from "lucide-react";
import {
  computeScheduleGrouping,
  formatInrFee,
} from "@/lib/fees/grouping";
import type { StandardFee } from "@/types";

interface FeeGroupingPreviewProps {
  scheduleLabel: string;
  years: string[];
  standards: StandardFee[];
  hasUnsavedChanges?: boolean;
}

export function FeeGroupingPreview({
  scheduleLabel,
  years,
  standards,
  hasUnsavedChanges = false,
}: FeeGroupingPreviewProps) {
  const result = useMemo(
    () => computeScheduleGrouping(years, standards),
    [years, standards]
  );

  return (
    <section
      aria-labelledby="grouping-preview-heading"
      className="rounded-lg border border-border bg-card overflow-hidden"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border bg-muted/30 px-4 py-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <Layers
              className="size-4 text-muted-foreground shrink-0"
              aria-hidden="true"
            />
            <h2
              id="grouping-preview-heading"
              className="text-sm font-semibold text-foreground"
            >
              Live grouping preview
            </h2>
          </div>
          <p className="text-xs text-muted-foreground">
            Scoped strictly to{" "}
            <span className="font-medium text-foreground">{scheduleLabel}</span>
            . Recomputes on every save.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {result.usedFallback && result.effectiveYear && (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              <span>Latest approved year: {result.effectiveYear}</span>
            </span>
          )}

          {hasUnsavedChanges && (
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              Showing last saved version
            </span>
          )}
        </div>
      </div>

      {/* Body */}
      <div className="p-4 space-y-3">
        {result.usedFallback &&
          result.declaredLatestYear &&
          result.effectiveYear && (
            <div
              role="note"
              className="rounded-md border border-amber-200/80 bg-amber-50/70 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-200"
            >
              All standards are blank for{" "}
              <span className="font-mono font-medium">
                {result.declaredLatestYear}
              </span>
              . Showing groups from the latest approved year:{" "}
              <span className="font-mono font-semibold">
                {result.effectiveYear}
              </span>
              .
            </div>
          )}

        {result.status === "empty" && (
          <p className="py-4 text-center text-xs text-muted-foreground">
            Add standards and academic years, then save to preview fee groups.
          </p>
        )}

        {result.status === "no_values" && (
          <div className="rounded-md border border-dashed border-border px-4 py-5 text-center space-y-1">
            <p className="text-xs font-medium text-foreground">
              No approved fee values recorded yet
            </p>
            {result.declaredLatestYear && (
              <p className="text-xs text-muted-foreground">
                All {standards.length} standard
                {standards.length === 1 ? "" : "s"} are currently blank through{" "}
                <span className="font-mono">{result.declaredLatestYear}</span>.
              </p>
            )}
          </div>
        )}

        {result.status === "single" && result.singleStandard && (
          <div className="rounded-md border border-border bg-background px-4 py-3 space-y-1">
            <p className="text-xs font-medium text-muted-foreground">
              Single standard — no grouping needed
            </p>
            <p className="text-sm font-medium text-foreground tabular-nums">
              {result.singleStandard.standard.name}
              {result.singleStandard.value !== null &&
              result.singleStandard.year
                ? ` — ${formatInrFee(result.singleStandard.value)} (${result.singleStandard.year})`
                : ""}
            </p>
            {result.singleStandard.notYetApprovedFor && (
              <p className="text-xs text-amber-800 dark:text-amber-300">
                Not yet approved for {result.singleStandard.notYetApprovedFor}.
              </p>
            )}
          </div>
        )}

        {result.status === "grouped" && (
          <div className="space-y-2.5">
            {result.groups.map((group) => (
              <div
                key={group.key}
                className="rounded-md border border-border bg-background px-4 py-3 space-y-1.5"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-foreground tabular-nums">
                    {group.label}
                  </p>
                </div>

                {group.standards.length > 1 && (
                  <p className="text-xs text-muted-foreground">
                    Covers:{" "}
                    {group.standards.map((std) => std.name).join(", ")}
                  </p>
                )}

                {group.historyNote && (
                  <p
                    className={`flex items-start gap-1.5 text-xs ${
                      group.splitByHistory
                        ? "text-amber-800 dark:text-amber-300"
                        : "text-emerald-700 dark:text-emerald-400"
                    }`}
                  >
                    {group.identicalHistory ? (
                      <CheckCircle2
                        className="mt-0.5 size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    ) : (
                      <AlertTriangle
                        className="mt-0.5 size-3.5 shrink-0"
                        aria-hidden="true"
                      />
                    )}
                    <span>{group.historyNote}</span>
                  </p>
                )}
              </div>
            ))}

            {result.pending.length > 0 && result.pendingLabel && (
              <div className="rounded-md border border-dashed border-amber-300 bg-amber-50/40 px-4 py-3 space-y-1.5 dark:border-amber-800/60 dark:bg-amber-950/20">
                <div className="flex items-center gap-1.5 text-sm font-medium text-amber-900 dark:text-amber-200">
                  <Clock className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>
                    {result.pendingLabel} ({result.pending.length} standard
                    {result.pending.length === 1 ? "" : "s"})
                  </span>
                </div>
                <ul className="space-y-1 text-xs text-amber-900/80 dark:text-amber-200/80">
                  {result.pending.map((entry) => (
                    <li
                      key={entry.standard.id}
                      className="flex flex-wrap items-center justify-between gap-2"
                    >
                      <span className="font-medium">{entry.standard.name}</span>
                      <span className="font-mono text-[11px] tabular-nums">
                        {entry.lastKnownValue !== null && entry.lastKnownYear
                          ? `Last known: ${formatInrFee(entry.lastKnownValue)} (${entry.lastKnownYear})`
                          : "No prior fee recorded"}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </div>
    </section>
  );
}
