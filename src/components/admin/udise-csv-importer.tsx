"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Loader2,
  RotateCcw,
  Upload,
  XCircle,
} from "lucide-react";
import {
  IMPORTABLE_FACT_CONFIGS,
  MAX_UDISE_CSV_BYTES,
  UDISE_PREVIEW_ROW_LIMIT,
  UDISE_SAMPLE_CSV,
  UDISE_SPECIAL_TARGETS,
  analyzeUdiseImport,
  matchPreparedRowsToSchools,
  normalizeUdiseCode,
  parseUdiseCsvText,
  type UdiseColumnTarget,
  type UdiseParsedCsv,
  type UdiseSchoolDirectoryEntry,
} from "@/lib/facts/udise-csv-import";
import {
  FACT_FIELD_META_MAP,
  formatFactValue,
} from "@/lib/schemas/school-facts-editor";
import {
  importUdiseFactsAction,
  type UdiseBulkImportResult,
} from "@/app/admin/actions/udise-import-actions";
import type { SchoolFactFieldKey } from "@/types";

interface UdiseCsvImporterProps {
  schools: UdiseSchoolDirectoryEntry[];
  dbConfigured: boolean;
}

export function UdiseCsvImporter({
  schools,
  dbConfigured,
}: UdiseCsvImporterProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [csvText, setCsvText] = useState("");
  const [fileName, setFileName] = useState("udise-import.csv");
  const [pasteDraft, setPasteDraft] = useState("");
  const [showPaste, setShowPaste] = useState(false);

  const [parseError, setParseError] = useState<string | null>(null);
  const [parsed, setParsed] = useState<UdiseParsedCsv | null>(null);
  const [columnMappings, setColumnMappings] = useState<UdiseColumnTarget[]>([]);
  const [fallbackAcademicYear, setFallbackAcademicYear] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");

  const [isImporting, setIsImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] =
    useState<UdiseBulkImportResult | null>(null);

  const schoolByUdise = useMemo(() => {
    const map = new Map<string, UdiseSchoolDirectoryEntry>();
    let withoutCode = 0;
    for (const s of schools) {
      const code = normalizeUdiseCode(s.udiseCode);
      if (!code) {
        withoutCode++;
        continue;
      }
      if (!map.has(code)) map.set(code, s);
    }
    return { map, withoutCode };
  }, [schools]);

  const analysis = useMemo(() => {
    if (!parsed) return null;
    return analyzeUdiseImport({
      parsed,
      columnMappings,
      fallbackAcademicYear:
        fallbackAcademicYear.trim() || parsed.filenameAcademicYear || null,
    });
  }, [parsed, columnMappings, fallbackAcademicYear]);

  const matchPreview = useMemo(() => {
    if (!analysis) return null;
    return matchPreparedRowsToSchools(analysis.readyRows, schools);
  }, [analysis, schools]);

  const duplicateTargets = useMemo(() => {
    const counts = new Map<string, number>();
    for (const target of columnMappings) {
      if (target === UDISE_SPECIAL_TARGETS.IGNORE) continue;
      counts.set(target, (counts.get(target) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .filter(([, count]) => count > 1)
      .map(([target]) => target);
  }, [columnMappings]);

  function loadCsvContent(raw: string, nextFileName: string) {
    setParseError(null);
    setImportError(null);
    setImportResult(null);

    const res = parseUdiseCsvText(raw, nextFileName);
    if (!res.ok) {
      setParsed(null);
      setColumnMappings([]);
      setParseError(res.error);
      return;
    }

    setCsvText(raw);
    setFileName(res.fileName);
    setParsed(res);
    setColumnMappings(res.initialMappings);
    setFallbackAcademicYear(res.filenameAcademicYear ?? "");
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    if (file.size > MAX_UDISE_CSV_BYTES) {
      setParseError(
        "CSV file exceeds the 5 MB limit. Split it into smaller batches."
      );
      return;
    }

    try {
      const text = await file.text();
      loadCsvContent(text, file.name);
    } catch {
      setParseError("Could not read the selected file. Upload a UTF-8 CSV.");
    } finally {
      event.target.value = "";
    }
  }

  function handleApplyPaste() {
    if (!pasteDraft.trim()) {
      setParseError("Paste CSV rows before continuing.");
      return;
    }
    loadCsvContent(pasteDraft, fileName || "pasted-udise.csv");
  }

  function handleDownloadSample() {
    const blob = new Blob([UDISE_SAMPLE_CSV], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "udise_sample_2025-26.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }

  function handleReset() {
    setCsvText("");
    setFileName("udise-import.csv");
    setPasteDraft("");
    setParseError(null);
    setParsed(null);
    setColumnMappings([]);
    setFallbackAcademicYear("");
    setSourceUrl("");
    setImportError(null);
    setImportResult(null);
  }

  function handleMappingChange(index: number, nextTarget: UdiseColumnTarget) {
    setColumnMappings((prev) => {
      const copy = [...prev];
      copy[index] = nextTarget;
      return copy;
    });
    setImportError(null);
  }

  async function handleRunImport() {
    if (!parsed || !analysis || !matchPreview) return;
    if (matchPreview.matched.length === 0) return;

    setIsImporting(true);
    setImportError(null);

    try {
      const result = await importUdiseFactsAction({
        csvText,
        fileName: parsed.fileName,
        columnMappings,
        fallbackAcademicYear:
          fallbackAcademicYear.trim() || parsed.filenameAcademicYear || null,
        sourceUrl: sourceUrl.trim() || undefined,
      });

      if (!result.ok || !result.data) {
        setImportError(result.error ?? "Import failed. Please review your CSV and try again.");
        return;
      }

      setImportResult(result.data);
    } catch {
      setImportError("Import failed unexpectedly. Please try again.");
    } finally {
      setIsImporting(false);
    }
  }

  const hasYearColumn = columnMappings.includes(
    UDISE_SPECIAL_TARGETS.ACADEMIC_YEAR
  );
  const canImport =
    dbConfigured &&
    Boolean(parsed) &&
    Boolean(analysis) &&
    Boolean(matchPreview) &&
    !analysis!.missingUdiseColumn &&
    !analysis!.missingAcademicYearSource &&
    analysis!.mappedFactFields.length > 0 &&
    duplicateTargets.length === 0 &&
    matchPreview!.matched.length > 0 &&
    !isImporting;

  const previewFactCols = analysis?.mappedFactFields.slice(0, 6) ?? [];

  return (
    <div className="space-y-6">
      {!dbConfigured && (
        <div className="rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
          Firestore is not connected on this server yet. You can upload, map,
          and preview CSV files here, and run the live import once Firebase
          Admin credentials are configured.
        </div>
      )}

      {/* Upload / Paste Card */}
      {!importResult && (
        <section className="rounded-lg border border-border bg-card p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-foreground">
                1. Upload UDISE+ CSV
              </h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Include a UDISE code column and any official fact columns. Extra
                columns are ignored automatically.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDownloadSample}
              className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
            >
              <Download className="size-3.5" aria-hidden="true" />
              <span>Sample CSV</span>
            </button>
          </div>

          <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-border bg-muted/20 px-6 py-8 text-center">
            <FileSpreadsheet
              className="size-7 text-muted-foreground"
              aria-hidden="true"
            />
            <p className="mt-2.5 text-sm font-medium text-foreground">
              {parsed
                ? `Loaded ${parsed.fileName} (${parsed.rows.length} rows, ${parsed.headers.length} columns)`
                : "Select a UDISE+ CSV or TSV file"}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Max 5 MB / 5,000 rows · Source will be recorded as{" "}
              <span className="font-medium text-foreground">UDISE+</span>
            </p>

            <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,.tsv,text/csv,text/tab-separated-values"
                onChange={handleFileChange}
                className="sr-only"
                aria-label="Upload UDISE+ CSV file"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
              >
                <Upload className="size-4" aria-hidden="true" />
                <span>{parsed ? "Replace CSV" : "Choose CSV file"}</span>
              </button>
              <button
                type="button"
                onClick={() => setShowPaste((v) => !v)}
                className="inline-flex h-9 items-center rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted"
              >
                {showPaste ? "Hide paste box" : "Paste CSV text"}
              </button>
              {parsed && (
                <button
                  type="button"
                  onClick={handleReset}
                  className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                >
                  <RotateCcw className="size-3.5" aria-hidden="true" />
                  <span>Clear</span>
                </button>
              )}
            </div>
          </div>

          {showPaste && (
            <div className="space-y-2.5">
              <label
                htmlFor="udise-paste-csv"
                className="block text-xs font-medium text-foreground"
              >
                Paste CSV rows (header row first)
              </label>
              <textarea
                id="udise-paste-csv"
                rows={6}
                value={pasteDraft}
                onChange={(e) => setPasteDraft(e.target.value)}
                placeholder={UDISE_SAMPLE_CSV}
                className="w-full rounded-lg border border-border bg-background p-3 font-mono text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
              />
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  type="text"
                  value={fileName}
                  onChange={(e) => setFileName(e.target.value)}
                  placeholder="Optional filename (e.g. udise_2025-26.csv)"
                  className="h-8 w-64 rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <button
                  type="button"
                  onClick={handleApplyPaste}
                  className="inline-flex h-8 items-center rounded-md bg-foreground px-3 text-xs font-medium text-background transition-colors hover:bg-foreground/90"
                >
                  Load pasted CSV
                </button>
              </div>
            </div>
          )}

          {parseError && (
            <div
              role="alert"
              className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
            >
              <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>{parseError}</span>
            </div>
          )}

          {schoolByUdise.withoutCode > 0 && (
            <p className="text-xs text-muted-foreground">
              Note: {schoolByUdise.withoutCode} of {schools.length} schools in
              the database do not have a UDISE code saved yet and cannot be
              matched during bulk import.
            </p>
          )}
        </section>
      )}

      {/* Mapping Screen */}
      {parsed && analysis && matchPreview && !importResult && (
        <>
          <section className="rounded-lg border border-border bg-card p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  2. Map columns &amp; confirm academic year
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Match CSV columns to ShalaCheck fact fields. Unmapped extra
                  columns are ignored safely.
                </p>
              </div>
              <div className="rounded-md border border-border bg-muted/40 px-3 py-1.5 text-xs font-medium text-foreground">
                Source: UDISE+
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="udise-default-year"
                  className="block text-xs font-medium text-foreground"
                >
                  Default academic year (used when year column is blank or unmapped)
                </label>
                <input
                  id="udise-default-year"
                  type="text"
                  value={fallbackAcademicYear}
                  onChange={(e) => setFallbackAcademicYear(e.target.value)}
                  placeholder="e.g. 2025-26"
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <p className="text-xs text-muted-foreground">
                  {hasYearColumn
                    ? "Using academic year column per row, with this value as fallback."
                    : parsed.filenameAcademicYear
                      ? `Auto-detected "${parsed.filenameAcademicYear}" from filename.`
                      : "No year column mapped and none found in filename — enter YYYY-YY."}
                </p>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="udise-source-url"
                  className="block text-xs font-medium text-foreground"
                >
                  Source URL (optional)
                </label>
                <input
                  id="udise-source-url"
                  type="url"
                  value={sourceUrl}
                  onChange={(e) => setSourceUrl(e.target.value)}
                  placeholder="https://udiseplus.gov.in/..."
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                />
                <p className="text-xs text-muted-foreground">
                  Stored on newly created or updated UDISE+ records as citation.
                </p>
              </div>
            </div>

            {duplicateTargets.length > 0 && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
              >
                <AlertTriangle
                  className="mt-0.5 size-4 shrink-0"
                  aria-hidden="true"
                />
                <span>
                  Multiple columns are mapped to the same field (
                  {duplicateTargets
                    .map((t) =>
                      t === UDISE_SPECIAL_TARGETS.UDISE_CODE
                        ? "UDISE code"
                        : t === UDISE_SPECIAL_TARGETS.ACADEMIC_YEAR
                          ? "Academic year"
                          : (FACT_FIELD_META_MAP[t as SchoolFactFieldKey]
                              ?.label ?? t)
                    )
                    .join(", ")}
                  ). Set extras to Ignore before importing.
                </span>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-border bg-muted/40 text-xs font-medium text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">CSV column</th>
                    <th className="px-4 py-2.5">Sample values</th>
                    <th className="px-4 py-2.5">Map to field</th>
                    <th className="px-4 py-2.5">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {parsed.headers.map((header, idx) => {
                    const target =
                      columnMappings[idx] ?? UDISE_SPECIAL_TARGETS.IGNORE;
                    const samples = parsed.rows
                      .slice(0, 2)
                      .map((r) => (r.cells[idx] ?? "").trim())
                      .filter(Boolean)
                      .join(" · ");
                    return (
                      <tr key={`${header}-${idx}`} className="bg-card">
                        <td className="px-4 py-2.5 font-mono text-xs text-foreground">
                          {header || `(Column ${idx + 1})`}
                        </td>
                        <td className="max-w-[220px] truncate px-4 py-2.5 text-xs text-muted-foreground">
                          {samples || "—"}
                        </td>
                        <td className="px-4 py-2.5">
                          <select
                            aria-label={`Map column ${header || idx + 1}`}
                            value={target}
                            onChange={(e) =>
                              handleMappingChange(
                                idx,
                                e.target.value as UdiseColumnTarget
                              )
                            }
                            className="h-8 w-full max-w-[240px] rounded-md border border-border bg-background px-2 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                          >
                            <option value={UDISE_SPECIAL_TARGETS.IGNORE}>
                              Ignore (extra column)
                            </option>
                            <option value={UDISE_SPECIAL_TARGETS.UDISE_CODE}>
                              UDISE code (match key)
                            </option>
                            <option value={UDISE_SPECIAL_TARGETS.ACADEMIC_YEAR}>
                              Academic year
                            </option>
                            <optgroup label="UDISE+ Fact Fields">
                              {IMPORTABLE_FACT_CONFIGS.map((cfg) => (
                                <option key={cfg.key} value={cfg.key}>
                                  {cfg.label}
                                </option>
                              ))}
                            </optgroup>
                          </select>
                        </td>
                        <td className="px-4 py-2.5 text-xs whitespace-nowrap">
                          {target === UDISE_SPECIAL_TARGETS.IGNORE ? (
                            <span className="text-muted-foreground">
                              Ignored (extra)
                            </span>
                          ) : target === UDISE_SPECIAL_TARGETS.UDISE_CODE ? (
                            <span className="font-medium text-foreground">
                              Match key
                            </span>
                          ) : target === UDISE_SPECIAL_TARGETS.ACADEMIC_YEAR ? (
                            <span className="font-medium text-foreground">
                              Academic year
                            </span>
                          ) : (
                            <span className="text-emerald-700 dark:text-emerald-400">
                              Mapped
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>

          {/* Preview + Summary */}
          <section className="rounded-lg border border-border bg-card p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">
                  3. Preview first {Math.min(UDISE_PREVIEW_ROW_LIMIT, parsed.rows.length)} rows &amp; verify matches
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  Valid matched rows will upsert into{" "}
                  <code className="font-mono text-xs">
                    schoolFacts/{"{schoolId}_{academicYear}_UDISE+"}
                  </code>
                  , archive prior versions, recompute Official Scores, and log
                  to <code className="font-mono text-xs">auditLog</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={handleRunImport}
                disabled={!canImport}
                className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50 whitespace-nowrap shrink-0"
              >
                {isImporting ? (
                  <>
                    <Loader2
                      className="size-4 animate-spin"
                      aria-hidden="true"
                    />
                    <span>Importing...</span>
                  </>
                ) : (
                  <span>
                    Import {matchPreview.matched.length} matched{" "}
                    {matchPreview.matched.length === 1 ? "row" : "rows"}
                  </span>
                )}
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-md border border-border bg-muted/25 p-3.5">
                <p className="text-xs text-muted-foreground">Ready &amp; matched</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {matchPreview.matched.length}
                </p>
              </div>
              <div className="rounded-md border border-border bg-muted/25 p-3.5">
                <p className="text-xs text-muted-foreground">Unmatched UDISE</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-amber-800 dark:text-amber-400">
                  {matchPreview.unmatched.length}
                </p>
              </div>
              <div className="rounded-md border border-border bg-muted/25 p-3.5">
                <p className="text-xs text-muted-foreground">Invalid skipped</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-destructive">
                  {analysis.skippedRows.length}
                </p>
              </div>
              <div className="rounded-md border border-border bg-muted/25 p-3.5">
                <p className="text-xs text-muted-foreground">Duplicates</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-amber-800 dark:text-amber-400">
                  {analysis.duplicateWarnings.length}
                </p>
              </div>
              <div className="rounded-md border border-border bg-muted/25 p-3.5">
                <p className="text-xs text-muted-foreground">Ignored columns</p>
                <p className="mt-1 text-xl font-semibold tabular-nums text-muted-foreground">
                  {analysis.ignoredColumns.length}
                </p>
              </div>
            </div>

            {importError && (
              <div
                role="alert"
                className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3.5 py-2.5 text-sm text-destructive"
              >
                <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                <span>{importError}</span>
              </div>
            )}

            {analysis.duplicateWarnings.length > 0 && (
              <div className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200 space-y-1.5">
                <p className="flex items-center gap-1.5 font-semibold">
                  <AlertTriangle className="size-3.5" aria-hidden="true" />
                  Duplicate UDISE codes detected (last row wins)
                </p>
                <ul className="list-disc space-y-0.5 pl-5">
                  {analysis.duplicateWarnings.map((w) => (
                    <li key={`${w.udiseCode}-${w.academicYear}`}>
                      {w.message}
                    </li>
                  ))}
                </ul>
              </div>
            )}

            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 font-medium text-muted-foreground">
                  <tr>
                    <th className="px-3 py-2.5 whitespace-nowrap">Row</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">UDISE code</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">School match</th>
                    <th className="px-3 py-2.5 whitespace-nowrap">Year</th>
                    {previewFactCols.map((key) => (
                      <th key={key} className="px-3 py-2.5 whitespace-nowrap">
                        {FACT_FIELD_META_MAP[key]?.label ?? key}
                      </th>
                    ))}
                    <th className="px-3 py-2.5 whitespace-nowrap">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {analysis.previewRows.map((row) => {
                    const matchedSchool = row.udiseCode
                      ? schoolByUdise.map.get(normalizeUdiseCode(row.udiseCode))
                      : undefined;
                    const effectiveStatus =
                      row.status === "valid" && !matchedSchool
                        ? "unmatched"
                        : row.status;

                    return (
                      <tr key={row.rowNumber} className="bg-card align-top">
                        <td className="px-3 py-2.5 tabular-nums text-muted-foreground">
                          {row.rowNumber}
                        </td>
                        <td className="px-3 py-2.5 font-mono text-foreground whitespace-nowrap">
                          {row.udiseCode || "—"}
                        </td>
                        <td className="px-3 py-2.5 whitespace-nowrap">
                          {matchedSchool ? (
                            <span className="font-medium text-foreground">
                              {matchedSchool.name}
                            </span>
                          ) : (
                            <span className="text-amber-800 dark:text-amber-400">
                              Not matched
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2.5 tabular-nums text-foreground whitespace-nowrap">
                          {row.academicYear ?? "—"}
                        </td>
                        {previewFactCols.map((key) => (
                          <td
                            key={key}
                            className="px-3 py-2.5 tabular-nums text-muted-foreground whitespace-nowrap"
                          >
                            {row.mappedValues[key] !== undefined
                              ? formatFactValue(key, row.mappedValues[key])
                              : "—"}
                          </td>
                        ))}
                        <td className="px-3 py-2.5 min-w-[180px]">
                          {effectiveStatus === "valid" && (
                            <span className="font-medium text-emerald-700 dark:text-emerald-400">
                              Ready to import
                            </span>
                          )}
                          {effectiveStatus === "unmatched" && (
                            <span className="text-amber-800 dark:text-amber-400">
                              Unmatched UDISE code
                            </span>
                          )}
                          {effectiveStatus === "duplicate_dropped" && (
                            <span className="text-amber-800 dark:text-amber-400">
                              Overridden by later row
                            </span>
                          )}
                          {effectiveStatus === "invalid" && (
                            <span className="text-destructive">
                              {row.reason}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {analysis.mappedFactFields.length > previewFactCols.length && (
              <p className="text-xs text-muted-foreground">
                Showing first {previewFactCols.length} of{" "}
                {analysis.mappedFactFields.length} mapped fact columns in the
                preview table; all mapped columns will be imported.
              </p>
            )}

            {(matchPreview.unmatched.length > 0 ||
              analysis.skippedRows.length > 0) && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                {matchPreview.unmatched.length > 0 && (
                  <div className="rounded-lg border border-border p-4 space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-400">
                      Unmatched rows ({matchPreview.unmatched.length})
                    </h3>
                    <ul className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
                      {matchPreview.unmatched.map((r) => (
                        <li
                          key={`unmatched-${r.rowNumber}`}
                          className="text-muted-foreground"
                        >
                          <span className="font-medium text-foreground">
                            Row {r.rowNumber}
                          </span>{" "}
                          ({r.udiseCode ?? "No UDISE"}): {r.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {analysis.skippedRows.length > 0 && (
                  <div className="rounded-lg border border-border p-4 space-y-2">
                    <h3 className="text-xs font-semibold uppercase tracking-wide text-destructive">
                      Invalid rows skipped ({analysis.skippedRows.length})
                    </h3>
                    <ul className="max-h-48 space-y-1.5 overflow-y-auto text-xs">
                      {analysis.skippedRows.map((r) => (
                        <li
                          key={`invalid-${r.rowNumber}`}
                          className="text-muted-foreground"
                        >
                          <span className="font-medium text-foreground">
                            Row {r.rowNumber}
                          </span>{" "}
                          ({r.udiseCode ?? "No UDISE"}): {r.reason}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}
          </section>
        </>
      )}

      {/* Result Report */}
      {importResult && (
        <section className="rounded-lg border border-border bg-card p-6 space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2
                className="mt-0.5 size-6 shrink-0 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
              <div>
                <h2 className="text-lg font-semibold text-foreground">
                  UDISE+ import complete
                </h2>
                <p className="mt-1 text-sm text-muted-foreground">
                  {importResult.importedCount} school{" "}
                  {importResult.importedCount === 1 ? "record" : "records"}{" "}
                  saved from <span className="font-mono">{importResult.fileName}</span>{" "}
                  ({importResult.createdCount} created,{" "}
                  {importResult.updatedCount} updated). Audit log entries
                  written and Official Scores recomputed.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-3.5 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
            >
              <Upload className="size-4" aria-hidden="true" />
              <span>Import another CSV</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-md border border-border bg-muted/25 p-3.5">
              <p className="text-xs text-muted-foreground">Imported</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                {importResult.importedCount}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/25 p-3.5">
              <p className="text-xs text-muted-foreground">Unmatched skipped</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-amber-800 dark:text-amber-400">
                {importResult.unmatchedRows.length}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/25 p-3.5">
              <p className="text-xs text-muted-foreground">Invalid skipped</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-destructive">
                {importResult.invalidRows.length}
              </p>
            </div>
            <div className="rounded-md border border-border bg-muted/25 p-3.5">
              <p className="text-xs text-muted-foreground">Duplicate warnings</p>
              <p className="mt-1 text-xl font-semibold tabular-nums text-amber-800 dark:text-amber-400">
                {importResult.duplicateWarnings.length}
              </p>
            </div>
          </div>

          {importResult.imported.length > 0 && (
            <div className="overflow-x-auto rounded-lg border border-border">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-border bg-muted/40 font-medium text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5">School</th>
                    <th className="px-4 py-2.5">UDISE code</th>
                    <th className="px-4 py-2.5">Year</th>
                    <th className="px-4 py-2.5">Action</th>
                    <th className="px-4 py-2.5">Fields updated</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {importResult.imported.map((item) => (
                    <tr key={`${item.schoolId}-${item.academicYear}`}>
                      <td className="px-4 py-2.5 font-medium text-foreground">
                        <Link
                          href={`/admin/schools/${item.schoolId}/edit`}
                          className="hover:underline underline-offset-4"
                        >
                          {item.schoolName}
                        </Link>
                      </td>
                      <td className="px-4 py-2.5 font-mono text-muted-foreground">
                        {item.udiseCode}
                      </td>
                      <td className="px-4 py-2.5 tabular-nums text-muted-foreground">
                        {item.academicYear}
                      </td>
                      <td className="px-4 py-2.5 capitalize text-foreground">
                        {item.operation} (v{item.version})
                      </td>
                      <td className="px-4 py-2.5 text-muted-foreground">
                        {item.fieldsUpdated.length} fields
                        {item.warnings.length > 0 && (
                          <span className="ml-2 text-amber-800 dark:text-amber-400">
                            · {item.warnings[0]}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {(importResult.unmatchedRows.length > 0 ||
            importResult.invalidRows.length > 0 ||
            importResult.failedRows.length > 0) && (
            <div className="space-y-2 rounded-lg border border-border p-4 text-xs">
              <h3 className="font-semibold text-foreground">Skipped rows</h3>
              <ul className="max-h-56 space-y-1 overflow-y-auto text-muted-foreground">
                {[
                  ...importResult.unmatchedRows,
                  ...importResult.invalidRows,
                  ...importResult.failedRows,
                ].map((r, i) => (
                  <li key={`${r.rowNumber}-${i}`}>
                    <span className="font-medium text-foreground">
                      Row {r.rowNumber}
                    </span>{" "}
                    ({r.udiseCode ?? "No UDISE"}): {r.reason}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
