"use client";

import { AlertCircle, AlertTriangle, Check, Link2, RotateCcw } from "lucide-react";
import {
  FACT_SOURCE_LABELS,
  FACT_SOURCE_OPTIONS,
  KNOWN_ACTIVITIES,
  KNOWN_ACTIVITY_LABELS,
  normalizeActivities,
  partitionActivities,
} from "@/lib/schemas/school-facts";
import {
  formatFactValue,
  isDataFieldKey,
  type CrossSourceConflictOption,
  type FactFieldConfig,
} from "@/lib/schemas/school-facts-editor";
import type {
  FactSource,
  PreservedAlternateValue,
  SchoolFactFieldKey,
} from "@/types";

interface FactsFieldRowProps {
  config: FactFieldConfig;
  value: string;
  source: FactSource;
  sourceUrl: string;
  notApplicable: boolean;
  inlineError?: string;
  urlError?: string;
  ptrPreviewText?: string;
  ptrPreviewFlagged?: boolean;
  conflictOptions?: CrossSourceConflictOption[];
  preservedAlternates?: PreservedAlternateValue[];
  onValueChange: (val: string) => void;
  onClearValue: () => void;
  onSourceChange: (src: FactSource) => void;
  onSourceUrlChange: (url: string) => void;
  onNotApplicableChange: (na: boolean) => void;
  onSelectConflictPrimary: (option: CrossSourceConflictOption) => void;
}

