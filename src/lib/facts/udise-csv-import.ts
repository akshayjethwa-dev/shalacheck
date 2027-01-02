import { detectDelimiter, parseDelimitedText } from "@/lib/fees/csv-parser";
import {
  ACADEMIC_YEAR_REGEX,
  normalizeActivities,
  schoolFactsFieldsSchema,
} from "@/lib/schemas/school-facts";
import {
  ALL_FACT_FIELD_CONFIGS,
  DATA_FIELD_KEYS,
  FACT_FIELD_META_MAP,
  type FactFieldConfig,
} from "@/lib/schemas/school-facts-editor";
import type { SchoolFactFieldKey, SchoolFactsFields } from "@/types";

export const MAX_UDISE_CSV_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_UDISE_CSV_ROWS = 5000;
export const UDISE_PREVIEW_ROW_LIMIT = 10;
export const UDISE_IMPORT_SOURCE = "UDISE+" as const;

export const UDISE_SPECIAL_TARGETS = {
  UDISE_CODE: "__udise__",
  ACADEMIC_YEAR: "__academic_year__",
  IGNORE: "__ignore__",
} as const;

export type UdiseColumnTarget =
  | (typeof UDISE_SPECIAL_TARGETS)[keyof typeof UDISE_SPECIAL_TARGETS]
  | SchoolFactFieldKey;

const DATA_FIELD_SET = new Set<string>(DATA_FIELD_KEYS);

export function isAllowedFactFieldTarget(
  target: string
): target is SchoolFactFieldKey {
  return DATA_FIELD_SET.has(target);
}

export interface UdiseCsvDataRow {
  rowNumber: number; // 1-indexed line number from source CSV
  cells: string[];
}

export interface UdiseParsedCsv {
  ok: true;
  fileName: string;
  delimiter: "," | "\t" | ";";
  headers: string[];
  rows: UdiseCsvDataRow[];
  initialMappings: UdiseColumnTarget[];
  filenameAcademicYear: string | null;
  totalByteSize: number;
}

export interface UdiseParseError {
  ok: false;
  error: string;
}

export interface UdiseCellError {
  field: string;
  rawValue: string;
  reason: string;
}

export interface UdiseSkippedRow {
  rowNumber: number;
  udiseCode: string | null;
  academicYear: string | null;
  reason: string;
  cellErrors?: UdiseCellError[];
}

export interface UdiseDuplicateWarning {
  udiseCode: string;
  academicYear: string;
  keptRowNumber: number;
  droppedRowNumbers: number[];
  message: string;
}

export interface UdisePreparedRow {
  rowNumber: number;
  udiseCode: string;
  academicYear: string;
  fields: SchoolFactsFields;
}

export interface UdisePreviewRow {
  rowNumber: number;
  udiseCode: string;
  academicYear: string | null;
  mappedValues: Partial<Record<SchoolFactFieldKey, SchoolFactsFields[SchoolFactFieldKey]>>;
  status: "valid" | "invalid" | "duplicate_dropped";
  reason?: string;
}

export interface UdiseImportAnalysis {
  missingUdiseColumn: boolean;
  missingAcademicYearSource: boolean;
  mappedFactFields: SchoolFactFieldKey[];
  ignoredColumns: Array<{ index: number; header: string }>;
  readyRows: UdisePreparedRow[];
  skippedRows: UdiseSkippedRow[];
  duplicateWarnings: UdiseDuplicateWarning[];
  previewRows: UdisePreviewRow[];
  totalRows: number;
}

export interface UdiseSchoolDirectoryEntry {
  id: string;
  name: string;
  slug: string;
  udiseCode?: string;
}

export interface UdiseMatchedRow {
  row: UdisePreparedRow;
  school: UdiseSchoolDirectoryEntry;
}

export interface UdiseMatchSummary {
  matched: UdiseMatchedRow[];
  unmatched: UdiseSkippedRow[];
  schoolsWithoutUdiseCount: number;
}

export const UDISE_SAMPLE_CSV = [
  "udise_code,school_name_extra,academic_year,enrolment_total,teachers_total,teachers_trained_pct,campus_area_sqm,classrooms,labs,library,playground,computers,internet,toilets_boys,toilets_girls,toilets_cwsn,drinking_water,electricity,boundary_wall,ramps,cctv,fire_safety,cwsn_facilities,coed,established_year,activities",
  "24150100101,Example Vidyalaya,2025-26,840,35,91.4,4200,28,3,Yes,Yes,42,Yes,8,9,2,Yes,Yes,Yes,Yes,Yes,Yes,Yes,coed,1998,\"sports; music; indoor_games\"",
  "24150100102,Second Example School,2025-26,520,24,88,2800,18,2,Yes,No,20,Yes,5,6,1,Yes,Yes,Yes,No,Yes,Yes,Yes,coed,2004,\"sports; dance\"",
].join("\n");

