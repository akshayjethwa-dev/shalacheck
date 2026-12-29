"use client";

import { useMemo, useRef, useState, type ChangeEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  FileSpreadsheet,
  Loader2,
  Upload,
  X,
} from "lucide-react";
import { readSheet } from "read-excel-file/browser";
import { Button } from "@/components/ui/button";
import {
  applyCsvImportToSchedule,
  createFeeScheduleFromImport,
} from "@/app/admin/actions/school-actions";
import {
  parseFeeCsvText,
  parseFeeMatrixRows,
  type AmbiguousStreamChoice,
  type StandardMappingOverride,
  type YearGapStrategy,
} from "@/lib/fees/csv-parser";
import { MappingConfirmationTables } from "./mapping-confirmation-tables";
import { ReimportModePanel, type ReimportMode } from "./reimport-mode-panel";
import {
  buildMergedSchedule,
  computeMergePlan,
  computeReplaceImpact,
  type MergeConflictChoice,
} from "@/lib/fees/reimport";
import {
  FEE_BOARD_OPTIONS,
  FEE_MEDIUM_OPTIONS,
  formatScheduleLabel,
} from "@/lib/schemas/fee-schedule";
import type { FeeSchedule, School } from "@/types";

interface FeeCsvImporterProps {
  mode: "existing" | "create";
  school: School;
  schedule?: FeeSchedule;
  dbConfigured: boolean;
}

const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

const DELIMITER_LABELS: Record<string, string> = {
  ",": "Comma (,)",
  "\t": "Tab (TSV)",
  ";": "Semicolon (;)",
};

const formatInrCell = (value: number | null) =>
  value === null
    ? "—"
    : new Intl.NumberFormat("en-IN", {
        maximumFractionDigits: 2,
      }).format(value);

const SAMPLE_CSV = `Standard,AY 2020-21,2019/20,2018-2019,2017_18
Jr. KG,₹38,000,36000,34,500,32000
Sr. KG,39500,37500,35500,33500
1st,"45,000",43000,41000,39000
Class II,46500,44500,42500,NA
11 Science,68000,65000,not approved,-
Science - 12,72000,69000,66000,TBD`;

