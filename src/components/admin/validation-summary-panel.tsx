"use client";

import { useMemo, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  ExternalLink,
  GitCompareArrows,
  HelpCircle,
  Info,
  Loader2,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatInrFee } from "@/lib/fees/grouping";
import {
  computeScheduleValidationWarnings,
  type SplitGroupDiffCluster,
  type ValidationWarning,
} from "@/lib/fees/validation-summary";
import { FEE_SOURCE_TYPE_LABELS } from "@/lib/schemas/fee-schedule";
import type { FeeSchedule, StandardFee } from "@/types";

interface ValidationSummaryPanelProps {
  years: string[];
  standards: StandardFee[];
  notes: string[];
  source: FeeSchedule["source"];
  hasUnsavedChanges: boolean;
  dbConfigured: boolean;
  busyWarningId: string | null;
  onAddFootnote: (warningId: string, footnote: string) => void;
  onRemoveColumn: (colIndex: number) => void;
}

function getSafeHttpUrl(raw?: string): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function WarningIcon({ severity }: { severity: ValidationWarning["severity"] }) {
  if (severity === "attention") {
    return (
      <AlertCircle
        className="mt-0.5 size-4 shrink-0 text-destructive"
        aria-hidden="true"
      />
    );
  }
  if (severity === "warning") {
    return (
      <AlertTriangle
        className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
        aria-hidden="true"
      />
    );
  }
  return (
    <Info
      className="mt-0.5 size-4 shrink-0 text-muted-foreground"
      aria-hidden="true"
    />
  );
}

function WhyTooltip({ text }: { text: string }) {
  const [open, setOpen] = useState(false);

  return (
    <span className="relative inline-flex items-center">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        onMouseEnter={() => setOpen(true)}
        onMouseLeave={() => setOpen(false)}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        aria-label="Why is this showing?"
        className="inline-flex items-center gap-1 rounded text-[11px] font-medium text-muted-foreground underline decoration-dotted underline-offset-2 transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring cursor-pointer whitespace-nowrap"
      >
        <HelpCircle className="size-3" aria-hidden="true" />
        <span>Why is this showing?</span>
      </button>

      {open && (
        <span
          role="tooltip"
          className="absolute bottom-full left-0 z-30 mb-1.5 w-64 rounded-lg border border-border bg-popover p-2.5 text-xs font-normal leading-relaxed text-popover-foreground shadow-lg"
        >
          {text}
        </span>
      )}
    </span>
  );
}