export const IMPORTABLE_FACT_CONFIGS: ReadonlyArray<FactFieldConfig> =
  ALL_FACT_FIELD_CONFIGS.filter((cfg) => cfg.kind !== "na_only");

function normalizeHeaderToken(header: string): string {
  return header
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeUdiseCode(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw.trim().replace(/\s+/g, "").toUpperCase();
}

function buildCanonicalYear(startYear: number, endToken: string): string | null {
  if (!Number.isInteger(startYear) || startYear < 1990 || startYear > 2100) {
    return null;
  }
  const expectedFull = startYear + 1;
  const expectedShort = expectedFull % 100;
  const parsedEnd = Number(endToken);

  if (endToken.length === 4 && parsedEnd !== expectedFull) return null;
  if (endToken.length === 2 && parsedEnd !== expectedShort) return null;
  return `${startYear}-${String(expectedShort).padStart(2, "0")}`;
}

/**
 * Extracts a canonical academic year ("YYYY-YY") from a filename or free text,
 * e.g. "udise_anand_2025-26.csv" or "UDISE_2024_2025.csv" -> "2025-26" / "2024-25".
 */
export function extractAcademicYearFromText(
  text: string | null | undefined
): string | null {
  if (!text) return null;
  const pairRegex = /(?<!\d)((?:19|20)\d{2})\s*[-_/–]\s*(\d{2}|\d{4})(?!\d)/g;
  let match: RegExpExecArray | null;
  while ((match = pairRegex.exec(text)) !== null) {
    const startYear = Number(match[1]);
    const endToken = match[2]!;
    const canonical = buildCanonicalYear(startYear, endToken);
    if (canonical) return canonical;
  }
  return null;
}

/**
 * Normalizes a single academic year cell value into canonical "YYYY-YY".
 * Accepts "2025-26", "2025-2026", "2025/26", "2025_26", or a 4-digit start year "2025".
 */
export function normalizeAcademicYearCell(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const cleaned = raw.trim();
  if (!cleaned) return null;

  if (ACADEMIC_YEAR_REGEX.test(cleaned)) {
    const startYear = Number(cleaned.slice(0, 4));
    const endToken = cleaned.slice(5, 7);
    return buildCanonicalYear(startYear, endToken);
  }

  const fromPair = extractAcademicYearFromText(cleaned);
  if (fromPair) return fromPair;

  const singleYearMatch = /^((?:19|20)\d{2})$/.exec(cleaned);
  if (singleYearMatch) {
    const startYear = Number(singleYearMatch[1]);
    if (startYear >= 1990 && startYear <= 2099) {
      return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
    }
  }

  return null;
}

const UDISE_HEADER_ALIASES = new Set([
  "udise",
  "udise code",
  "udisecode",
  "udise no",
  "udise number",
  "udise id",
  "udise plus",
  "udise plus code",
  "schcd",
  "school udise",
  "school udise code",
]);

const ACADEMIC_YEAR_HEADER_ALIASES = new Set([
  "academic year",
  "academicyear",
  "acad year",
  "ac year",
  "ay",
  "year",
  "session",
  "school year",
  "data year",
]);

const EXTRA_FIELD_ALIASES: Partial<Record<SchoolFactFieldKey, string[]>> = {
  enrolmentTotal: ["total students", "enrolment total", "enrollment total", "tot students"],
  teachersTotal: ["total teachers", "teachers total", "tot tch", "tot teachers", "no of teachers"],
  teachersTrainedPct: ["trained pct", "trained teacher pct", "teachers trained"],
  teachersPostGradPct: ["post grad pct", "pg teachers pct", "teachers post grad pct"],
  campusAreaSqm: ["campus area", "campus area sqm", "area sqm", "land area sqm", "site area"],
  classrooms: ["total classrooms", "classrooms", "no of classrooms", "clrooms"],
  labs: ["labs", "total labs", "laboratories", "science labs"],
  library: ["library", "has library", "library facility"],
  playground: ["playground", "has playground", "play ground"],
  computers: ["computers", "total computers", "desktops", "no of computers"],
  internet: ["internet", "has internet", "internet facility", "wifi"],
  toiletsBoys: ["toilets boys", "boys toilets", "b toilet", "boys toilet"],
  toiletsGirls: ["toilets girls", "girls toilets", "g toilet", "girls toilet"],
  toiletsCWSN: ["toilets cwsn", "cwsn toilets", "cwsn toilet", "accessible toilets"],
  drinkingWater: ["drinking water", "drink water", "safe drinking water", "water"],
  electricity: ["electricity", "elec", "power", "electric connection"],
  boundaryWall: ["boundary wall", "bwall", "compound wall"],
  ramps: ["ramps", "ramp", "has ramps"],
  cctv: ["cctv", "cctv cameras", "has cctv"],
  fireSafety: ["fire safety", "fire extinguisher", "fire compliant"],
  cwsnFacilities: ["cwsn facilities", "cwsn", "inclusive facilities"],
  activities: ["activities", "extracurricular", "co curricular", "sports activities"],
  class10PassPct: ["class 10 pass", "class 10 pass pct", "10th pass", "ssc pass pct"],
  class12PassPct: ["class 12 pass", "class 12 pass pct", "12th pass", "hsc pass pct"],
  establishedYear: ["established year", "estd year", "year established", "founded"],
  coed: ["coed", "co ed", "school type gender", "gender type", "boys girls"],
};

const FIELD_ALIAS_LOOKUP: Map<string, SchoolFactFieldKey> = (() => {
  const map = new Map<string, SchoolFactFieldKey>();
  for (const cfg of IMPORTABLE_FACT_CONFIGS) {
    const key = cfg.key as SchoolFactFieldKey;
    const spacedCamel = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
    map.set(normalizeHeaderToken(key), key);
    map.set(normalizeHeaderToken(spacedCamel), key);
    map.set(normalizeHeaderToken(cfg.label), key);
    for (const alias of cfg.pasteAliases) {
      map.set(normalizeHeaderToken(alias), key);
    }
    for (const extra of EXTRA_FIELD_ALIASES[key] ?? []) {
      map.set(normalizeHeaderToken(extra), key);
    }
  }
  return map;
})();

export function autoDetectUdiseMappings(headers: string[]): UdiseColumnTarget[] {
  const used = new Set<string>();
  return headers.map((header) => {
    const norm = normalizeHeaderToken(header);
    if (!norm) return UDISE_SPECIAL_TARGETS.IGNORE;

    if (
      !used.has(UDISE_SPECIAL_TARGETS.UDISE_CODE) &&
      (UDISE_HEADER_ALIASES.has(norm) || norm.includes("udise"))
    ) {
      used.add(UDISE_SPECIAL_TARGETS.UDISE_CODE);
      return UDISE_SPECIAL_TARGETS.UDISE_CODE;
    }

    if (
      !used.has(UDISE_SPECIAL_TARGETS.ACADEMIC_YEAR) &&
      ACADEMIC_YEAR_HEADER_ALIASES.has(norm)
    ) {
      used.add(UDISE_SPECIAL_TARGETS.ACADEMIC_YEAR);
      return UDISE_SPECIAL_TARGETS.ACADEMIC_YEAR;
    }

    const matchedKey = FIELD_ALIAS_LOOKUP.get(norm);
    if (matchedKey && !used.has(matchedKey)) {
      used.add(matchedKey);
      return matchedKey;
    }

    return UDISE_SPECIAL_TARGETS.IGNORE;
  });
}

export function parseUdiseCsvText(
  rawText: string,
  fileName: string = "udise-import.csv"
): UdiseParsedCsv | UdiseParseError {
  const byteSize = new TextEncoder().encode(rawText).byteLength;
  if (byteSize > MAX_UDISE_CSV_BYTES) {
    return {
      ok: false,
      error: "CSV file exceeds the 5 MB limit. Split it into smaller batches.",
    };
  }

  const trimmed = rawText.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "The uploaded CSV is empty. Add a header row and at least one data row.",
    };
  }

  const delimiter = detectDelimiter(trimmed);
  const parsedRows = parseDelimitedText(trimmed, delimiter).filter((r) =>
    r.cells.some((c) => c.trim().length > 0)
  );

  if (parsedRows.length === 0) {
    return {
      ok: false,
      error: "No rows could be read from the CSV.",
    };
  }

  const headerRow = parsedRows[0]!;
  const headers = headerRow.cells.map((h) => h.trim());
  if (headers.every((h) => h.length === 0)) {
    return {
      ok: false,
      error: "Header row is empty. Provide column names including a UDISE code column.",
    };
  }

  const dataRows = parsedRows.slice(1);
  if (dataRows.length === 0) {
    return {
      ok: false,
      error: "CSV contains a header row only. Add at least one school data row.",
    };
  }

  if (dataRows.length > MAX_UDISE_CSV_ROWS) {
    return {
      ok: false,
      error: `CSV has ${dataRows.length} rows, exceeding the ${MAX_UDISE_CSV_ROWS}-row limit per import.`,
    };
  }

  return {
    ok: true,
    fileName,
    delimiter,
    headers,
    rows: dataRows,
    initialMappings: autoDetectUdiseMappings(headers),
    filenameAcademicYear: extractAcademicYearFromText(fileName),
    totalByteSize: byteSize,
  };
}