export function FeeCsvImporter({
  mode,
  school,
  schedule,
  dbConfigured,
}: FeeCsvImporterProps) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [rawText, setRawText] = useState("");
  const [xlsxRows, setXlsxRows] = useState<Array<{
    rowNumber: number;
    cells: string[];
  }> | null>(null);
  const [sourceFileName, setSourceFileName] = useState<string | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);

  const [standardColumnOverride, setStandardColumnOverride] = useState<
    number | null
  >(null);
  const [gapStrategy, setGapStrategy] = useState<YearGapStrategy>("ask");
  const [confirmIdentityOverride, setConfirmIdentityOverride] = useState(false);

  // S3.3 pre-import mapping confirmation override state
  const [yearOverrides, setYearOverrides] = useState<Record<number, string>>({});
  const [standardOverrides, setStandardOverrides] = useState<
    Record<number, StandardMappingOverride>
  >({});
  const [streamResolutions, setStreamResolutions] = useState<
    Record<number, AmbiguousStreamChoice>
  >({});
  const [mergedStandardIds, setMergedStandardIds] = useState<string[]>([]);

  // Re-import mode state (for existing schedules that already contain data)
  const [reimportMode, setReimportMode] = useState<ReimportMode>("merge");
  const [confirmScheduleName, setConfirmScheduleName] = useState("");
  const [conflictChoices, setConflictChoices] = useState<
    Record<string, MergeConflictChoice>
  >({});

  // For mode="create" (/admin/schools/[id]/fees/new/import)
  const [createBoard, setCreateBoard] = useState<FeeSchedule["board"]>(
    FEE_BOARD_OPTIONS.includes(school.board) ? school.board : "CBSE"
  );
  const [createMedium, setCreateMedium] = useState<FeeSchedule["medium"]>(
    FEE_MEDIUM_OPTIONS.includes(school.medium) ? school.medium : "English"
  );
  const [createStream, setCreateStream] = useState<string>("");

  const [importing, setImporting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverDuplicateId, setServerDuplicateId] = useState<string | null>(
    null
  );

  const hasInput = Boolean(xlsxRows) || rawText.trim().length > 0;

  const parseOptions = useMemo(
    () => ({
      standardColumnIndex: standardColumnOverride,
      gapStrategy,
      yearOverrides,
      standardOverrides,
      streamResolutions,
      mergedStandardIds,
    }),
    [
      standardColumnOverride,
      gapStrategy,
      yearOverrides,
      standardOverrides,
      streamResolutions,
      mergedStandardIds,
    ]
  );

  const parseResult = useMemo(() => {
    if (!hasInput) return null;
    if (xlsxRows) {
      return parseFeeMatrixRows(xlsxRows, null, parseOptions);
    }
    return parseFeeCsvText(rawText, parseOptions);
  }, [hasInput, xlsxRows, rawText, parseOptions]);

  function resetMappingState() {
    setStandardColumnOverride(null);
    setGapStrategy("ask");
    setConfirmIdentityOverride(false);
    setYearOverrides({});
    setStandardOverrides({});
    setStreamResolutions({});
    setMergedStandardIds([]);
    setConfirmScheduleName("");
    setConflictChoices({});
  }

  // Detect Board / Medium override columns
  const detectedBoardOverride =
    parseResult && parseResult.detectedBoards.length === 1
      ? parseResult.detectedBoards[0]!
      : null;
  const detectedMediumOverride =
    parseResult && parseResult.detectedMediums.length === 1
      ? parseResult.detectedMediums[0]!
      : null;

  const hasExistingOverrideDifference =
    mode === "existing" &&
    schedule &&
    ((detectedBoardOverride && detectedBoardOverride !== schedule.board) ||
      (detectedMediumOverride && detectedMediumOverride !== schedule.medium));

  const effectiveBoard =
    mode === "existing" && schedule
      ? hasExistingOverrideDifference && confirmIdentityOverride && detectedBoardOverride
        ? detectedBoardOverride
        : schedule.board
      : detectedBoardOverride ?? createBoard;

  const effectiveMedium =
    mode === "existing" && schedule
      ? hasExistingOverrideDifference && confirmIdentityOverride && detectedMediumOverride
        ? detectedMediumOverride
        : schedule.medium
      : detectedMediumOverride ?? createMedium;

  const effectiveStream =
    mode === "existing" && schedule
      ? schedule.stream
      : createStream.trim() || null;

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setFileError(null);
    setServerError(null);
    setServerDuplicateId(null);
    resetMappingState();

    if (file.size > MAX_UPLOAD_BYTES) {
      setFileError("File is larger than 5 MB. Trim extra sheets or export as CSV.");
      return;
    }

    const lowerName = file.name.toLowerCase();

    try {
      if (lowerName.endsWith(".xlsx")) {
        const sheetData: Array<Array<string | number | boolean | Date | null | undefined>> =
          await readSheet(file);
        const mapped = sheetData.map((row, index: number) => ({
          rowNumber: index + 1,
          cells: row.map((cell) => {
            if (cell === null || cell === undefined) return "";
            if (cell instanceof Date) return cell.toISOString();
            return String(cell);
          }),
        }));
        setXlsxRows(mapped);
        setRawText("");
        setSourceFileName(file.name);
      } else if (
        lowerName.endsWith(".csv") ||
        lowerName.endsWith(".tsv") ||
        lowerName.endsWith(".txt")
      ) {
        const content = await file.text();
        setXlsxRows(null);
        setRawText(content);
        setSourceFileName(file.name);
      } else {
        setFileError("Upload a .csv, .tsv, or .xlsx file.");
      }
    } catch (err) {
      console.error("[ShalaCheck] Failed to read uploaded file:", err);
      setFileError("Could not read that file. Verify it is a valid .csv, .tsv, or .xlsx spreadsheet.");
    }
  }

  function clearInput() {
    setRawText("");
    setXlsxRows(null);
    setSourceFileName(null);
    setFileError(null);
    setServerError(null);
    setServerDuplicateId(null);
    resetMappingState();
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }

  const hasExistingScheduleData =
    mode === "existing" &&
    Boolean(schedule) &&
    ((schedule?.years.length ?? 0) > 0 || (schedule?.standards.length ?? 0) > 0);

  const scheduleDisplayName =
    mode === "existing" && schedule
      ? formatScheduleLabel(schedule.board, schedule.medium, schedule.stream)
      : "";

  const replaceImpact = useMemo(() => {
    if (!hasExistingScheduleData || !schedule || !parseResult) return null;
    return computeReplaceImpact(
      schedule,
      parseResult.outputYears,
      parseResult.standards
    );
  }, [hasExistingScheduleData, schedule, parseResult]);

  const mergePlan = useMemo(() => {
    if (!hasExistingScheduleData || !schedule || !parseResult) return null;
    return computeMergePlan(
      schedule,
      parseResult.outputYears,
      parseResult.standards
    );
  }, [hasExistingScheduleData, schedule, parseResult]);

  const replaceConfirmed =
    !hasExistingScheduleData ||
    reimportMode !== "replace" ||
    confirmScheduleName.trim().toLowerCase() ===
      scheduleDisplayName.trim().toLowerCase();

  const mergeValid =
    !hasExistingScheduleData ||
    reimportMode !== "merge" ||
    Boolean(mergePlan && !mergePlan.boundsError);

  const canImport =
    dbConfigured &&
    parseResult !== null &&
    parseResult.status === "ready" &&
    (!hasExistingOverrideDifference || confirmIdentityOverride) &&
    replaceConfirmed &&
    mergeValid &&
    !importing;

  async function handleImport() {
    if (!parseResult || parseResult.status !== "ready") return;
    setServerError(null);
    setServerDuplicateId(null);

    if (hasExistingOverrideDifference && !confirmIdentityOverride) {
      setServerError(
        "Confirm the Board/Medium override detected in the CSV before importing."
      );
      return;
    }

    setImporting(true);
    try {
      if (mode === "existing" && schedule) {
        let finalYears = parseResult.outputYears;
        let finalStandards = parseResult.standards;
        const activeMode: ReimportMode = hasExistingScheduleData
          ? reimportMode
          : "replace";

        if (hasExistingScheduleData && activeMode === "merge" && mergePlan) {
          if (mergePlan.boundsError) {
            setServerError(mergePlan.boundsError);
            return;
          }
          const merged = buildMergedSchedule(mergePlan, conflictChoices);
          finalYears = merged.years;
          finalStandards = merged.standards;
        }

        if (hasExistingScheduleData && activeMode === "replace" && !replaceConfirmed) {
          setServerError(
            `Type "${scheduleDisplayName}" to confirm replacing all existing data.`
          );
          return;
        }

        const res = await applyCsvImportToSchedule(school.id, schedule.id, {
          years: finalYears,
          standards: finalStandards,
          importMode: activeMode,
          confirmScheduleName:
            hasExistingScheduleData && activeMode === "replace"
              ? confirmScheduleName
              : undefined,
          boardOverride:
            hasExistingOverrideDifference && confirmIdentityOverride && detectedBoardOverride
              ? detectedBoardOverride
              : undefined,
          mediumOverride:
            hasExistingOverrideDifference && confirmIdentityOverride && detectedMediumOverride
              ? detectedMediumOverride
              : undefined,
        });

        if (!res.ok) {
          setServerError(res.error ?? "Could not import fee schedule.");
          return;
        }

        const unlinkedCount = res.data?.unlinkedReportCount ?? 0;
        const params = new URLSearchParams({
          imported: "1",
          mode: activeMode,
        });
        if (unlinkedCount > 0) {
          params.set("unlinked", String(unlinkedCount));
        }

        router.replace(
          `/admin/schools/${school.id}/fees/${schedule.id}?${params.toString()}`
        );
        router.refresh();
        return;
      }

      const res = await createFeeScheduleFromImport(school.id, {
        board: effectiveBoard,
        medium: effectiveMedium,
        stream: effectiveStream,
        sourceType: "FRC",
        years: parseResult.outputYears,
        standards: parseResult.standards,
      });

      if (!res.ok || !res.data) {
        setServerError(res.error ?? "Could not create fee schedule from import.");
        if (res.code === "DUPLICATE_IDENTITY" && res.data?.existingScheduleId) {
          setServerDuplicateId(res.data.existingScheduleId);
        }
        return;
      }

      router.replace(`/admin/schools/${school.id}/fees/${res.data.id}?imported=1`);
      router.refresh();
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      {!dbConfigured && (
        <div
          role="status"
          className="rounded-lg border border-border bg-muted/60 px-4 py-3 text-sm text-foreground"
        >
          <p className="font-medium">Firestore not connected</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            You can preview and test CSV detection here. Add Firebase Admin
            credentials from <code className="font-mono">.env.example</code> to
            save imported schedules.
          </p>
        </div>
      )}

      {/* Input Section: File Upload + Paste Textarea */}
      <section className="rounded-lg border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
          <div>
            <h2 className="text-sm font-semibold text-foreground">
              1. Paste or Upload Fee Data
            </h2>
            <p className="text-xs text-muted-foreground">
              Accepts <code className="font-mono">.csv</code>,{" "}
              <code className="font-mono">.tsv</code>, semicolon CSV, or{" "}
              <code className="font-mono">.xlsx</code> exports. Blank rows and
              trailing empty columns are ignored automatically.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setXlsxRows(null);
                setSourceFileName(null);
                setFileError(null);
                setServerError(null);
                resetMappingState();
                setRawText(SAMPLE_CSV);
              }}
              className="cursor-pointer whitespace-nowrap shrink-0"
            >
              Load sample CSV
            </Button>
            {hasInput && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={clearInput}
                className="cursor-pointer whitespace-nowrap shrink-0"
              >
                <X className="size-3.5" aria-hidden="true" />
                <span>Clear</span>
              </Button>
            )}
          </div>
        </div>

        <div className="space-y-4 p-5">
          {/* File upload row */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-dashed border-border bg-muted/20 px-4 py-3.5">
            <div className="flex items-center gap-3 min-w-0">
              <FileSpreadsheet
                className="size-5 shrink-0 text-muted-foreground"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground truncate">
                  {sourceFileName ?? "Upload a spreadsheet file"}
                </p>
                <p className="text-xs text-muted-foreground">
                  Supports .csv, .tsv, or .xlsx (max 5 MB)
                </p>
              </div>
            </div>

            <label className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0">
              <Upload className="size-3.5" aria-hidden="true" />
              <span>Choose file</span>
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,.xlsx,text/csv,text/tab-separated-values,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => void handleFileChange(e)}
                className="sr-only"
              />
            </label>
          </div>

          {fileError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3.5 py-2.5 text-xs text-destructive"
            >
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{fileError}</span>
            </div>
          )}

          {/* Direct paste textarea */}
          <div className="space-y-1.5">
            <label
              htmlFor="csv-paste-input"
              className="text-xs font-medium text-foreground"
            >
              Or paste CSV / TSV rows directly
            </label>
            <textarea
              id="csv-paste-input"
              rows={8}
              value={rawText}
              onChange={(e) => {
                setXlsxRows(null);
                setSourceFileName(null);
                setServerError(null);
                setServerDuplicateId(null);
                resetMappingState();
                setRawText(e.target.value);
              }}
              placeholder={`Standard,2017-18,2018-19,2019-20\nJr. KG,32000,34500,36000\nClass 1,"45,000",47000,49000`}
              className="w-full rounded-lg border border-input bg-background px-3 py-2.5 font-mono text-xs leading-relaxed text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
            />
          </div>

          {/* Identity selector when importing directly via /fees/new/import */}
          {mode === "create" && (
            <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-3">
              <div className="space-y-1">
                <label
                  htmlFor="import-board"
                  className="text-xs font-medium text-foreground"
                >
                  Board
                </label>
                <select
                  id="import-board"
                  value={effectiveBoard}
                  onChange={(e) =>
                    setCreateBoard(e.target.value as FeeSchedule["board"])
                  }
                  disabled={Boolean(detectedBoardOverride)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:bg-muted/50"
                >
                  {FEE_BOARD_OPTIONS.map((b) => (
                    <option key={b} value={b}>
                      {b}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="import-medium"
                  className="text-xs font-medium text-foreground"
                >
                  Medium
                </label>
                <select
                  id="import-medium"
                  value={effectiveMedium}
                  onChange={(e) =>
                    setCreateMedium(e.target.value as FeeSchedule["medium"])
                  }
                  disabled={Boolean(detectedMediumOverride)}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:bg-muted/50"
                >
                  {FEE_MEDIUM_OPTIONS.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="import-stream"
                  className="text-xs font-medium text-foreground"
                >
                  Schedule stream (optional)
                </label>
                <input
                  id="import-stream"
                  type="text"
                  value={createStream}
                  onChange={(e) => setCreateStream(e.target.value)}
                  placeholder="Leave blank for None"
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              </div>
            </div>
          )}
        </div>
      </section>

      {/* Preview & Schema Detection Pane */}
      {parseResult && (
        <section className="rounded-lg border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                2. Detected Schema Preview
              </h2>
              <p className="text-xs text-muted-foreground">
                {xlsxRows
                  ? "Source: Excel (.xlsx)"
                  : `Detected delimiter: ${
                      parseResult.delimiter
                        ? DELIMITER_LABELS[parseResult.delimiter]
                        : "Auto"
                    }`}{" "}
                · {parseResult.totalRows} data row
                {parseResult.totalRows === 1 ? "" : "s"}
              </p>
            </div>

            <span
              className={`rounded-md border px-2 py-0.5 text-xs font-medium ${
                parseResult.status === "ready"
                  ? "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                  : parseResult.status === "needs_input"
                    ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300"
                    : "border-destructive/30 bg-destructive/5 text-destructive"
              }`}
            >
              {parseResult.status === "ready"
                ? "Ready to import"
                : parseResult.status === "needs_input"
                  ? "Needs your choice"
                  : "Issues detected"}
            </span>
          </div>

          <div className="space-y-4 p-5">
            {/* Blocking Errors (duplicate-standard conflicts are rendered with Merge controls in Table 2) */}
            {parseResult.blockingErrors
              .filter(
                (err) =>
                  parseResult.yearMappings.length === 0 ||
                  !parseResult.duplicateStandardConflicts.some(
                    (c) => c.message === err.message
                  )
              )
              .map((err, idx) => (
                <div
                  key={`block-${idx}`}
                  role="alert"
                  className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
                >
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{err.message}</span>
                </div>
              ))}

            {/* Row-level Errors */}
            {parseResult.rowErrors.length > 0 && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/30 bg-destructive/5 p-4 text-xs text-destructive space-y-1.5"
              >
                <p className="font-semibold">
                  {parseResult.rowErrors.length} row error
                  {parseResult.rowErrors.length === 1 ? "" : "s"} must be fixed
                  in the source:
                </p>
                <ul className="list-disc pl-4 space-y-1">
                  {parseResult.rowErrors.map((err, idx) => (
                    <li key={`row-err-${idx}`}>{err.message}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Server Error */}
            {serverError && (
              <div
                role="alert"
                className="flex flex-col gap-1.5 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <span>{serverError}</span>
                </div>
                {serverDuplicateId && (
                  <Link
                    href={`/admin/schools/${school.id}/fees/${serverDuplicateId}`}
                    className="pl-6 inline-flex items-center gap-1 text-xs font-semibold underline underline-offset-4"
                  >
                    <span>Open existing schedule</span>
                    <ArrowRight className="size-3.5" aria-hidden="true" />
                  </Link>
                )}
              </div>
            )}

            {/* Missing standard column selector (never guess!) */}
            {parseResult.needsStandardColumnSelection && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800/60 dark:bg-amber-950/30 space-y-3">
                <p className="text-sm font-medium text-amber-950 dark:text-amber-200">
                  Which column contains the standard name?
                </p>
                <p className="text-xs text-amber-900/80 dark:text-amber-200/80">
                  We could not automatically detect a header like{" "}
                  <code className="font-mono">Standard</code>,{" "}
                  <code className="font-mono">Class</code>,{" "}
                  <code className="font-mono">Grade</code>,{" "}
                  <code className="font-mono">Level</code>, or{" "}
                  <code className="font-mono">Std</code>.
                </p>
                <select
                  aria-label="Which column contains the standard name?"
                  value={standardColumnOverride ?? ""}
                  onChange={(e) => {
                    const val = e.target.value;
                    setStandardColumnOverride(val === "" ? null : Number(val));
                  }}
                  className="h-9 max-w-xs w-full rounded-lg border border-amber-300 bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  <option value="">Select standard column...</option>
                  {parseResult.headers.map((header, idx) => (
                    <option key={`${header}-${idx}`} value={idx}>
                      Column {idx + 1}: {header || "(blank)"}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {/* Duplicate year warnings */}
            {parseResult.duplicateYearWarnings.map((warn) => (
              <div
                key={warn.canonicalYear}
                className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200"
              >
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <div>
                  <p className="font-medium">{warn.message}</p>
                  <p className="mt-0.5 text-amber-900/80 dark:text-amber-200/80">
                    Matched headers: {warn.headers.join(", ")}
                  </p>
                </div>
              </div>
            ))}

            {/* Conflicting values inside duplicate year columns */}
            {parseResult.yearConflicts.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200 space-y-1">
                <p className="font-semibold">
                  Flagged conflicts from merged year columns (first value kept):
                </p>
                <ul className="list-disc pl-4 space-y-0.5 tabular-nums">
                  {parseResult.yearConflicts.map((conflict, idx) => (
                    <li key={`conflict-${idx}`}>
                      Row {conflict.rowNumber} ({conflict.standardName},{" "}
                      {conflict.canonicalYear}): {conflict.values.map((v) => formatInrCell(v)).join(" vs ")}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Missing year gap prompt */}
            {parseResult.missingYears.length > 0 && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200 space-y-3">
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                  <p className="text-sm font-medium">
                    Year{" "}
                    {parseResult.missingYears.length === 1
                      ? parseResult.missingYears[0]
                      : parseResult.missingYears.join(", ")}{" "}
                    {parseResult.missingYears.length === 1 ? "is" : "are"}{" "}
                    missing. Insert a blank column, or leave the gap?
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2 pl-6">
                  <Button
                    type="button"
                    size="sm"
                    variant={gapStrategy === "insert" ? "default" : "outline"}
                    onClick={() => setGapStrategy("insert")}
                    className="cursor-pointer"
                  >
                    Insert blank column{parseResult.missingYears.length > 1 ? "s" : ""}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant={gapStrategy === "leave" ? "default" : "outline"}
                    onClick={() => setGapStrategy("leave")}
                    className="cursor-pointer"
                  >
                    Leave the gap
                  </Button>
                </div>
              </div>
            )}

            {/* General warnings (e.g. reordered newest-first -> oldest-first) */}
            {parseResult.warnings.map((warning, idx) => (
              <div
                key={`warn-${idx}`}
                className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-xs text-foreground"
              >
                <CheckCircle2 className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                <span>{warning}</span>
              </div>
            ))}

            {/* Board / Medium override confirmation when editing an existing schedule */}
            {hasExistingOverrideDifference && schedule && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200 space-y-2">
                <p className="font-semibold">
                  CSV includes Board/Medium columns that differ from this
                  schedule
                </p>
                <p>
                  Current: {schedule.board} {schedule.medium}. Detected in CSV:{" "}
                  {detectedBoardOverride ?? schedule.board}{" "}
                  {detectedMediumOverride ?? schedule.medium}.
                </p>
                <label className="inline-flex items-center gap-2 font-medium cursor-pointer">
                  <input
                    type="checkbox"
                    checked={confirmIdentityOverride}
                    onChange={(e) =>
                      setConfirmIdentityOverride(e.target.checked)
                    }
                    className="size-4 accent-primary"
                  />
                  <span>
                    Confirm overriding schedule identity to{" "}
                    {detectedBoardOverride ?? schedule.board}{" "}
                    {detectedMediumOverride ?? schedule.medium}
                  </span>
                </label>
              </div>
            )}

            {/* Ambiguous Class 11/12 stream notice */}
            {parseResult.ambiguousStreamRows.length > 0 && (
              <div className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/30 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>
                  {parseResult.ambiguousStreamRows.length} row
                  {parseResult.ambiguousStreamRows.length === 1 ? "" : "s"}{" "}
                  need a stream selection below (
                  {parseResult.ambiguousStreamRows
                    .map((r) => `${r.baseStandard} · Row ${r.rowNumber}`)
                    .join(", ")}
                  ) before you can confirm and import.
                </span>
              </div>
            )}

            {/* Pre-import Mapping Confirmation Tables (S3.3) */}
            {parseResult.yearMappings.length > 0 && (
              <div className="border-t border-border pt-4">
                <MappingConfirmationTables
                  yearMappings={parseResult.yearMappings}
                  mappingRows={parseResult.mappingRows}
                  duplicateConflicts={parseResult.duplicateStandardConflicts}
                  mergedStandardIds={mergedStandardIds}
                  yearOverrides={yearOverrides}
                  standardOverrides={standardOverrides}
                  streamResolutions={streamResolutions}
                  onYearOverrideChange={(sourceIndex, value) => {
                    setYearOverrides((prev) => {
                      const next = { ...prev };
                      if (value === null) delete next[sourceIndex];
                      else next[sourceIndex] = value;
                      return next;
                    });
                    setGapStrategy("ask");
                  }}
                  onStandardOverrideChange={(rowNumber, override) => {
                    setStandardOverrides((prev) => {
                      const next = { ...prev };
                      if (override === null) delete next[rowNumber];
                      else next[rowNumber] = override;
                      return next;
                    });
                    setStreamResolutions((prev) => {
                      if (!(rowNumber in prev)) return prev;
                      const next = { ...prev };
                      delete next[rowNumber];
                      return next;
                    });
                  }}
                  onStreamResolutionChange={(rowNumber, choice) => {
                    setStreamResolutions((prev) => ({
                      ...prev,
                      [rowNumber]: choice,
                    }));
                  }}
                  onMergeDuplicate={(canonicalId) => {
                    setMergedStandardIds((prev) =>
                      prev.includes(canonicalId) ? prev : [...prev, canonicalId]
                    );
                  }}
                  onUnmergeDuplicate={(canonicalId) => {
                    setMergedStandardIds((prev) =>
                      prev.filter((id) => id !== canonicalId)
                    );
                  }}
                  onResetAllOverrides={() => {
                    setYearOverrides({});
                    setStandardOverrides({});
                    setStreamResolutions({});
                    setMergedStandardIds([]);
                  }}
                />
              </div>
            )}

            {/* Summary badges */}
            {parseResult.outputYears.length > 0 && (
              <div className="grid grid-cols-1 gap-3 border-t border-border pt-4 sm:grid-cols-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Canonical years (oldest-first)</p>
                  <p className="mt-1 font-mono font-medium text-foreground tabular-nums">
                    {parseResult.outputYears[0]} →{" "}
                    {parseResult.outputYears[parseResult.outputYears.length - 1]}{" "}
                    ({parseResult.outputYears.length})
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Normalized standards</p>
                  <p className="mt-1 font-medium text-foreground tabular-nums">
                    {parseResult.standards.length} row
                    {parseResult.standards.length === 1 ? "" : "s"}
                    {parseResult.detectedStreams.length > 0
                      ? ` · Streams: ${parseResult.detectedStreams.join(", ")}`
                      : ""}
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Target schedule</p>
                  <p className="mt-1 font-medium text-foreground">
                    {formatScheduleLabel(
                      effectiveBoard,
                      effectiveMedium,
                      effectiveStream
                    )}
                  </p>
                </div>
              </div>
            )}

            {/* Normalized Matrix Preview Table */}
            {parseResult.standards.length > 0 &&
              parseResult.outputYears.length > 0 && (
                <div className="overflow-x-auto rounded-lg border border-border">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 font-medium text-muted-foreground">
                      <tr>
                        <th className="sticky left-0 bg-muted/40 px-4 py-2.5 whitespace-nowrap">
                          Standard
                        </th>
                        <th className="px-3 py-2.5 whitespace-nowrap">
                          Stream
                        </th>
                        {parseResult.outputYears.map((year) => (
                          <th
                            key={year}
                            className="px-3 py-2.5 text-right font-mono whitespace-nowrap tabular-nums"
                          >
                            {year}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {parseResult.standards.map((std) => (
                        <tr key={std.id} className="hover:bg-muted/20">
                          <td className="sticky left-0 bg-card px-4 py-2.5 font-medium text-foreground whitespace-nowrap">
                            {std.baseStandard}
                          </td>
                          <td className="px-3 py-2.5 text-muted-foreground whitespace-nowrap">
                            {std.stream ?? "—"}
                          </td>
                          {std.fees.map((fee, idx) => (
                            <td
                              key={`${std.id}-${parseResult.outputYears[idx]}`}
                              className="px-3 py-2.5 text-right font-mono text-foreground whitespace-nowrap tabular-nums"
                            >
                              {formatInrCell(fee)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

            {/* Re-import Replace vs Merge panel (only for existing schedules with data) */}
            {hasExistingScheduleData &&
              parseResult.status === "ready" &&
              replaceImpact &&
              mergePlan && (
                <ReimportModePanel
                  scheduleName={scheduleDisplayName}
                  mode={reimportMode}
                  onModeChange={(nextMode) => {
                    setReimportMode(nextMode);
                    setServerError(null);
                  }}
                  replaceImpact={replaceImpact}
                  confirmScheduleName={confirmScheduleName}
                  onConfirmScheduleNameChange={setConfirmScheduleName}
                  mergePlan={mergePlan}
                  conflictChoices={conflictChoices}
                  onConflictChoiceChange={(key, choice) =>
                    setConflictChoices((prev) => ({ ...prev, [key]: choice }))
                  }
                  onUseCsvForAllConflicts={() => {
                    const next: Record<string, MergeConflictChoice> = {};
                    for (const c of mergePlan.conflicts) {
                      next[c.key] = "csv";
                    }
                    setConflictChoices(next);
                  }}
                  onKeepExistingForAllConflicts={() => {
                    const next: Record<string, MergeConflictChoice> = {};
                    for (const c of mergePlan.conflicts) {
                      next[c.key] = "existing";
                    }
                    setConflictChoices(next);
                  }}
                />
              )}

            {/* Import Action Bar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <p className="text-xs text-muted-foreground">
                Null markers (<code>-</code>, <code>NA</code>,{" "}
                <code>not approved</code>, <code>TBD</code>) are stored as{" "}
                <code>null</code>.
              </p>

              <Button
                type="button"
                variant={
                  hasExistingScheduleData && reimportMode === "replace"
                    ? "destructive"
                    : "default"
                }
                disabled={!canImport}
                onClick={() => void handleImport()}
                className="cursor-pointer whitespace-nowrap shrink-0"
              >
                {importing && (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                )}
                <span>
                  {importing
                    ? "Importing schedule..."
                    : hasExistingScheduleData
                      ? reimportMode === "merge"
                        ? "Confirm and merge"
                        : "Confirm and replace"
                      : "Confirm and import"}
                </span>
              </Button>
            </div>
          </div>
        </section>
      )}
    </div>
  );
}