export function FactsFieldRow({
  config,
  value,
  source,
  sourceUrl,
  notApplicable,
  inlineError,
  urlError,
  ptrPreviewText,
  ptrPreviewFlagged,
  conflictOptions,
  preservedAlternates,
  onValueChange,
  onClearValue,
  onSourceChange,
  onSourceUrlChange,
  onNotApplicableChange,
  onSelectConflictPrimary,
}: FactsFieldRowProps) {
  const isNaOnly = config.kind === "na_only";
  const hasValue = value.trim() !== "";
  const hasConflict = Boolean(conflictOptions && conflictOptions.length >= 2);

  const activityParts =
    config.kind === "activities"
      ? partitionActivities(
          normalizeActivities(
            value
              .split(",")
              .map((s) => s.trim())
              .filter(Boolean)
          )
        )
      : null;

  const toggleKnownActivity = (activity: string) => {
    const tokens = value
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const normalized = normalizeActivities(tokens) ?? [];
    const exists = normalized.some(
      (item) => item.toLowerCase() === activity.toLowerCase()
    );
    const next = exists
      ? normalized.filter(
          (item) => item.toLowerCase() !== activity.toLowerCase()
        )
      : [...normalized, activity];
    onValueChange(next.join(", "));
  };

  return (
    <div
      id={`fact-row-${config.key}`}
      className={`px-5 py-4 transition-colors ${
        inlineError || urlError
          ? "bg-destructive/5"
          : hasConflict
            ? "bg-amber-50/40"
            : notApplicable
              ? "bg-muted/20"
              : ""
      }`}
    >
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12 lg:items-start">
        {/* Field label & hint */}
        <div className="lg:col-span-3 space-y-1 pt-0.5">
          <div className="flex flex-wrap items-center gap-2">
            <label
              htmlFor={`fact-input-${config.key}`}
              className={`text-sm font-medium ${
                notApplicable
                  ? "text-muted-foreground line-through"
                  : "text-foreground"
              }`}
            >
              {config.label}
            </label>
            {config.unit && (
              <span className="font-mono text-[10px] text-muted-foreground">
                ({config.unit})
              </span>
            )}
          </div>
          {config.hint && (
            <p className="text-[11px] leading-snug text-muted-foreground">
              {config.hint}
            </p>
          )}
          {!hasValue && !isNaOnly && !notApplicable && (
            <p className="font-mono text-[10px] text-muted-foreground">
              unset (undefined)
            </p>
          )}
        </div>

        {/* Value input */}
        <div className="lg:col-span-3 space-y-1.5">
          {isNaOnly ? (
            <p className="flex h-9 items-center text-xs text-muted-foreground">
              {notApplicable
                ? "Marked not applicable for this school."
                : "Not flagged — toggle N/A if inapplicable."}
            </p>
          ) : config.kind === "boolean" ? (
            <div className="flex items-center gap-1.5">
              <select
                id={`fact-input-${config.key}`}
                value={value}
                disabled={notApplicable}
                onChange={(e) => onValueChange(e.target.value)}
                aria-invalid={Boolean(inlineError)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">Not reported</option>
                <option value="true">Yes</option>
                <option value="false">No</option>
              </select>
              {hasValue && !notApplicable && (
                <button
                  type="button"
                  onClick={onClearValue}
                  title="Clear to undefined"
                  aria-label={`Clear ${config.label}`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : config.kind === "coed" ? (
            <div className="flex items-center gap-1.5">
              <select
                id={`fact-input-${config.key}`}
                value={value}
                disabled={notApplicable}
                onChange={(e) => onValueChange(e.target.value)}
                aria-invalid={Boolean(inlineError)}
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm disabled:cursor-not-allowed disabled:opacity-50"
              >
                <option value="">Not reported</option>
                <option value="coed">Co-ed</option>
                <option value="boys">Boys only</option>
                <option value="girls">Girls only</option>
              </select>
              {hasValue && !notApplicable && (
                <button
                  type="button"
                  onClick={onClearValue}
                  title="Clear to undefined"
                  aria-label={`Clear ${config.label}`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          ) : config.kind === "activities" ? (
            <div className="space-y-2">
              <div className="flex flex-wrap gap-1.5">
                {KNOWN_ACTIVITIES.map((act) => {
                  const selected = Boolean(activityParts?.known.includes(act));
                  return (
                    <button
                      key={act}
                      type="button"
                      disabled={notApplicable}
                      onClick={() => toggleKnownActivity(act)}
                      aria-pressed={selected}
                      className={`rounded-md border px-2 py-0.5 text-[11px] transition-colors disabled:opacity-50 ${
                        selected
                          ? "border-foreground bg-foreground text-background"
                          : "border-border bg-background text-foreground hover:bg-muted"
                      }`}
                    >
                      {KNOWN_ACTIVITY_LABELS[act]}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  id={`fact-input-${config.key}`}
                  type="text"
                  disabled={notApplicable}
                  placeholder={config.placeholder}
                  value={value}
                  onChange={(e) => onValueChange(e.target.value)}
                  className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                />
                {hasValue && !notApplicable && (
                  <button
                    type="button"
                    onClick={onClearValue}
                    title="Clear to undefined"
                    aria-label={`Clear ${config.label}`}
                    className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
              {activityParts && activityParts.other.length > 0 && (
                <p className="text-[11px] text-muted-foreground">
                  Stored under{" "}
                  <span className="font-medium text-foreground">Other</span>:{" "}
                  {activityParts.other.join(", ")}
                </p>
              )}
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <input
                id={`fact-input-${config.key}`}
                type="text"
                inputMode={
                  config.kind === "decimal" ||
                  config.kind === "pct" ||
                  config.kind === "ptr"
                    ? "decimal"
                    : "numeric"
                }
                disabled={notApplicable}
                placeholder={config.placeholder ?? "—"}
                value={value}
                onChange={(e) => onValueChange(e.target.value)}
                aria-invalid={Boolean(inlineError)}
                className={`h-9 w-full rounded-md border bg-background px-2.5 font-mono text-sm tabular-nums disabled:cursor-not-allowed disabled:opacity-50 ${
                  inlineError ? "border-destructive" : "border-input"
                }`}
              />
              {hasValue && !notApplicable && (
                <button
                  type="button"
                  onClick={onClearValue}
                  title="Clear to undefined"
                  aria-label={`Clear ${config.label}`}
                  className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {ptrPreviewText && (
            <p
              className={`flex items-center gap-1 text-[11px] ${
                ptrPreviewFlagged ? "text-amber-800" : "text-muted-foreground"
              }`}
            >
              {ptrPreviewFlagged && (
                <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
              )}
              <span>{ptrPreviewText}</span>
            </p>
          )}
        </div>

        {/* Per-field source dropdown */}
        <div className="lg:col-span-2">
          {!isNaOnly && (
            <label className="block space-y-1">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground lg:sr-only">
                Source
              </span>
              <select
                value={source}
                disabled={notApplicable}
                aria-label={`${config.label} source`}
                onChange={(e) => onSourceChange(e.target.value as FactSource)}
                className="h-9 w-full rounded-md border border-input bg-background px-2 text-xs disabled:cursor-not-allowed disabled:opacity-50"
              >
                {FACT_SOURCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {FACT_SOURCE_LABELS[opt]}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        {/* Per-field optional source URL */}
        <div className="lg:col-span-3">
          {!isNaOnly && (
            <label className="relative block">
              <span className="text-[10px] font-mono uppercase tracking-wider text-muted-foreground lg:sr-only">
                Source URL
              </span>
              <Link2
                className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                type="url"
                disabled={notApplicable}
                placeholder="Optional source URL"
                aria-label={`${config.label} source URL`}
                aria-invalid={Boolean(urlError)}
                value={sourceUrl}
                onChange={(e) => onSourceUrlChange(e.target.value)}
                className={`h-9 w-full rounded-md border bg-background pl-8 pr-2.5 text-xs disabled:cursor-not-allowed disabled:opacity-50 ${
                  urlError ? "border-destructive" : "border-input"
                }`}
              />
            </label>
          )}
        </div>

        {/* Mark N/A toggle */}
        <div className="lg:col-span-1 flex lg:justify-end pt-1.5">
          <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-medium text-muted-foreground hover:text-foreground">
            <input
              type="checkbox"
              checked={notApplicable}
              onChange={(e) => onNotApplicableChange(e.target.checked)}
              aria-label={`Mark ${config.label} not applicable`}
            />
            <span>N/A</span>
          </label>
        </div>
      </div>

      {/* Inline validation errors */}
      {(inlineError || urlError) && (
        <div className="mt-2 space-y-1">
          {inlineError && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-xs font-medium text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{inlineError}</span>
            </p>
          )}
          {urlError && (
            <p
              role="alert"
              className="flex items-center gap-1.5 text-xs font-medium text-destructive"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>Source URL: {urlError}</span>
            </p>
          )}
        </div>
      )}

      {/* Side-by-side conflicting values across sources */}
      {hasConflict && isDataFieldKey(config.key) && conflictOptions && (
        <div className="mt-3 rounded-md border border-amber-300/80 bg-amber-50 p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-950">
              <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>
                Conflicting values across sources — select primary (non-primary
                value will be preserved)
              </span>
            </p>
          </div>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {conflictOptions.map((opt) => {
              const isSelected = opt.fromActiveDraft;
              return (
                <div
                  key={`${config.key}-${opt.source}`}
                  className={`flex flex-col justify-between gap-2 rounded-md border p-2.5 text-xs ${
                    isSelected
                      ? "border-foreground bg-background"
                      : "border-amber-200 bg-background/80"
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-medium text-foreground">
                        {FACT_SOURCE_LABELS[opt.source]}
                      </span>
                      {isSelected && (
                        <span className="inline-flex items-center gap-1 font-mono text-[10px] font-medium text-emerald-700">
                          <Check className="h-3 w-3" aria-hidden="true" />
                          Primary
                        </span>
                      )}
                    </div>
                    <p className="font-mono text-sm font-medium text-foreground tabular-nums">
                      {formatFactValue(config.key as SchoolFactFieldKey, opt.value)}
                    </p>
                    {opt.retrievedAt && (
                      <p className="text-[10px] text-muted-foreground">
                        Retrieved {opt.retrievedAt.slice(0, 10)}
                      </p>
                    )}
                  </div>
                  {!isSelected && (
                    <button
                      type="button"
                      onClick={() => onSelectConflictPrimary(opt)}
                      className="inline-flex h-7 items-center justify-center rounded border border-border bg-muted/40 px-2.5 text-[11px] font-medium text-foreground hover:bg-muted"
                    >
                      Use as primary
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Non-conflicting preserved alternates disclosure */}
      {!hasConflict &&
        isDataFieldKey(config.key) &&
        preservedAlternates &&
        preservedAlternates.length > 0 && (
          <p className="mt-2 text-[11px] text-muted-foreground">
            Preserved alternate:{" "}
            {preservedAlternates
              .map(
                (alt) =>
                  `${FACT_SOURCE_LABELS[alt.source]}: ${formatFactValue(
                    config.key as SchoolFactFieldKey,
                    alt.value
                  )}`
              )
              .join(" · ")}
          </p>
        )}
    </div>
  );
}