const TRUE_TOKENS = new Set([
  "yes",
  "y",
  "true",
  "1",
  "available",
  "present",
  "functional",
]);
const FALSE_TOKENS = new Set([
  "no",
  "n",
  "false",
  "0",
  "none",
  "absent",
  "unavailable",
  "not available",
  "non-functional",
]);

function stripNumericDecorators(raw: string): string {
  return raw.trim().replace(/,/g, "").replace(/\s+/g, "");
}

export type ParsedFactCell =
  | { status: "empty" }
  | { status: "ok"; value: SchoolFactsFields[SchoolFactFieldKey] }
  | { status: "error"; error: string };

export function parseFactCellValue(
  fieldKey: SchoolFactFieldKey,
  rawCell: string
): ParsedFactCell {
  const trimmed = rawCell.trim();
  if (!trimmed) {
    return { status: "empty" };
  }

  const meta = FACT_FIELD_META_MAP[fieldKey];
  let parsedValue: unknown;

  switch (meta.kind) {
    case "boolean": {
      const low = trimmed.toLowerCase();
      if (TRUE_TOKENS.has(low)) parsedValue = true;
      else if (FALSE_TOKENS.has(low)) parsedValue = false;
      else {
        return {
          status: "error",
          error: `Expected Yes/No (or true/false, 1/0), got "${trimmed}"`,
        };
      }
      break;
    }

    case "int":
    case "year": {
      const numStr = stripNumericDecorators(trimmed);
      if (!/^-?\d+$/.test(numStr)) {
        return {
          status: "error",
          error: `Expected a whole number, got "${trimmed}"`,
        };
      }
      parsedValue = Number(numStr);
      break;
    }

    case "decimal":
    case "ptr": {
      const numStr = stripNumericDecorators(trimmed);
      const num = Number(numStr);
      if (!Number.isFinite(num)) {
        return {
          status: "error",
          error: `Expected a number, got "${trimmed}"`,
        };
      }
      parsedValue = num;
      break;
    }

    case "pct": {
      const numStr = stripNumericDecorators(trimmed).replace(/%$/, "");
      const num = Number(numStr);
      if (!Number.isFinite(num)) {
        return {
          status: "error",
          error: `Expected a percentage (0–100), got "${trimmed}"`,
        };
      }
      parsedValue = num;
      break;
    }

    case "coed": {
      const low = trimmed.toLowerCase().replace(/[\s_-]+/g, " ");
      if (
        low === "coed" ||
        low === "co ed" ||
        low === "both" ||
        low === "boys and girls" ||
        low === "boys & girls"
      ) {
        parsedValue = "coed";
      } else if (low === "boys" || low === "boys only" || low === "only boys" || low === "male") {
        parsedValue = "boys";
      } else if (low === "girls" || low === "girls only" || low === "only girls" || low === "female") {
        parsedValue = "girls";
      } else {
        return {
          status: "error",
          error: `Expected coed, boys, or girls, got "${trimmed}"`,
        };
      }
      break;
    }

    case "activities": {
      const parts = trimmed
        .split(/[;,|]/)
        .map((p) => p.trim())
        .filter(Boolean);
      const normalized = normalizeActivities(parts);
      if (!normalized || normalized.length === 0) {
        return { status: "empty" };
      }
      parsedValue = normalized;
      break;
    }

    default:
      return {
        status: "error",
        error: `Field "${meta.label}" cannot be imported directly.`,
      };
  }

  // Validate against the canonical Zod schema so rules stay in one place
  const fieldSchema =
    schoolFactsFieldsSchema.shape[
      fieldKey as keyof typeof schoolFactsFieldsSchema.shape
    ];
  const check = fieldSchema.safeParse(parsedValue);
  if (!check.success) {
    return {
      status: "error",
      error: check.error.issues[0]?.message ?? `Invalid value "${trimmed}"`,
    };
  }

  return {
    status: "ok",
    value: check.data as SchoolFactsFields[SchoolFactFieldKey],
  };
}

