"use client";

import { useState } from "react";
import { AlertCircle, AlertTriangle, Merge, RotateCcw } from "lucide-react";
import {
  AMBIGUOUS_STREAM_CHOICES,
  CANONICAL_STANDARD_OPTIONS,
  YEAR_OVERRIDE_OPTIONS,
  buildCustomStandardMapping,
  type AmbiguousStreamChoice,
  type DuplicateStandardConflict,
  type ParsedStandardRow,
  type StandardMappingOverride,
  type YearColumnMapping,
} from "@/lib/fees/csv-parser";

interface MappingConfirmationTablesProps {
  yearMappings: YearColumnMapping[];
  mappingRows: ParsedStandardRow[];
  duplicateConflicts: DuplicateStandardConflict[];
  mergedStandardIds: string[];
  yearOverrides: Record<number, string>;
  standardOverrides: Record<number, StandardMappingOverride>;
  streamResolutions: Record<number, AmbiguousStreamChoice>;
  onYearOverrideChange: (sourceIndex: number, value: string | null) => void;
  onStandardOverrideChange: (
    rowNumber: number,
    override: StandardMappingOverride | null
  ) => void;
  onStreamResolutionChange: (
    rowNumber: number,
    choice: AmbiguousStreamChoice
  ) => void;
  onMergeDuplicate: (canonicalId: string) => void;
  onUnmergeDuplicate: (canonicalId: string) => void;
  onResetAllOverrides: () => void;
}

const DIRECTION_STYLES: Record<YearColumnMapping["directionLabel"], string> = {
  oldest:
    "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300",
  newest:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-300",
  single:
    "border-border bg-muted text-foreground",
  middle:
    "border-border bg-background text-muted-foreground",
  ignored:
    "border-border bg-muted/60 text-muted-foreground line-through",
};

const CUSTOM_SENTINEL = "__create_custom__";

const GROUPED_OPTIONS = [
  {
    label: "Pre-Primary",
    items: CANONICAL_STANDARD_OPTIONS.filter((o) => o.group === "Pre-Primary"),
  },
  {
    label: "Classes 1–10",
    items: CANONICAL_STANDARD_OPTIONS.filter((o) => o.group === "Classes 1–10"),
  },
  {
    label: "Class 11–12 & Streams",
    items: CANONICAL_STANDARD_OPTIONS.filter(
      (o) => o.group === "Class 11–12 & Streams"
    ),
  },
];