export function ValidationSummaryPanel({
  years,
  standards,
  notes,
  source,
  hasUnsavedChanges,
  dbConfigured,
  busyWarningId,
  onAddFootnote,
  onRemoveColumn,
}: ValidationSummaryPanelProps) {
  const [diffClusters, setDiffClusters] = useState<SplitGroupDiffCluster[] | null>(
    null
  );
  const [showSourceInfoId, setShowSourceInfoId] = useState<string | null>(null);

  const warnings = useMemo(
    () => computeScheduleValidationWarnings(years, standards),
    [years, standards]
  );

  const normalizedNotes = useMemo(
    () => new Set(notes.map((n) => n.trim().toLowerCase()).filter(Boolean)),
    [notes]
  );

  const safeSourceUrl = getSafeHttpUrl(source.url);
  const sourceLabel = FEE_SOURCE_TYPE_LABELS[source.type] ?? source.type;

  return (
    <>
      <section
        aria-labelledby="validation-summary-heading"
        className="rounded-lg border border-border bg-card overflow-hidden"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border bg-muted/30 px-4 py-3">
          <div className="space-y-0.5">
            <h2
              id="validation-summary-heading"
              className="text-sm font-semibold text-foreground"
            >
              Validation summary
              {warnings.length > 0 ? ` (${warnings.length})` : ""}
            </h2>
            <p className="text-xs text-muted-foreground">
              Non-blocking warnings — you can save and publish with warnings
              outstanding. Checks refresh on every save.
            </p>
          </div>

          {hasUnsavedChanges && (
            <span className="text-[11px] font-medium text-amber-700 dark:text-amber-400">
              Showing last saved version
            </span>
          )}
        </div>

        <div className="p-4">
          {warnings.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <span>No anomalies detected on the last saved schedule.</span>
            </div>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border bg-background">
              {warnings.map((warning) => {
                const footnoteAlreadyAdded = Boolean(
                  warning.suggestedFootnote &&
                    normalizedNotes.has(
                      warning.suggestedFootnote.trim().toLowerCase()
                    )
                );
                const isBusy = busyWarningId === warning.id;
                const actionDisabled =
                  !dbConfigured || hasUnsavedChanges || busyWarningId !== null;

                return (
                  <li
                    key={warning.id}
                    className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-2.5">
                      <WarningIcon severity={warning.severity} />
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                          <span className="text-xs font-semibold text-foreground">
                            {warning.title}
                          </span>
                          <WhyTooltip text={warning.why} />
                        </div>

                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {warning.summary}
                        </p>

                        {warning.infoLabel && (
                          <p className="text-xs font-medium text-foreground">
                            {warning.infoLabel}
                          </p>
                        )}

                        {showSourceInfoId === warning.id && !safeSourceUrl && (
                          <p className="rounded border border-border bg-muted/40 px-2.5 py-1.5 text-[11px] text-muted-foreground">
                            Source on file: <strong className="text-foreground">{sourceLabel}</strong>{" "}
                            (no direct source URL saved for this schedule).
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {warning.verifySource &&
                        (safeSourceUrl ? (
                          <a
                            href={safeSourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
                          >
                            <ExternalLink
                              className="size-3"
                              aria-hidden="true"
                            />
                            <span>Verify with FRC source</span>
                          </a>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              setShowSourceInfoId((prev) =>
                                prev === warning.id ? null : warning.id
                              )
                            }
                            className="h-7 px-2.5 text-xs cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <ExternalLink
                              className="size-3"
                              aria-hidden="true"
                            />
                            <span>Verify with FRC source</span>
                          </Button>
                        ))}

                      {warning.splitClusters && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => setDiffClusters(warning.splitClusters!)}
                          className="h-7 px-2.5 text-xs cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <GitCompareArrows
                            className="size-3"
                            aria-hidden="true"
                          />
                          <span>View diff</span>
                        </Button>
                      )}

                      {typeof warning.colIndex === "number" && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => onRemoveColumn(warning.colIndex!)}
                          className="h-7 px-2.5 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive cursor-pointer whitespace-nowrap shrink-0"
                        >
                          <Trash2 className="size-3" aria-hidden="true" />
                          <span>Remove column</span>
                        </Button>
                      )}

                      {warning.suggestedFootnote &&
                        (footnoteAlreadyAdded ? (
                          <span className="inline-flex h-7 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2.5 text-xs font-medium text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300 whitespace-nowrap shrink-0">
                            <Check className="size-3" aria-hidden="true" />
                            <span>Footnote added</span>
                          </span>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={actionDisabled}
                            onClick={() =>
                              onAddFootnote(
                                warning.id,
                                warning.suggestedFootnote!
                              )
                            }
                            className="h-7 px-2.5 text-xs cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {isBusy ? (
                              <Loader2
                                className="size-3 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Plus className="size-3" aria-hidden="true" />
                            )}
                            <span>Add footnote</span>
                          </Button>
                        ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </section>

      {/* Historical Diff Modal for Split Identical Groups */}
      {diffClusters && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="split-group-diff-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <div>
                <h2
                  id="split-group-diff-title"
                  className="text-sm font-semibold text-foreground"
                >
                  Historical fee diff — split groups
                </h2>
                <p className="text-xs text-muted-foreground">
                  Highlighted years explain why groups sharing the same
                  latest-year fee remain separated.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDiffClusters(null)}
                aria-label="Close historical diff dialog"
                className="inline-flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-6">
              {diffClusters.map((cluster) => (
                <div
                  key={`${cluster.year}-${cluster.value}`}
                  className="space-y-2"
                >
                  <p className="text-xs font-semibold text-foreground tabular-nums">
                    Latest fee {formatInrFee(cluster.value)} ({cluster.year}) —{" "}
                    {cluster.groups.length} separated groups
                  </p>
                  <div className="overflow-x-auto rounded-lg border border-border">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                        <tr>
                          <th className="sticky left-0 bg-muted/40 px-3 py-2 font-medium whitespace-nowrap">
                            Group
                          </th>
                          {years.map((year) => (
                            <th
                              key={year}
                              className="px-3 py-2 text-right font-mono font-medium whitespace-nowrap tabular-nums"
                            >
                              {year}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {cluster.groups.map((group) => {
                          const sampleFees = group.standards[0]!.fees;
                          return (
                            <tr key={group.key}>
                              <td className="sticky left-0 bg-card px-3 py-2 font-medium text-foreground whitespace-nowrap">
                                {group.standardsLabel}
                              </td>
                              {years.map((year, colIdx) => {
                                const cellVal = sampleFees[colIdx] ?? null;
                                const uniqueInCol = new Set(
                                  cluster.groups.map(
                                    (g) => g.standards[0]!.fees[colIdx] ?? null
                                  )
                                );
                                const isDifferent = uniqueInCol.size > 1;
                                return (
                                  <td
                                    key={`${group.key}-${year}`}
                                    className={`px-3 py-2 text-right font-mono whitespace-nowrap tabular-nums ${
                                      isDifferent
                                        ? "bg-amber-50 font-semibold text-amber-900 dark:bg-amber-950/40 dark:text-amber-200"
                                        : "text-muted-foreground"
                                    }`}
                                  >
                                    {formatInrFee(cellVal)}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

            <div className="flex justify-end border-t border-border px-5 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDiffClusters(null)}
                className="cursor-pointer"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