export function analyzeUdiseImport(params: {
  parsed: UdiseParsedCsv;
  columnMappings: UdiseColumnTarget[];
  fallbackAcademicYear: string | null;
}): UdiseImportAnalysis {
  const { parsed, columnMappings, fallbackAcademicYear } = params;

  const normalizedFallbackYear = normalizeAcademicYearCell(fallbackAcademicYear);
  const udiseColIdx = columnMappings.indexOf(UDISE_SPECIAL_TARGETS.UDISE_CODE);
  const yearColIdx = columnMappings.indexOf(UDISE_SPECIAL_TARGETS.ACADEMIC_YEAR);

  const mappedFactCols: Array<{ index: number; key: SchoolFactFieldKey }> = [];
  const ignoredColumns: Array<{ index: number; header: string }> = [];

  for (let i = 0; i < parsed.headers.length; i++) {
    const target = columnMappings[i] ?? UDISE_SPECIAL_TARGETS.IGNORE;
    if (isAllowedFactFieldTarget(target)) {
      mappedFactCols.push({ index: i, key: target });
    } else if (target === UDISE_SPECIAL_TARGETS.IGNORE) {
      ignoredColumns.push({ index: i, header: parsed.headers[i] || `Column ${i + 1}` });
    }
  }

  const missingUdiseColumn = udiseColIdx === -1;
  const missingAcademicYearSource =
    yearColIdx === -1 && normalizedFallbackYear === null;

  const skippedRows: UdiseSkippedRow[] = [];
  const validCandidates: UdisePreparedRow[] = [];
  const previewMeta: Array<{
    rowNumber: number;
    udiseCode: string;
    academicYear: string | null;
    mappedValues: Partial<Record<SchoolFactFieldKey, SchoolFactsFields[SchoolFactFieldKey]>>;
    invalidReason?: string;
  }> = [];

  for (const row of parsed.rows) {
    const rawUdise = udiseColIdx >= 0 ? (row.cells[udiseColIdx] ?? "") : "";
    const udiseCode = normalizeUdiseCode(rawUdise);
    const rawYear = yearColIdx >= 0 ? (row.cells[yearColIdx] ?? "") : "";
    const rowAcademicYear = rawYear.trim()
      ? normalizeAcademicYearCell(rawYear)
      : normalizedFallbackYear;

    const fields: SchoolFactsFields = {};
    const cellErrors: UdiseCellError[] = [];

    for (const col of mappedFactCols) {
      const rawVal = row.cells[col.index] ?? "";
      const cellRes = parseFactCellValue(col.key, rawVal);
      if (cellRes.status === "ok") {
        (fields as Record<string, unknown>)[col.key] = cellRes.value;
      } else if (cellRes.status === "error") {
        cellErrors.push({
          field: col.key,
          rawValue: rawVal.trim(),
          reason: cellRes.error,
        });
      }
    }

    let invalidReason: string | undefined;
    if (missingUdiseColumn) {
      invalidReason = "Select a UDISE code column before importing.";
    } else if (!udiseCode) {
      invalidReason = "Missing UDISE code — row skipped.";
    } else if (rawYear.trim() && !rowAcademicYear) {
      invalidReason = `Invalid academic year "${rawYear.trim()}" (expected YYYY-YY).`;
    } else if (!rowAcademicYear) {
      invalidReason =
        "Academic year missing — map a year column, include YYYY-YY in filename, or set it below.";
    } else if (cellErrors.length > 0) {
      invalidReason = cellErrors
        .map((e) => `${FACT_FIELD_META_MAP[e.field as SchoolFactFieldKey]?.label ?? e.field}: ${e.reason}`)
        .join("; ");
    } else if (Object.keys(fields).length === 0) {
      invalidReason = "No valid fact values found in mapped columns.";
    }

    if (invalidReason) {
      skippedRows.push({
        rowNumber: row.rowNumber,
        udiseCode: udiseCode || null,
        academicYear: rowAcademicYear,
        reason: invalidReason,
        ...(cellErrors.length > 0 ? { cellErrors } : {}),
      });
    } else {
      validCandidates.push({
        rowNumber: row.rowNumber,
        udiseCode,
        academicYear: rowAcademicYear!,
        fields,
      });
    }

    if (previewMeta.length < UDISE_PREVIEW_ROW_LIMIT) {
      previewMeta.push({
        rowNumber: row.rowNumber,
        udiseCode,
        academicYear: rowAcademicYear,
        mappedValues: fields,
        invalidReason,
      });
    }
  }

  // Deduplicate by (udiseCode, academicYear) — LAST ROW WINS
  const byKey = new Map<string, UdisePreparedRow[]>();
  for (const candidate of validCandidates) {
    const key = `${candidate.udiseCode}::${candidate.academicYear}`;
    const list = byKey.get(key) ?? [];
    list.push(candidate);
    byKey.set(key, list);
  }

  const readyRows: UdisePreparedRow[] = [];
  const duplicateWarnings: UdiseDuplicateWarning[] = [];
  const droppedRowNumbersSet = new Set<number>();

  for (const list of byKey.values()) {
    const keeper = list[list.length - 1]!;
    readyRows.push(keeper);
    if (list.length > 1) {
      const dropped = list.slice(0, -1).map((r) => r.rowNumber);
      for (const rn of dropped) droppedRowNumbersSet.add(rn);
      duplicateWarnings.push({
        udiseCode: keeper.udiseCode,
        academicYear: keeper.academicYear,
        keptRowNumber: keeper.rowNumber,
        droppedRowNumbers: dropped,
        message: `Duplicate UDISE code ${keeper.udiseCode} (${keeper.academicYear}) — row ${dropped.join(", ")} overridden by last row ${keeper.rowNumber}.`,
      });
    }
  }

  readyRows.sort((a, b) => a.rowNumber - b.rowNumber);
  skippedRows.sort((a, b) => a.rowNumber - b.rowNumber);

  const previewRows: UdisePreviewRow[] = previewMeta.map((meta) => {
    if (meta.invalidReason) {
      return {
        rowNumber: meta.rowNumber,
        udiseCode: meta.udiseCode,
        academicYear: meta.academicYear,
        mappedValues: meta.mappedValues,
        status: "invalid",
        reason: meta.invalidReason,
      };
    }
    if (droppedRowNumbersSet.has(meta.rowNumber)) {
      return {
        rowNumber: meta.rowNumber,
        udiseCode: meta.udiseCode,
        academicYear: meta.academicYear,
        mappedValues: meta.mappedValues,
        status: "duplicate_dropped",
        reason: "Duplicate UDISE code — replaced by a later row in this CSV.",
      };
    }
    return {
      rowNumber: meta.rowNumber,
      udiseCode: meta.udiseCode,
      academicYear: meta.academicYear,
      mappedValues: meta.mappedValues,
      status: "valid",
    };
  });

  return {
    missingUdiseColumn,
    missingAcademicYearSource,
    mappedFactFields: mappedFactCols.map((c) => c.key),
    ignoredColumns,
    readyRows,
    skippedRows,
    duplicateWarnings,
    previewRows,
    totalRows: parsed.rows.length,
  };
}