export function MappingConfirmationTables({
  yearMappings,
  mappingRows,
  duplicateConflicts,
  mergedStandardIds,
  yearOverrides,
  standardOverrides,
  streamResolutions,
  onYearOverrideChange,
  onStandardOverrideChange,
  onStreamResolutionChange,
  onMergeDuplicate,
  onUnmergeDuplicate,
  onResetAllOverrides,
}: MappingConfirmationTablesProps) {
  const [customDraftRow, setCustomDraftRow] = useState<number | null>(null);
  const [customDraftText, setCustomDraftText] = useState("");

  const hasAnyOverride =
    Object.keys(yearOverrides).length > 0 ||
    Object.keys(standardOverrides).length > 0 ||
    Object.keys(streamResolutions).length > 0 ||
    mergedStandardIds.length > 0;

  function commitCustomStandard(rowNumber: number) {
    const trimmed = customDraftText.trim();
    if (!trimmed) {
      setCustomDraftRow(null);
      setCustomDraftText("");
      return;
    }
    const mapping = buildCustomStandardMapping(trimmed);
    onStandardOverrideChange(rowNumber, mapping);
    setCustomDraftRow(null);
    setCustomDraftText("");
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-foreground">
            Confirm Auto-Mappings Before Import
          </h3>
          <p className="text-xs text-muted-foreground">
            Every normalized year header and standard name is shown below.
            Override any row via its dropdown — nothing is silently modified.
          </p>
        </div>

        {hasAnyOverride && (
          <button
            type="button"
            onClick={onResetAllOverrides}
            className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
            <span>Reset overrides</span>
          </button>
        )}
      </div>

      {/* Table 1 — Year Column Mapping */}
      <div className="overflow-hidden rounded-lg border border-border">
        <div className="flex items-center justify-between border-b border-border bg-muted/35 px-4 py-2.5">
          <h4 className="text-xs font-semibold text-foreground">
            Table 1 — Year Column Mapping
          </h4>
          <span className="text-[11px] text-muted-foreground tabular-nums">
            {yearMappings.filter((m) => !m.ignored).length} active /{" "}
            {yearMappings.length} detected
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/20 font-medium text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Raw header</th>
                <th className="px-4 py-2.5">Normalized</th>
                <th className="px-4 py-2.5">Direction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {yearMappings.map((mapping) => {
                const selectValue = mapping.ignored
                  ? "ignore"
                  : mapping.canonicalYear;

                return (
                  <tr
                    key={`${mapping.sourceIndex}-${mapping.sourceHeader}`}
                    className={
                      mapping.ignored ? "bg-muted/20 opacity-70" : "hover:bg-muted/15"
                    }
                  >
                    <td className="px-4 py-2.5 font-mono text-foreground whitespace-nowrap">
                      {mapping.sourceHeader}
                      {mapping.overridden && (
                        <span className="ml-2 rounded border border-border bg-muted px-1.5 py-0.5 font-sans text-[10px] font-medium text-muted-foreground">
                          Edited
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-2">
                      <select
                        aria-label={`Normalized year for column ${mapping.sourceHeader}`}
                        value={selectValue}
                        onChange={(e) => {
                          const next = e.target.value;
                          if (next === mapping.autoCanonicalYear) {
                            onYearOverrideChange(mapping.sourceIndex, null);
                          } else {
                            onYearOverrideChange(mapping.sourceIndex, next);
                          }
                        }}
                        className="h-8 rounded-md border border-input bg-background px-2.5 font-mono text-xs text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                      >
                        {!YEAR_OVERRIDE_OPTIONS.includes(
                          mapping.autoCanonicalYear
                        ) && (
                          <option value={mapping.autoCanonicalYear}>
                            {mapping.autoCanonicalYear}
                          </option>
                        )}
                        {YEAR_OVERRIDE_OPTIONS.map((year) => (
                          <option key={year} value={year}>
                            {year}
                          </option>
                        ))}
                        <option value="ignore">Ignore column</option>
                      </select>
                    </td>

                    <td className="px-4 py-2.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded border px-2 py-0.5 text-[11px] font-medium capitalize ${
                          DIRECTION_STYLES[mapping.directionLabel]
                        }`}
                      >
                        {mapping.directionLabel}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Duplicate Standard Conflicts Banner with one-click Merge */}
      {duplicateConflicts.length > 0 && (
        <div
          role="alert"
          className="space-y-2.5 rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-xs text-destructive"
        >
          {duplicateConflicts.map((conflict) => (
            <div
              key={conflict.canonicalId}
              className="flex flex-wrap items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span className="font-medium">{conflict.message}</span>
              </div>
              <button
                type="button"
                onClick={() => onMergeDuplicate(conflict.canonicalId)}
                className="inline-flex h-7 items-center gap-1.5 rounded-md border border-destructive/40 bg-background px-2.5 text-xs font-medium text-destructive transition-colors hover:bg-destructive/10 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Merge className="size-3.5" aria-hidden="true" />
                <span>Merge into {conflict.canonicalName}</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {mergedStandardIds.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 px-4 py-2.5 text-xs text-foreground">
          <span>
            Merged duplicate rows for:{" "}
            <span className="font-mono font-medium">
              {mergedStandardIds.join(", ")}
            </span>
          </span>
          <div className="flex flex-wrap gap-2">
            {mergedStandardIds.map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => onUnmergeDuplicate(id)}
                className="text-xs font-medium text-muted-foreground underline underline-offset-4 hover:text-foreground cursor-pointer"
              >
                Undo {id}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Table 2 — Standard Name Mapping */}
      {mappingRows.length > 0 && (
        <div className="overflow-hidden rounded-lg border border-border">
          <div className="flex items-center justify-between border-b border-border bg-muted/35 px-4 py-2.5">
            <h4 className="text-xs font-semibold text-foreground">
              Table 2 — Standard Name Mapping
            </h4>
            <span className="text-[11px] text-muted-foreground tabular-nums">
              {mappingRows.length} source row{mappingRows.length === 1 ? "" : "s"}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/20 font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5">Raw name</th>
                  <th className="px-4 py-2.5 min-w-[240px]">Canonical</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Base</th>
                  <th className="px-4 py-2.5 whitespace-nowrap">Stream</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {mappingRows.map((row) => {
                  const hasCanonicalMatch = CANONICAL_STANDARD_OPTIONS.some(
                    (opt) => opt.id === row.id
                  );
                  const currentSelectValue =
                    customDraftRow === row.rowNumber
                      ? CUSTOM_SENTINEL
                      : hasCanonicalMatch
                        ? row.id
                        : row.id;

                  const rowBg = row.isDuplicate
                    ? "bg-destructive/5"
                    : row.needsStreamChoice
                      ? "bg-amber-50/70 dark:bg-amber-950/20"
                      : "hover:bg-muted/15";

                  return (
                    <tr key={row.rowNumber} className={rowBg}>
                      <td className="px-4 py-2.5 align-top whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                            R{row.rowNumber}
                          </span>
                          <span className="font-medium text-foreground">
                            {row.rawStandard}
                          </span>
                        </div>
                        {row.isDuplicate && (
                          <p className="mt-1 text-[11px] font-medium text-destructive">
                            Duplicate mapping
                          </p>
                        )}
                      </td>

                      <td className="px-4 py-2 align-top">
                        <select
                          aria-label={`Canonical mapping for row ${row.rowNumber} (${row.rawStandard})`}
                          value={currentSelectValue}
                          onChange={(e) => {
                            const val = e.target.value;
                            if (val === CUSTOM_SENTINEL) {
                              setCustomDraftRow(row.rowNumber);
                              setCustomDraftText(row.name);
                              return;
                            }
                            setCustomDraftRow((prev) =>
                              prev === row.rowNumber ? null : prev
                            );
                            const opt = CANONICAL_STANDARD_OPTIONS.find(
                              (item) => item.id === val
                            );
                            if (!opt) return;
                            onStandardOverrideChange(row.rowNumber, {
                              mode: "canonical",
                              id: opt.id,
                              name: opt.name,
                              baseStandard: opt.baseStandard,
                              stream: opt.stream,
                              order: opt.order,
                            });
                          }}
                          className="h-8 w-full max-w-[260px] rounded-md border border-input bg-background px-2.5 text-xs text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                        >
                          {!hasCanonicalMatch && (
                            <option value={row.id}>
                              {row.name} (custom · {row.id})
                            </option>
                          )}
                          {GROUPED_OPTIONS.map((group) => (
                            <optgroup key={group.label} label={group.label}>
                              {group.items.map((opt) => (
                                <option key={opt.id} value={opt.id}>
                                  {opt.label}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                          <option value={CUSTOM_SENTINEL}>
                            + Create custom standard...
                          </option>
                        </select>

                        {customDraftRow === row.rowNumber && (
                          <div className="mt-2 flex flex-wrap items-center gap-1.5">
                            <input
                              type="text"
                              autoFocus
                              value={customDraftText}
                              onChange={(e) =>
                                setCustomDraftText(e.target.value)
                              }
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  commitCustomStandard(row.rowNumber);
                                } else if (e.key === "Escape") {
                                  setCustomDraftRow(null);
                                  setCustomDraftText("");
                                }
                              }}
                              placeholder="e.g. Class 11 Vocational"
                              aria-label="Custom standard name"
                              className="h-7 flex-1 min-w-[160px] rounded-md border border-input bg-background px-2 text-xs text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                            />
                            <button
                              type="button"
                              onClick={() => commitCustomStandard(row.rowNumber)}
                              className="h-7 rounded-md bg-primary px-2.5 text-[11px] font-medium text-primary-foreground hover:bg-primary/90 cursor-pointer"
                            >
                              Apply
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setCustomDraftRow(null);
                                setCustomDraftText("");
                              }}
                              className="h-7 rounded-md border border-border bg-background px-2 text-[11px] text-muted-foreground hover:bg-muted cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        )}

                        {row.needsStreamChoice && (
                          <div className="mt-2 space-y-1.5 rounded-md border border-amber-200 bg-amber-50 p-2.5 dark:border-amber-800/60 dark:bg-amber-950/40">
                            <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-950 dark:text-amber-200">
                              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                              <span>{row.baseStandard} — which stream?</span>
                            </p>
                            <div className="flex flex-wrap gap-1">
                              {AMBIGUOUS_STREAM_CHOICES.map((choice) => (
                                <button
                                  key={choice}
                                  type="button"
                                  onClick={() =>
                                    onStreamResolutionChange(
                                      row.rowNumber,
                                      choice
                                    )
                                  }
                                  className="rounded border border-amber-300 bg-background px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:bg-amber-100 dark:hover:bg-amber-900/50 cursor-pointer"
                                >
                                  {choice}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                        {row.overridden && (
                          <button
                            type="button"
                            onClick={() =>
                              onStandardOverrideChange(row.rowNumber, null)
                            }
                            className="mt-1 inline-block text-[11px] text-muted-foreground underline underline-offset-2 hover:text-foreground cursor-pointer"
                          >
                            Reset to auto ({row.autoName})
                          </button>
                        )}
                      </td>

                      <td className="px-4 py-2.5 align-top text-foreground whitespace-nowrap">
                        <div>{row.baseStandard}</div>
                        <div className="mt-0.5 font-mono text-[10px] text-muted-foreground">
                          {row.id}
                        </div>
                      </td>

                      <td className="px-4 py-2.5 align-top whitespace-nowrap">
                        {row.stream ? (
                          <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                            {row.stream}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">—</span>
                        )}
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
  );
}
