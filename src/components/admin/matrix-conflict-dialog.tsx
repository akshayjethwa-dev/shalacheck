"use client";

import { useMemo, useState } from "react";
import { AlertTriangle, Check, GitMerge, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { FeeSchedule, StandardFee } from "@/types";

interface MatrixConflictDialogProps {
  localYears: string[];
  localStandards: StandardFee[];
  localNotes: string[];
  serverSchedule: FeeSchedule;
  onKeepMine: () => void;
  onKeepTheirs: () => void;
  onApplyMerge: (merged: {
    years: string[];
    standards: StandardFee[];
    notes: string[];
  }) => void;
  onClose: () => void;
  saving?: boolean;
}

interface CellDiffItem {
  key: string;
  standardId: string;
  standardName: string;
  year: string;
  mineValue: number | null;
  theirsValue: number | null;
}

const fmt = (v: number | null | undefined) =>
  v === null || v === undefined
    ? "—"
    : new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(v);

export function MatrixConflictDialog({
  localYears,
  localStandards,
  localNotes,
  serverSchedule,
  onKeepMine,
  onKeepTheirs,
  onApplyMerge,
  onClose,
  saving = false,
}: MatrixConflictDialogProps) {
  const [mergeMode, setMergeMode] = useState(false);
  const [cellChoices, setCellChoices] = useState<
    Record<string, "mine" | "theirs">
  >({});

  const diff = useMemo(() => {
    const localYearSet = new Set(localYears);
    const serverYearSet = new Set(serverSchedule.years);
    const unionYears = Array.from(
      new Set([...localYears, ...serverSchedule.years])
    ).sort((a, b) => a.localeCompare(b));

    const addedYears = localYears.filter((y) => !serverYearSet.has(y));
    const removedYears = serverSchedule.years.filter(
      (y) => !localYearSet.has(y)
    );

    const localById = new Map(localStandards.map((s) => [s.id, s]));
    const serverById = new Map(serverSchedule.standards.map((s) => [s.id, s]));

    const addedStandards = localStandards.filter((s) => !serverById.has(s.id));
    const removedStandards = serverSchedule.standards.filter(
      (s) => !localById.has(s.id)
    );
    const renamedStandards: Array<{ id: string; mine: string; theirs: string }> =
      [];
    const cellDiffs: CellDiffItem[] = [];

    for (const localStd of localStandards) {
      const serverStd = serverById.get(localStd.id);
      if (!serverStd) continue;
      if (localStd.name !== serverStd.name) {
        renamedStandards.push({
          id: localStd.id,
          mine: localStd.name,
          theirs: serverStd.name,
        });
      }

      for (const year of unionYears) {
        const lIdx = localYears.indexOf(year);
        const sIdx = serverSchedule.years.indexOf(year);
        const mineVal = lIdx >= 0 ? (localStd.fees[lIdx] ?? null) : null;
        const theirsVal = sIdx >= 0 ? (serverStd.fees[sIdx] ?? null) : null;
        if (mineVal !== theirsVal) {
          cellDiffs.push({
            key: `${localStd.id}::${year}`,
            standardId: localStd.id,
            standardName: localStd.name,
            year,
            mineValue: mineVal,
            theirsValue: theirsVal,
          });
        }
      }
    }

    const notesChanged =
      localNotes.join("\n") !== serverSchedule.notes.join("\n");

    return {
      unionYears,
      addedYears,
      removedYears,
      addedStandards,
      removedStandards,
      renamedStandards,
      cellDiffs,
      notesChanged,
    };
  }, [localYears, localStandards, localNotes, serverSchedule]);

  function handleConfirmMerge() {
    const localById = new Map(localStandards.map((s) => [s.id, s]));
    const serverById = new Map(serverSchedule.standards.map((s) => [s.id, s]));
    const orderedIds = Array.from(
      new Set([
        ...localStandards.map((s) => s.id),
        ...serverSchedule.standards.map((s) => s.id),
      ])
    );

    const mergedStandards: StandardFee[] = orderedIds.map((id, idx) => {
      const localStd = localById.get(id);
      const serverStd = serverById.get(id);
      const base = localStd ?? serverStd!;

      const mergedFees = diff.unionYears.map((year) => {
        const key = `${id}::${year}`;
        const choice = cellChoices[key] ?? "mine";
        const lIdx = localYears.indexOf(year);
        const sIdx = serverSchedule.years.indexOf(year);
        const mineVal =
          localStd && lIdx >= 0 ? (localStd.fees[lIdx] ?? null) : null;
        const theirsVal =
          serverStd && sIdx >= 0 ? (serverStd.fees[sIdx] ?? null) : null;

        if (!localStd) return theirsVal;
        if (!serverStd) return mineVal;
        return choice === "theirs" ? theirsVal : mineVal;
      });

      return {
        ...base,
        order: idx,
        fees: mergedFees,
      };
    });

    const mergedNotes = Array.from(
      new Set([...localNotes, ...serverSchedule.notes])
    ).filter(Boolean);

    onApplyMerge({
      years: diff.unionYears,
      standards: mergedStandards,
      notes: mergedNotes,
    });
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="conflict-dialog-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
    >
      <div className="flex max-h-[85vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-border bg-card shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="flex items-start gap-2.5">
            <AlertTriangle
              className="mt-0.5 size-5 shrink-0 text-amber-600 dark:text-amber-400"
              aria-hidden="true"
            />
            <div>
              <h2
                id="conflict-dialog-title"
                className="text-base font-semibold text-foreground"
              >
                Concurrent Edit Conflict
              </h2>
              <p className="mt-0.5 text-xs text-muted-foreground">
                This schedule was updated at{" "}
                <span className="font-mono">
                  {new Date(serverSchedule.updatedAt).toLocaleString()}
                </span>{" "}
                while you were editing. Choose how to resolve before saving.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close conflict dialog"
            className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer"
          >
            <X className="size-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          {/* Structural changes summary */}
          {(diff.addedYears.length > 0 ||
            diff.removedYears.length > 0 ||
            diff.addedStandards.length > 0 ||
            diff.removedStandards.length > 0 ||
            diff.renamedStandards.length > 0 ||
            diff.notesChanged) && (
            <div className="space-y-1.5 rounded-lg border border-border bg-muted/30 p-3.5">
              <p className="font-semibold text-foreground">
                Structural changes detected
              </p>
              <ul className="list-disc space-y-1 pl-4 text-muted-foreground">
                {diff.addedYears.length > 0 && (
                  <li>
                    Years in yours only:{" "}
                    <span className="font-mono text-foreground">
                      {diff.addedYears.join(", ")}
                    </span>
                  </li>
                )}
                {diff.removedYears.length > 0 && (
                  <li>
                    Years in theirs only:{" "}
                    <span className="font-mono text-foreground">
                      {diff.removedYears.join(", ")}
                    </span>
                  </li>
                )}
                {diff.addedStandards.length > 0 && (
                  <li>
                    Standards in yours only:{" "}
                    <span className="text-foreground">
                      {diff.addedStandards.map((s) => s.name).join(", ")}
                    </span>
                  </li>
                )}
                {diff.removedStandards.length > 0 && (
                  <li>
                    Standards in theirs only:{" "}
                    <span className="text-foreground">
                      {diff.removedStandards.map((s) => s.name).join(", ")}
                    </span>
                  </li>
                )}
                {diff.renamedStandards.map((item) => (
                  <li key={item.id}>
                    Renamed <span className="font-mono">{item.id}</span>: yours{" "}
                    <strong className="text-foreground">
                      &ldquo;{item.mine}&rdquo;
                    </strong>{" "}
                    vs theirs{" "}
                    <strong className="text-foreground">
                      &ldquo;{item.theirs}&rdquo;
                    </strong>
                  </li>
                ))}
                {diff.notesChanged && <li>Footnotes differ between versions.</li>}
              </ul>
            </div>
          )}

          {/* Cell-by-cell diff table */}
          {diff.cellDiffs.length === 0 ? (
            <p className="text-muted-foreground">
              No cell value differences found — only timestamps or structural
              ordering changed.
            </p>
          ) : (
            <div className="overflow-hidden rounded-lg border border-border">
              <div className="border-b border-border bg-muted/40 px-4 py-2 font-semibold text-foreground">
                Cell differences ({diff.cellDiffs.length})
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/20 text-muted-foreground">
                    <tr>
                      <th className="px-4 py-2">Standard</th>
                      <th className="px-3 py-2 font-mono">Year</th>
                      <th className="px-3 py-2 text-right">Mine</th>
                      <th className="px-3 py-2 text-right">Theirs</th>
                      {mergeMode && (
                        <th className="px-3 py-2 text-right">Use</th>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {diff.cellDiffs.map((item) => {
                      const picked = cellChoices[item.key] ?? "mine";
                      return (
                        <tr key={item.key} className="hover:bg-muted/15">
                          <td className="px-4 py-2 font-medium text-foreground">
                            {item.standardName}
                          </td>
                          <td className="px-3 py-2 font-mono text-muted-foreground tabular-nums">
                            {item.year}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums ${
                              mergeMode && picked === "mine"
                                ? "font-semibold text-emerald-700 dark:text-emerald-400"
                                : "text-foreground"
                            }`}
                          >
                            {fmt(item.mineValue)}
                          </td>
                          <td
                            className={`px-3 py-2 text-right font-mono tabular-nums ${
                              mergeMode && picked === "theirs"
                                ? "font-semibold text-sky-700 dark:text-sky-400"
                                : "text-foreground"
                            }`}
                          >
                            {fmt(item.theirsValue)}
                          </td>
                          {mergeMode && (
                            <td className="px-3 py-2 text-right whitespace-nowrap">
                              <div className="inline-flex rounded border border-border overflow-hidden">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCellChoices((prev) => ({
                                      ...prev,
                                      [item.key]: "mine",
                                    }))
                                  }
                                  className={`px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                                    picked === "mine"
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-background text-muted-foreground hover:bg-muted"
                                  }`}
                                >
                                  Mine
                                </button>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setCellChoices((prev) => ({
                                      ...prev,
                                      [item.key]: "theirs",
                                    }))
                                  }
                                  className={`px-2 py-0.5 text-[11px] font-medium cursor-pointer ${
                                    picked === "theirs"
                                      ? "bg-primary text-primary-foreground"
                                      : "bg-background text-muted-foreground hover:bg-muted"
                                  }`}
                                >
                                  Theirs
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border bg-muted/20 px-5 py-3.5">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={onClose}
            disabled={saving}
            className="cursor-pointer"
          >
            Cancel
          </Button>

          <div className="flex flex-wrap items-center gap-2">
            {!mergeMode ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={onKeepTheirs}
                  disabled={saving}
                  className="cursor-pointer"
                >
                  Keep theirs
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMergeMode(true)}
                  disabled={saving}
                  className="cursor-pointer"
                >
                  <GitMerge className="size-3.5" aria-hidden="true" />
                  <span>Merge manually</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={onKeepMine}
                  disabled={saving}
                  className="cursor-pointer"
                >
                  Keep mine
                </Button>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setMergeMode(false)}
                  disabled={saving}
                  className="cursor-pointer"
                >
                  Back
                </Button>
                <Button
                  type="button"
                  size="sm"
                  onClick={handleConfirmMerge}
                  disabled={saving}
                  className="cursor-pointer"
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  <span>Apply merged version</span>
                </Button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