export function matchPreparedRowsToSchools(
  readyRows: ReadonlyArray<UdisePreparedRow>,
  schools: ReadonlyArray<UdiseSchoolDirectoryEntry>
): UdiseMatchSummary {
  const byUdise = new Map<string, UdiseSchoolDirectoryEntry>();
  let schoolsWithoutUdiseCount = 0;

  for (const school of schools) {
    const code = normalizeUdiseCode(school.udiseCode);
    if (!code) {
      schoolsWithoutUdiseCount++;
      continue;
    }
    if (!byUdise.has(code)) {
      byUdise.set(code, school);
    }
  }

  const matched: UdiseMatchedRow[] = [];
  const unmatched: UdiseSkippedRow[] = [];

  for (const row of readyRows) {
    const code = normalizeUdiseCode(row.udiseCode);
    if (!code) {
      unmatched.push({
        rowNumber: row.rowNumber,
        udiseCode: null,
        academicYear: row.academicYear,
        reason: "Missing UDISE code — cannot match school.",
      });
      continue;
    }

    const school = byUdise.get(code);
    if (!school) {
      unmatched.push({
        rowNumber: row.rowNumber,
        udiseCode: code,
        academicYear: row.academicYear,
        reason:
          "No school matched this UDISE code (school may be missing or have no UDISE code saved).",
      });
      continue;
    }

    matched.push({ row, school });
  }

  return { matched, unmatched, schoolsWithoutUdiseCount };
}
