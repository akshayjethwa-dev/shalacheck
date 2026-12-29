"use client";

import { AlertTriangle, CheckCircle2, GitMerge, Replace } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatInrFee } from "@/lib/fees/grouping";
import type {
  MergeConflictChoice,
  MergePlan,
  ReplaceImpact,
} from "@/lib/fees/reimport";

export type ReimportMode = "merge" | "replace";

interface ReimportModePanelProps {
  scheduleName: string;
  mode: ReimportMode;
  onModeChange: (mode: ReimportMode) => void;
  replaceImpact: ReplaceImpact;
  confirmScheduleName: string;
  onConfirmScheduleNameChange: (value: string) => void;
  mergePlan: MergePlan;
  conflictChoices: Record<string, MergeConflictChoice>;
  onConflictChoiceChange: (key: string, choice: MergeConflictChoice) => void;
  onUseCsvForAllConflicts: () => void;
  onKeepExistingForAllConflicts: () => void;
}

export function ReimportModePanel({
  scheduleName,
  mode,
  onModeChange,
  replaceImpact,
  confirmScheduleName,
  onConfirmScheduleNameChange,
  mergePlan,
  conflictChoices,
  onConflictChoiceChange,
  onUseCsvForAllConflicts,
  onKeepExistingForAllConflicts,
}: ReimportModePanelProps) {
  const replaceConfirmed =
    confirmScheduleName.trim().toLowerCase() ===
    scheduleName.trim().toLowerCase();

  return (
    <div className="space-y-4 border-t border-border pt-4">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-foreground">
          3. Choose how to apply this import
        </h3>
        <p className="text-xs text-muted-foreground">
          This schedule already contains data. Choose whether to merge incoming
          values or replace everything.
        </p>
      </div>

      {/* Mode Cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onModeChange("merge")}
          aria-pressed={mode === "merge"}
          className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
            mode === "merge"
              ? "border-primary bg-primary/5 ring-1 ring-primary/30"
              : "border-border bg-background hover:bg-muted/40"
          }`}
        >
          <GitMerge
            className="mt-0.5 size-4 shrink-0 text-foreground"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-foreground">
              Merge into existing data
            </p>
            <p className="text-xs text-muted-foreground">
              Keep existing years &amp; values where CSV is blank; insert new
              years chronologically and review any conflicts.
            </p>
          </div>
        </button>

        <button
          type="button"
          onClick={() => onModeChange("replace")}
          aria-pressed={mode === "replace"}
          className={`flex items-start gap-3 rounded-lg border p-3.5 text-left transition-colors cursor-pointer ${
            mode === "replace"
              ? "border-destructive bg-destructive/5 ring-1 ring-destructive/30"
              : "border-border bg-background hover:bg-muted/40"
          }`}
        >
          <Replace
            className="mt-0.5 size-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <div className="space-y-0.5">
            <p className="text-sm font-medium text-foreground">
              Replace all data
            </p>
            <p className="text-xs text-muted-foreground">
              Wipe all existing standards and years and insert the CSV data.
              Affected parent reports are unlinked, not deleted.
            </p>
          </div>
        </button>
      </div>

      {/* Merge Details & Conflict Diff */}
      {mode === "merge" && (
        <div className="space-y-3 rounded-lg border border-border bg-muted/20 p-4 text-xs">
          {mergePlan.boundsError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-destructive"
            >
              <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{mergePlan.boundsError}</span>
            </div>
          )}

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <p className="text-muted-foreground">Matched standards</p>
              <p className="mt-0.5 font-semibold text-foreground tabular-nums">
                {mergePlan.matchedStandardsCount}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">New standards added</p>
              <p className="mt-0.5 font-semibold text-foreground tabular-nums">
                {mergePlan.addedStandards.length}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">New year columns</p>
              <p className="mt-0.5 font-semibold text-foreground tabular-nums">
                {mergePlan.addedYears.length > 0
                  ? mergePlan.addedYears.join(", ")
                  : "None"}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">Kept untouched years</p>
              <p className="mt-0.5 font-semibold text-foreground tabular-nums">
                {mergePlan.keptScheduleYears.length > 0
                  ? mergePlan.keptScheduleYears.join(", ")
                  : "None"}
              </p>
            </div>
          </div>

          {mergePlan.conflicts.length === 0 ? (
            <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
              <span>
                No conflicting fee values detected.{" "}
                {mergePlan.updatedNonConflictCount} cell
                {mergePlan.updatedNonConflictCount === 1 ? "" : "s"} will be
                filled or added.
              </span>
            </div>
          ) : (
            <div className="space-y-2.5 pt-1">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold text-amber-900 dark:text-amber-200">
                  {mergePlan.conflicts.length} conflicting value
                  {mergePlan.conflicts.length === 1 ? "" : "s"} — choose which
                  value to keep:
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onUseCsvForAllConflicts}
                    className="h-7 px-2.5 text-xs cursor-pointer whitespace-nowrap"
                  >
                    Use CSV for all conflicts
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={onKeepExistingForAllConflicts}
                    className="h-7 px-2.5 text-xs cursor-pointer whitespace-nowrap"
                  >
                    Keep existing for all
                  </Button>
                </div>
              </div>

              <div className="overflow-x-auto rounded-lg border border-border bg-card">
                <table className="w-full border-collapse text-left text-xs">
                  <thead className="border-b border-border bg-muted/40 font-medium text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2 whitespace-nowrap">Standard</th>
                      <th className="px-3 py-2 whitespace-nowrap">Year</th>
                      <th className="px-3 py-2 text-right whitespace-nowrap">
                        Existing
                      </th>
                      <th className="px-3 py-2 text-right whitespace-nowrap">
                        CSV
                      </th>
                      <th className="px-3 py-2 text-right whitespace-nowrap">
                        Resolution
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {mergePlan.conflicts.map((conflict) => {
                      const choice =
                        conflictChoices[conflict.key] ?? "existing";
                      return (
                        <tr key={conflict.key}>
                          <td className="px-3 py-2 font-medium text-foreground whitespace-nowrap">
                            {conflict.standardName}
                          </td>
                          <td className="px-3 py-2 font-mono text-muted-foreground whitespace-nowrap tabular-nums">
                            {conflict.year}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono whitespace-nowrap tabular-nums ${
                              choice === "existing"
                                ? "font-semibold text-foreground"
                                : "text-muted-foreground line-through"
                            }`}
                          >
                            {formatInrFee(conflict.existingValue)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono whitespace-nowrap tabular-nums ${
                              choice === "csv"
                                ? "font-semibold text-foreground"
                                : "text-muted-foreground line-through"
                            }`}
                          >
                            {formatInrFee(conflict.csvValue)}
                          </td>
                          <td className="px-3 py-2 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1 rounded-md border border-border bg-background p-0.5">
                              <button
                                type="button"
                                onClick={() =>
                                  onConflictChoiceChange(
                                    conflict.key,
                                    "existing"
                                  )
                                }
                                className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                                  choice === "existing"
                                    ? "bg-foreground text-background"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                Keep existing
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  onConflictChoiceChange(conflict.key, "csv")
                                }
                                className={`rounded px-2 py-0.5 text-[11px] font-medium cursor-pointer transition-colors ${
                                  choice === "csv"
                                    ? "bg-foreground text-background"
                                    : "text-muted-foreground hover:text-foreground"
                                }`}
                              >
                                Use CSV
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Replace Impact Warnings & Typed Name Confirmation */}
      {mode === "replace" && (
        <div className="space-y-3 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-xs">
          {replaceImpact.warnings.length > 0 ? (
            <ul className="space-y-1.5 text-destructive">
              {replaceImpact.warnings.map((warn, idx) => (
                <li key={`replace-warn-${idx}`} className="flex items-start gap-2">
                  <AlertTriangle
                    className="mt-0.5 size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{warn}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-foreground">
              All existing standards and years will be overwritten with the CSV
              values. No year columns or standards will be removed.
            </p>
          )}

          <div className="space-y-1.5 pt-1">
            <label
              htmlFor="confirm-replace-schedule-name"
              className="block font-medium text-foreground"
            >
              Type <span className="font-mono font-semibold">{scheduleName}</span>{" "}
              to confirm replacing all data
            </label>
            <input
              id="confirm-replace-schedule-name"
              type="text"
              value={confirmScheduleName}
              onChange={(e) => onConfirmScheduleNameChange(e.target.value)}
              placeholder={scheduleName}
              className={`h-9 max-w-sm w-full rounded-lg border bg-background px-3 text-sm text-foreground outline-none focus-visible:ring-2 ${
                confirmScheduleName && !replaceConfirmed
                  ? "border-destructive focus-visible:ring-destructive/30"
                  : "border-input focus-visible:border-ring focus-visible:ring-ring/40"
              }`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
