import type { FeeSchedule, StandardFee } from "@/types";
import {
  FEE_BOARD_OPTIONS,
  FEE_MEDIUM_OPTIONS,
  MAX_ACADEMIC_YEAR,
  MAX_SCHEDULE_STANDARDS,
  MAX_SCHEDULE_YEARS,
  MIN_ACADEMIC_YEAR,
  formatCanonicalYear,
} from "@/lib/schemas/fee-schedule";

export type CsvDelimiter = "," | "\t" | ";";

export type YearGapStrategy = "ask" | "insert" | "leave";

export type AmbiguousStreamChoice =
  | "General"
  | "Science"
  | "Commerce"
  | "Arts"
  | "None";

export interface StandardMappingOverride {
  mode: "canonical" | "custom";
  id: string;
  name: string;
  baseStandard: string;
  stream: string | null;
  order?: number;
}

export interface ParseOptions {
  /** Manual 0-based column index when the standard name column wasn't auto-detected. */
  standardColumnIndex?: number | null;
  /** How to handle missing academic years between the oldest and newest year columns. */
  gapStrategy?: YearGapStrategy;
  /** Admin overrides for year column normalization, keyed by 0-based sourceIndex. Value is canonical "YYYY-YY" or "ignore". */
  yearOverrides?: Record<number, string>;
  /** Admin overrides for individual row standard mappings, keyed by 1-indexed rowNumber. */
  standardOverrides?: Record<number, StandardMappingOverride>;
  /** Admin choices for ambiguous stream rows (e.g. Class 11 / 12 with no stream indicator), keyed by 1-indexed rowNumber. */
  streamResolutions?: Record<number, AmbiguousStreamChoice>;
  /** Set of canonical standard IDs for which admin explicitly clicked "Merge". */
  mergedStandardIds?: string[];
}

export interface YearColumnMapping {
  sourceIndex: number;
  sourceHeader: string;
  autoCanonicalYear: string;
  canonicalYear: string; // "" if ignored
  startYear: number | null;
  ignored: boolean;
  overridden: boolean;
  directionLabel: "oldest" | "newest" | "middle" | "single" | "ignored";
}

export interface DuplicateYearWarning {
  canonicalYear: string;
  headers: string[];
  message: string;
}

export interface DuplicateStandardConflict {
  canonicalId: string;
  canonicalName: string;
  rowNumbers: number[];
  message: string;
}

export interface YearConflict {
  rowNumber: number;
  standardName: string;
  canonicalYear: string;
  values: number[];
}

export interface ParseIssue {
  rowNumber?: number;
  message: string;
}

export interface ParsedStandardRow {
  rowNumber: number;
  rawStandard: string;
  id: string;
  name: string;
  baseStandard: string;
  stream: string | null;
  order: number;
  fees: (number | null)[];
  boardValue?: string | null;
  mediumValue?: string | null;
  autoName: string;
  overridden: boolean;
  isCustom: boolean;
  needsStreamChoice: boolean;
  isDuplicate: boolean;
  rowError?: string;
}

export interface CanonicalStandardOption {
  id: string;
  label: string;
  name: string;
  baseStandard: string;
  stream: string | null;
  order: number;
  group: "Pre-Primary" | "Classes 1–10" | "Class 11–12 & Streams";
}

export interface ParseResult {
  status: "ready" | "needs_input" | "error";
  delimiter: CsvDelimiter | null;
  headers: string[];
  totalRows: number;

  // Detection metadata
  needsStandardColumnSelection: boolean;
  detectedStandardColumnIndex: number | null;
  detectedStreamColumnIndex: number | null;
  detectedBoardColumnIndex: number | null;
  detectedMediumColumnIndex: number | null;

  // Year detection
  yearMappings: YearColumnMapping[];
  detectedYears: string[]; // oldest-first canonical years (without inserted gaps)
  outputYears: string[];   // final years after applying gapStrategy
  missingYears: string[];  // e.g. ["2019-20"]
  yearsReorderedFromNewest: boolean;

  // Column override detection
  detectedBoards: FeeSchedule["board"][];
  detectedMediums: FeeSchedule["medium"][];
  detectedStreams: string[];
  unrecognizedBoards: string[];
  unrecognizedMediums: string[];

  // Confirmation mapping rows (includes duplicates & ambiguous rows so admin can fix every row!)
  mappingRows: ParsedStandardRow[];
  ambiguousStreamRows: ParsedStandardRow[];
  duplicateStandardConflicts: DuplicateStandardConflict[];

  // Final normalized matrix ready to persist
  standards: StandardFee[];
  rows: ParsedStandardRow[];

  // Warnings & errors
  duplicateYearWarnings: DuplicateYearWarning[];
  yearConflicts: YearConflict[];
  warnings: string[];
  rowErrors: ParseIssue[];
  blockingErrors: ParseIssue[];
}

export const AMBIGUOUS_STREAM_CHOICES: AmbiguousStreamChoice[] = [
  "General",
  "Science",
  "Commerce",
  "Arts",
  "None",
];

export const YEAR_OVERRIDE_OPTIONS: string[] = Array.from(
  { length: MAX_ACADEMIC_YEAR - MIN_ACADEMIC_YEAR + 1 },
  (_, idx) => formatCanonicalYear(MIN_ACADEMIC_YEAR + idx)
);

const STREAM_ORDER_RANK: Record<string, number> = {
  "": 0,
  general: 1,
  science: 2,
  pcm: 3,
  pcb: 4,
  commerce: 5,
  arts: 6,
  humanities: 7,
};

/**
 * Complete canonical dropdown catalog for Table 2 (Standard name mapping).
 */
export const CANONICAL_STANDARD_OPTIONS: CanonicalStandardOption[] = [
  { id: "playgroup", label: "Playgroup", name: "Playgroup", baseStandard: "Playgroup", stream: null, order: 10, group: "Pre-Primary" },
  { id: "nursery", label: "Nursery", name: "Nursery", baseStandard: "Nursery", stream: null, order: 20, group: "Pre-Primary" },
  { id: "jr-kg", label: "Jr. KG", name: "Jr. KG", baseStandard: "Jr. KG", stream: null, order: 30, group: "Pre-Primary" },
  { id: "sr-kg", label: "Sr. KG", name: "Sr. KG", baseStandard: "Sr. KG", stream: null, order: 40, group: "Pre-Primary" },
  ...Array.from({ length: 10 }, (_, idx) => {
    const n = idx + 1;
    return {
      id: `class-${n}`,
      label: `Class ${n}`,
      name: `Class ${n}`,
      baseStandard: `Class ${n}`,
      stream: null,
      order: 100 + n * 10,
      group: "Classes 1–10" as const,
    };
  }),
  ...[11, 12].flatMap((n) => [
    {
      id: `class-${n}`,
      label: `Class ${n} (No stream)`,
      name: `Class ${n}`,
      baseStandard: `Class ${n}`,
      stream: null,
      order: 100 + n * 10,
      group: "Class 11–12 & Streams" as const,
    },
    ...(["General", "Science", "Commerce", "Arts"] as const).map((stream) => ({
      id: `class-${n}-${stream.toLowerCase()}`,
      label: `Class ${n} (${stream})`,
      name: `Class ${n} (${stream})`,
      baseStandard: `Class ${n}`,
      stream,
      order: 100 + n * 10 + (STREAM_ORDER_RANK[stream.toLowerCase()] ?? 9),
      group: "Class 11–12 & Streams" as const,
    })),
  ]),
];

const STANDARD_HEADER_ALIASES = new Set([
  "standard",
  "standards",
  "class",
  "classes",
  "grade",
  "grades",
  "level",
  "levels",
  "std",
  "stdname",
  "classname",
  "gradename",
]);

const STREAM_HEADER_ALIASES = new Set(["stream", "streams", "branch", "track"]);
const BOARD_HEADER_ALIASES = new Set(["board", "curriculum"]);
const MEDIUM_HEADER_ALIASES = new Set(["medium", "language"]);

const NULL_MARKERS = new Set([
  "",
  "-",
  "–",
  "—",
  "``",
  "`",
  "na",
  "n/a",
  "n.a.",
  "n.a",
  "not approved",
  "not applicable",
  "tbd",
  "nil",
  "none",
  "null",
]);

const ROMAN_MAP: Record<string, number> = {
  i: 1,
  ii: 2,
  iii: 3,
  iv: 4,
  v: 5,
  vi: 6,
  vii: 7,
  viii: 8,
  ix: 9,
  x: 10,
  xi: 11,
  xii: 12,
};

const WORD_MAP: Record<string, number> = {
  first: 1,
  second: 2,
  third: 3,
  fourth: 4,
  fifth: 5,
  sixth: 6,
  seventh: 7,
  eighth: 8,
  ninth: 9,
  tenth: 10,
  eleventh: 11,
  twelfth: 12,
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
};

const STREAM_KEYWORDS: Array<{ pattern: RegExp; canonical: string }> = [
  { pattern: /\bnon[-\s]?medical\b/i, canonical: "Non-Medical" },
  { pattern: /\bmedical\b/i, canonical: "Medical" },
  { pattern: /\bhumanities\b/i, canonical: "Humanities" },
  { pattern: /\bcommerce\b/i, canonical: "Commerce" },
  { pattern: /\bscience\b/i, canonical: "Science" },
  { pattern: /\bgeneral\b/i, canonical: "General" },
  { pattern: /\barts\b/i, canonical: "Arts" },
  { pattern: /\bpcm\b/i, canonical: "PCM" },
  { pattern: /\bpcb\b/i, canonical: "PCB" },
];

function cleanHeaderKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function slugifyStandardToken(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

/**
 * Builds a custom StandardMappingOverride from admin-typed text (e.g. "Class 11 Vocational").
 */
export function buildCustomStandardMapping(
  customName: string
): StandardMappingOverride {
  const cleaned = customName.trim().replace(/\s+/g, " ");
  const slug = slugifyStandardToken(cleaned) || "custom-standard";

  // Attempt to derive baseStandard/order cleanly if it begins with "Class 11" etc.
  const classMatch = cleaned.match(/^(?:class|grade|std\.?|standard)\s+(\d{1,2})\b/i);
  const classNum = classMatch ? Number(classMatch[1]) : null;
  const baseOrder =
    classNum && classNum >= 1 && classNum <= 12 ? 100 + classNum * 10 + 15 : 850;

  return {
    mode: "custom",
    id: slug,
    name: cleaned,
    baseStandard: cleaned,
    stream: null,
    order: baseOrder,
  };
}

function titleCaseStream(raw: string): string {
  const trimmed = raw.trim().replace(/\s+/g, " ");
  for (const kw of STREAM_KEYWORDS) {
    if (kw.pattern.test(trimmed) && trimmed.replace(kw.pattern, "").trim() === "") {
      return kw.canonical;
    }
  }
  return trimmed
    .split(" ")
    .map((part) => (part ? part[0]!.toUpperCase() + part.slice(1) : ""))
    .join(" ");
}

function emptyErrorResult(
  message: string,
  extra?: Partial<ParseResult>
): ParseResult {
  return {
    status: "error",
    delimiter: null,
    headers: [],
    totalRows: 0,
    needsStandardColumnSelection: false,
    detectedStandardColumnIndex: null,
    detectedStreamColumnIndex: null,
    detectedBoardColumnIndex: null,
    detectedMediumColumnIndex: null,
    yearMappings: [],
    detectedYears: [],
    outputYears: [],
    missingYears: [],
    yearsReorderedFromNewest: false,
    detectedBoards: [],
    detectedMediums: [],
    detectedStreams: [],
    unrecognizedBoards: [],
    unrecognizedMediums: [],
    mappingRows: [],
    ambiguousStreamRows: [],
    duplicateStandardConflicts: [],
    standards: [],
    rows: [],
    duplicateYearWarnings: [],
    yearConflicts: [],
    warnings: [],
    rowErrors: [],
    blockingErrors: [{ message }],
    ...extra,
  };
}

/**
 * Normalizes flexible year headers like:
 * "2017-18", "2017-2018", "2017/18", "2017/2018", "2017_18", "AY 2017-18", "2017 - 18"
 */
export function normalizeYearHeader(
  rawHeader: string
): { canonicalYear: string; startYear: number } | null {
  const cleaned = rawHeader
    .replace(/\u00a0/g, " ")
    .trim()
    .replace(/^(?:a\.?\s*y\.?|f\.?\s*y\.?|academic\s+year|year|session)\s*[:\-]?\s*/i, "")
    .replace(/\s*\([^)]*\)\s*$/g, "")
    .trim();

  const match = cleaned.match(/^(\d{4})\s*[-/_–—]\s*(\d{2}|\d{4})$/);
  if (!match) return null;

  const startYear = Number(match[1]);
  const endToken = match[2]!;
  if (!Number.isInteger(startYear) || startYear < 1990 || startYear > 2100) {
    return null;
  }

  const expectedEndFull = startYear + 1;
  const expectedEndShort = expectedEndFull % 100;
  const parsedEnd = Number(endToken);

  if (endToken.length === 4 && parsedEnd !== expectedEndFull) {
    return null;
  }
  if (endToken.length === 2 && parsedEnd !== expectedEndShort) {
    return null;
  }

  return {
    canonicalYear: formatCanonicalYear(startYear),
    startYear,
  };
}

/**
 * Auto-detects comma, tab, or semicolon delimiter from the first few non-empty lines.
 */
export function detectDelimiter(text: string): CsvDelimiter {
  const sampleLines = text
    .split(/\r\n|\n|\r/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0)
    .slice(0, 5);

  const candidates: CsvDelimiter[] = ["\t", ";", ","];
  let bestDelimiter: CsvDelimiter = ",";
  let bestScore = -1;

  for (const delim of candidates) {
    const counts: number[] = [];
    for (const line of sampleLines) {
      let inQuotes = false;
      let count = 0;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQuotes && line[i + 1] === '"') {
            i++;
          } else {
            inQuotes = !inQuotes;
          }
        } else if (ch === delim && !inQuotes) {
          count++;
        }
      }
      counts.push(count);
    }

    const total = counts.reduce((sum, c) => sum + c, 0);
    if (total === 0) continue;

    const min = Math.min(...counts);
    const consistencyBonus = min > 0 ? 10 : 0;
    const score = total + consistencyBonus;
    if (score > bestScore) {
      bestScore = score;
      bestDelimiter = delim;
    }
  }

  return bestDelimiter;
}

/**
 * Parses CSV/TSV/semicolon-separated text into rows preserving original 1-indexed line numbers.
 */
export function parseDelimitedText(
  rawText: string,
  delimiter: CsvDelimiter
): Array<{ rowNumber: number; cells: string[] }> {
  const text = rawText.replace(/^\uFEFF/, "");
  const rows: Array<{ rowNumber: number; cells: string[] }> = [];

  let currentRow: string[] = [];
  let currentField = "";
  let inQuotes = false;
  let lineNumber = 1;
  let rowStartLine = 1;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const next = text[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          currentField += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        if (ch === "\n") lineNumber++;
        currentField += ch;
      }
      continue;
    }

    if (ch === '"' && currentField.trim() === "") {
      inQuotes = true;
      currentField = "";
    } else if (ch === delimiter) {
      currentRow.push(currentField);
      currentField = "";
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && next === "\n") {
        i++;
      }
      currentRow.push(currentField);
      rows.push({ rowNumber: rowStartLine, cells: currentRow });
      currentRow = [];
      currentField = "";
      lineNumber++;
      rowStartLine = lineNumber;
    } else {
      currentField += ch;
    }
  }

  if (currentField !== "" || currentRow.length > 0) {
    currentRow.push(currentField);
    rows.push({ rowNumber: rowStartLine, cells: currentRow });
  }

  return rows;
}

/**
 * Parses a fee cell strictly:
 * - Null markers map to null
 * - Currency symbols (₹, Rs., INR), commas, and spaces are stripped
 * - Non-numeric text (like "approx 60000") is rejected instead of coerced
 */
export function parseFeeCellValue(
  rawValue: string
): { ok: true; value: number | null } | { ok: false; error: string } {
  const normalized = rawValue.replace(/\u00a0/g, " ").trim();
  const lower = normalized.toLowerCase();

  if (NULL_MARKERS.has(lower)) {
    return { ok: true, value: null };
  }

  const stripped = normalized
    .replace(/₹/g, "")
    .replace(/\b(?:inr|rs\.?)\b/gi, "")
    .replace(/[,\s]/g, "")
    .trim();

  if (NULL_MARKERS.has(stripped.toLowerCase())) {
    return { ok: true, value: null };
  }

  if (!/^\d+(?:\.\d+)?$/.test(stripped)) {
    return {
      ok: false,
      error: `Invalid fee value "${normalized}". Use a number or a null marker (e.g. -, NA, TBD).`,
    };
  }

  const parsed = Number(stripped);
  if (!Number.isFinite(parsed) || parsed < 0 || parsed > 100_000_000) {
    return {
      ok: false,
      error: `Fee value "${normalized}" is out of valid range.`,
    };
  }

  return { ok: true, value: parsed };
}

function extractEmbeddedStream(raw: string): {
  cleanedText: string;
  stream: string | null;
} {
  const working = raw.trim();

  const parenMatch = working.match(/\(([^)]+)\)/);
  if (parenMatch) {
    const inside = parenMatch[1]!.trim();
    for (const kw of STREAM_KEYWORDS) {
      if (kw.pattern.test(inside)) {
        return {
          cleanedText: working.replace(parenMatch[0], " ").replace(/\s+/g, " ").trim(),
          stream: kw.canonical,
        };
      }
    }
  }

  for (const kw of STREAM_KEYWORDS) {
    if (kw.pattern.test(working)) {
      const stripped = working
        .replace(kw.pattern, " ")
        .replace(/^[\s\-–—:/,]+|[\s\-–—:/,]+$/g, "")
        .replace(/\s+/g, " ")
        .trim();
      if (stripped.length > 0) {
        return { cleanedText: stripped, stream: kw.canonical };
      }
    }
  }

  return { cleanedText: working, stream: null };
}

export function normalizeStandardName(
  rawStandard: string,
  separateStream?: string | null
): {
  id: string;
  name: string;
  baseStandard: string;
  stream: string | null;
  order: number;
} {
  const { cleanedText, stream: embeddedStream } = extractEmbeddedStream(rawStandard);
  const separateClean =
    separateStream && !NULL_MARKERS.has(separateStream.trim().toLowerCase())
      ? titleCaseStream(separateStream)
      : null;

  const stream = embeddedStream ?? separateClean ?? null;
  const compact = cleanedText
    .replace(/\u00a0/g, " ")
    .replace(/[()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  const lower = compact.toLowerCase();
  const alphaOnly = lower.replace(/[^a-z0-9]/g, "");

  let baseStandard = compact;
  let baseSlug = slugifyStandardToken(compact) || "standard";
  let baseOrder = 900;

  if (/^(playgroup|playgrp|pg|prenursery)$/.test(alphaOnly)) {
    baseStandard = alphaOnly.includes("nursery") ? "Pre-Nursery" : "Playgroup";
    baseSlug = alphaOnly.includes("nursery") ? "pre-nursery" : "playgroup";
    baseOrder = 10;
  } else if (/^(nursery|nur|nurs)$/.test(alphaOnly)) {
    baseStandard = "Nursery";
    baseSlug = "nursery";
    baseOrder = 20;
  } else if (/^(jrkg|juniorkg|lkg|pp1|preprimary1|kg1|k1)$/.test(alphaOnly)) {
    baseStandard = "Jr. KG";
    baseSlug = "jr-kg";
    baseOrder = 30;
  } else if (/^(srkg|seniorkg|ukg|pp2|preprimary2|kg2|k2)$/.test(alphaOnly)) {
    baseStandard = "Sr. KG";
    baseSlug = "sr-kg";
    baseOrder = 40;
  } else if (/^(kg|kindergarten)$/.test(alphaOnly)) {
    baseStandard = "KG";
    baseSlug = "kg";
    baseOrder = 35;
  } else {
    const withoutPrefix = lower
      .replace(/^(?:class|grade|standard|std\.?|level)\s*[-:.]?\s*/i, "")
      .replace(/^(?:the\s+)/i, "")
      .trim();

    let classNumber: number | null = null;

    const numMatch = withoutPrefix.match(/^0?(\d{1,2})(?:st|nd|rd|th)?$/i);
    if (numMatch) {
      const n = Number(numMatch[1]);
      if (n >= 1 && n <= 12) classNumber = n;
    }

    if (classNumber === null && withoutPrefix in ROMAN_MAP) {
      classNumber = ROMAN_MAP[withoutPrefix]!;
    }

    if (classNumber === null && withoutPrefix in WORD_MAP) {
      classNumber = WORD_MAP[withoutPrefix]!;
    }

    if (classNumber !== null) {
      baseStandard = `Class ${classNumber}`;
      baseSlug = `class-${classNumber}`;
      baseOrder = 100 + classNumber * 10;
    }
  }

  const streamSlug = stream ? slugifyStandardToken(stream) : "";
  const streamRank = stream
    ? STREAM_ORDER_RANK[stream.toLowerCase()] ?? 9
    : 0;

  return {
    id: streamSlug ? `${baseSlug}-${streamSlug}` : baseSlug,
    name: stream ? `${baseStandard} (${stream})` : baseStandard,
    baseStandard,
    stream,
    order: baseOrder + streamRank,
  };
}

function normalizeBoardValue(raw: string): FeeSchedule["board"] | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  for (const board of FEE_BOARD_OPTIONS) {
    if (board.toLowerCase() === cleaned) return board;
  }
  return null;
}

function normalizeMediumValue(raw: string): FeeSchedule["medium"] | null {
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  for (const medium of FEE_MEDIUM_OPTIONS) {
    if (medium.toLowerCase() === cleaned) return medium;
  }
  return null;
}

function formatRowListMessage(rowNumbers: number[], name: string): string {
  if (rowNumbers.length === 2) {
    return `Rows ${rowNumbers[0]} and ${rowNumbers[1]} both map to ${name}. Choose a different mapping or merge.`;
  }
  return `Rows ${rowNumbers.join(", ")} all map to ${name}. Choose a different mapping or merge.`;
}

/**
 * Core parser operating on raw rows (with original 1-indexed line numbers).
 * Supports interactive year overrides, standard mapping overrides,
 * ambiguous Class 11/12 stream prompts, and explicit duplicate merging.
 */
export function parseFeeMatrixRows(
  rawRows: Array<{ rowNumber: number; cells: string[] }>,
  delimiter: CsvDelimiter | null,
  options: ParseOptions = {}
): ParseResult {
  const nonEmptyRows = rawRows.filter((row) =>
    row.cells.some((cell) => cell.replace(/\u00a0/g, " ").trim() !== "")
  );

  if (nonEmptyRows.length === 0) {
    return emptyErrorResult(
      "The CSV is empty. Paste or upload data with a header row and at least one standard row.",
      { delimiter }
    );
  }

  let maxUsedCol = 0;
  for (const row of nonEmptyRows) {
    for (let i = row.cells.length - 1; i >= 0; i--) {
      if (row.cells[i]!.replace(/\u00a0/g, " ").trim() !== "") {
        if (i + 1 > maxUsedCol) maxUsedCol = i + 1;
        break;
      }
    }
  }

  if (maxUsedCol === 0) {
    return emptyErrorResult("The CSV contains no readable columns.", { delimiter });
  }

  const headerRow = nonEmptyRows[0]!;
  const headers = Array.from({ length: maxUsedCol }, (_, i) =>
    (headerRow.cells[i] ?? "").replace(/\u00a0/g, " ").trim()
  );

  const dataRows = nonEmptyRows.slice(1).map((row) => ({
    rowNumber: row.rowNumber,
    cells: Array.from({ length: maxUsedCol }, (_, i) =>
      (row.cells[i] ?? "").replace(/\u00a0/g, " ").trim()
    ),
  }));

  if (dataRows.length === 0) {
    return emptyErrorResult(
      "The CSV has only a header row and no data rows. Add at least one standard row.",
      { delimiter, headers }
    );
  }

  const yearOverrides = options.yearOverrides ?? {};
  const standardOverrides = options.standardOverrides ?? {};
  const streamResolutions = options.streamResolutions ?? {};
  const mergedStandardIds = new Set(options.mergedStandardIds ?? []);

  // Detect year columns & special columns
  const detectedYearMappings: YearColumnMapping[] = [];
  let detectedStandardColumnIndex: number | null = null;
  let detectedStreamColumnIndex: number | null = null;
  let detectedBoardColumnIndex: number | null = null;
  let detectedMediumColumnIndex: number | null = null;

  for (let i = 0; i < headers.length; i++) {
    const header = headers[i]!;
    if (!header) continue;

    const yearMatch = normalizeYearHeader(header);
    if (yearMatch) {
      const overrideVal = yearOverrides[i];
      const ignored = overrideVal === "ignore";
      const overridden = overrideVal !== undefined && overrideVal !== yearMatch.canonicalYear;
      const effectiveCanonical = ignored
        ? ""
        : overrideVal && /^\d{4}-\d{2}$/.test(overrideVal)
          ? overrideVal
          : yearMatch.canonicalYear;
      const effectiveStartYear = ignored
        ? null
        : Number(effectiveCanonical.slice(0, 4));

      detectedYearMappings.push({
        sourceIndex: i,
        sourceHeader: header,
        autoCanonicalYear: yearMatch.canonicalYear,
        canonicalYear: effectiveCanonical,
        startYear: effectiveStartYear,
        ignored,
        overridden,
        directionLabel: ignored ? "ignored" : "middle",
      });
      continue;
    }

    const key = cleanHeaderKey(header);
    if (detectedStandardColumnIndex === null && STANDARD_HEADER_ALIASES.has(key)) {
      detectedStandardColumnIndex = i;
    } else if (detectedStreamColumnIndex === null && STREAM_HEADER_ALIASES.has(key)) {
      detectedStreamColumnIndex = i;
    } else if (detectedBoardColumnIndex === null && BOARD_HEADER_ALIASES.has(key)) {
      detectedBoardColumnIndex = i;
    } else if (detectedMediumColumnIndex === null && MEDIUM_HEADER_ALIASES.has(key)) {
      detectedMediumColumnIndex = i;
    }
  }

  const blockingErrors: ParseIssue[] = [];
  const warnings: string[] = [];
  const rowErrors: ParseIssue[] = [];

  if (detectedYearMappings.length === 0) {
    return emptyErrorResult(
      "Could not find any year column. Header must include at least one column like 2017-18 or 2017-2018.",
      { delimiter, headers, totalRows: dataRows.length }
    );
  }

  const activeYearMappings = detectedYearMappings.filter(
    (m) => !m.ignored && m.startYear !== null
  );

  if (activeYearMappings.length === 0) {
    blockingErrors.push({
      message: "All year columns are ignored. Map at least one academic year column.",
    });
  }

  const sourceOrderYears = activeYearMappings.map((y) => y.startYear!);
  const yearsReorderedFromNewest =
    sourceOrderYears.length >= 2 &&
    sourceOrderYears[0]! > sourceOrderYears[sourceOrderYears.length - 1]!;

  if (yearsReorderedFromNewest) {
    warnings.push(
      "Year columns were ordered newest-first and automatically reordered to oldest-first."
    );
  }

  // Group duplicate year columns mapping to the same canonical year
  const byCanonicalYear = new Map<
    string,
    { startYear: number; mappings: YearColumnMapping[] }
  >();
  for (const mapping of activeYearMappings) {
    const existing = byCanonicalYear.get(mapping.canonicalYear);
    if (existing) {
      existing.mappings.push(mapping);
    } else {
      byCanonicalYear.set(mapping.canonicalYear, {
        startYear: mapping.startYear!,
        mappings: [mapping],
      });
    }
  }

  const duplicateYearWarnings: DuplicateYearWarning[] = [];
  for (const [canonicalYear, group] of byCanonicalYear.entries()) {
    if (group.mappings.length > 1) {
      duplicateYearWarnings.push({
        canonicalYear,
        headers: group.mappings.map((m) => m.sourceHeader),
        message: `Two columns mapped to ${canonicalYear}; values merged, conflicts flagged.`,
      });
    }
  }

  const sortedYearEntries = Array.from(byCanonicalYear.entries()).sort(
    (a, b) => a[1].startYear - b[1].startYear
  );
  const detectedYears = sortedYearEntries.map(([year]) => year);

  // Assign direction labels ("oldest", "middle", "newest", "single", "ignored")
  const minStartYear = sortedYearEntries[0]?.[1].startYear ?? null;
  const maxStartYear =
    sortedYearEntries[sortedYearEntries.length - 1]?.[1].startYear ?? null;

  const yearMappings: YearColumnMapping[] = detectedYearMappings.map((m) => {
    if (m.ignored || m.startYear === null) {
      return { ...m, directionLabel: "ignored" };
    }
    if (minStartYear === maxStartYear) {
      return { ...m, directionLabel: "single" };
    }
    if (m.startYear === minStartYear) {
      return { ...m, directionLabel: "oldest" };
    }
    if (m.startYear === maxStartYear) {
      return { ...m, directionLabel: "newest" };
    }
    return { ...m, directionLabel: "middle" };
  });

  // Detect gaps between oldest and newest canonical year
  const missingYears: string[] = [];
  if (sortedYearEntries.length >= 2 && minStartYear !== null && maxStartYear !== null) {
    const present = new Set(sortedYearEntries.map(([, v]) => v.startYear));
    for (let y = minStartYear + 1; y < maxStartYear; y++) {
      if (!present.has(y)) {
        missingYears.push(formatCanonicalYear(y));
      }
    }
  }

  const gapStrategy: YearGapStrategy = options.gapStrategy ?? "ask";
  let outputYears: string[] = [...detectedYears];
  if (
    missingYears.length > 0 &&
    gapStrategy === "insert" &&
    minStartYear !== null &&
    maxStartYear !== null
  ) {
    outputYears = [];
    for (let y = minStartYear; y <= maxStartYear; y++) {
      outputYears.push(formatCanonicalYear(y));
    }
  }

  if (outputYears.length > MAX_SCHEDULE_YEARS) {
    blockingErrors.push({
      message: `Schedule exceeds the maximum of ${MAX_SCHEDULE_YEARS} academic years (found ${outputYears.length}).`,
    });
  }

  // Resolve standard column index (never guess!)
  const resolvedStandardColumnIndex =
    typeof options.standardColumnIndex === "number" &&
    options.standardColumnIndex >= 0 &&
    options.standardColumnIndex < headers.length
      ? options.standardColumnIndex
      : detectedStandardColumnIndex;

  if (resolvedStandardColumnIndex === null) {
    return {
      status: "needs_input",
      delimiter,
      headers,
      totalRows: dataRows.length,
      needsStandardColumnSelection: true,
      detectedStandardColumnIndex: null,
      detectedStreamColumnIndex,
      detectedBoardColumnIndex,
      detectedMediumColumnIndex,
      yearMappings,
      detectedYears,
      outputYears,
      missingYears,
      yearsReorderedFromNewest,
      detectedBoards: [],
      detectedMediums: [],
      detectedStreams: [],
      unrecognizedBoards: [],
      unrecognizedMediums: [],
      mappingRows: [],
      ambiguousStreamRows: [],
      duplicateStandardConflicts: [],
      standards: [],
      rows: [],
      duplicateYearWarnings,
      yearConflicts: [],
      warnings,
      rowErrors: [],
      blockingErrors,
    };
  }

  // Parse data rows (keeping ALL rows in mappingRows so admin can edit/resolve conflicts)
  const yearConflicts: YearConflict[] = [];
  const mappingRows: ParsedStandardRow[] = [];
  const boardSet = new Set<FeeSchedule["board"]>();
  const mediumSet = new Set<FeeSchedule["medium"]>();
  const unrecognizedBoardSet = new Set<string>();
  const unrecognizedMediumSet = new Set<string>();
  const streamSet = new Set<string>();

  for (const row of dataRows) {
    const rawStandard = row.cells[resolvedStandardColumnIndex] ?? "";
    if (!rawStandard) {
      rowErrors.push({
        rowNumber: row.rowNumber,
        message: `Row ${row.rowNumber}: Missing standard name.`,
      });
      continue;
    }

    const rawStream =
      detectedStreamColumnIndex !== null ? row.cells[detectedStreamColumnIndex] ?? "" : null;
    const autoNormalized = normalizeStandardName(rawStandard, rawStream);
    const override = standardOverrides[row.rowNumber];
    const streamResolution = streamResolutions[row.rowNumber];

    let finalId = autoNormalized.id;
    let finalName = autoNormalized.name;
    let finalBase = autoNormalized.baseStandard;
    let finalStream = autoNormalized.stream;
    let finalOrder = autoNormalized.order;
    let overridden = false;
    let isCustom = false;

    if (override) {
      finalId = override.id;
      finalName = override.name;
      finalBase = override.baseStandard;
      finalStream = override.stream;
      finalOrder = override.order ?? autoNormalized.order;
      overridden = true;
      isCustom = override.mode === "custom";
    } else if (
      (autoNormalized.baseStandard === "Class 11" ||
        autoNormalized.baseStandard === "Class 12") &&
      !autoNormalized.stream &&
      streamResolution
    ) {
      if (streamResolution === "None") {
        finalStream = null;
        finalName = autoNormalized.baseStandard;
        finalId = slugifyStandardToken(autoNormalized.baseStandard);
      } else {
        finalStream = streamResolution;
        finalName = `${autoNormalized.baseStandard} (${streamResolution})`;
        finalId = `${slugifyStandardToken(autoNormalized.baseStandard)}-${streamResolution.toLowerCase()}`;
        finalOrder =
          autoNormalized.order +
          (STREAM_ORDER_RANK[streamResolution.toLowerCase()] ?? 9);
      }
      overridden = true;
    }

    const needsStreamChoice =
      !override &&
      !streamResolution &&
      (finalBase === "Class 11" || finalBase === "Class 12") &&
      !finalStream;

    if (finalStream) {
      streamSet.add(finalStream);
    }

    // Track Board / Medium override columns
    let boardValue: string | null = null;
    if (detectedBoardColumnIndex !== null) {
      const rawBoard = row.cells[detectedBoardColumnIndex] ?? "";
      if (rawBoard) {
        boardValue = rawBoard;
        const b = normalizeBoardValue(rawBoard);
        if (b) boardSet.add(b);
        else unrecognizedBoardSet.add(rawBoard);
      }
    }

    let mediumValue: string | null = null;
    if (detectedMediumColumnIndex !== null) {
      const rawMedium = row.cells[detectedMediumColumnIndex] ?? "";
      if (rawMedium) {
        mediumValue = rawMedium;
        const m = normalizeMediumValue(rawMedium);
        if (m) mediumSet.add(m);
        else unrecognizedMediumSet.add(rawMedium);
      }
    }

    // Parse fees aligned to outputYears (oldest-first)
    const feesByYear = new Map<string, number | null>();
    let firstRowError: string | undefined;

    for (const [canonicalYear, group] of sortedYearEntries) {
      const nonNullValues: number[] = [];

      for (const mapping of group.mappings) {
        const rawCell = row.cells[mapping.sourceIndex] ?? "";
        const cellResult = parseFeeCellValue(rawCell);
        if (!cellResult.ok) {
          const msg = `Row ${row.rowNumber} (${finalName}, ${canonicalYear}): ${cellResult.error}`;
          rowErrors.push({ rowNumber: row.rowNumber, message: msg });
          if (!firstRowError) firstRowError = msg;
        } else if (cellResult.value !== null) {
          nonNullValues.push(cellResult.value);
        }
      }

      if (nonNullValues.length === 0) {
        feesByYear.set(canonicalYear, null);
      } else {
        const distinct = Array.from(new Set(nonNullValues));
        if (distinct.length > 1) {
          yearConflicts.push({
            rowNumber: row.rowNumber,
            standardName: finalName,
            canonicalYear,
            values: distinct,
          });
        }
        feesByYear.set(canonicalYear, nonNullValues[0]!);
      }
    }

    const alignedFees = outputYears.map((year) =>
      feesByYear.has(year) ? feesByYear.get(year)! : null
    );

    mappingRows.push({
      rowNumber: row.rowNumber,
      rawStandard,
      id: finalId,
      name: finalName,
      baseStandard: finalBase,
      stream: finalStream,
      order: finalOrder,
      fees: alignedFees,
      boardValue,
      mediumValue,
      autoName: autoNormalized.name,
      overridden,
      isCustom,
      needsStreamChoice,
      isDuplicate: false,
      rowError: firstRowError,
    });
  }

  // Group by final canonical id to detect duplicates (same base + same stream)
  const groupedById = new Map<string, ParsedStandardRow[]>();
  for (const row of mappingRows) {
    if (row.rowError) continue;
    const list = groupedById.get(row.id);
    if (list) list.push(row);
    else groupedById.set(row.id, [row]);
  }

  const duplicateStandardConflicts: DuplicateStandardConflict[] = [];
  const mergedRows: ParsedStandardRow[] = [];

  for (const [canonicalId, group] of groupedById.entries()) {
    if (group.length > 1) {
      if (mergedStandardIds.has(canonicalId)) {
        // Admin explicitly chose to merge these rows
        const baseRow = group[0]!;
        const mergedFees = outputYears.map((year, idx) => {
          const nonNulls = group
            .map((r) => r.fees[idx] ?? null)
            .filter((v): v is number => v !== null);
          if (nonNulls.length === 0) return null;
          const distinct = Array.from(new Set(nonNulls));
          if (distinct.length > 1) {
            yearConflicts.push({
              rowNumber: baseRow.rowNumber,
              standardName: baseRow.name,
              canonicalYear: year,
              values: distinct,
            });
          }
          return nonNulls[0]!;
        });
        mergedRows.push({
          ...baseRow,
          fees: mergedFees,
          isDuplicate: false,
        });
      } else {
        for (const row of group) {
          row.isDuplicate = true;
        }
        const rowNumbers = group.map((r) => r.rowNumber).sort((a, b) => a - b);
        const msg = formatRowListMessage(rowNumbers, group[0]!.name);
        duplicateStandardConflicts.push({
          canonicalId,
          canonicalName: group[0]!.name,
          rowNumbers,
          message: msg,
        });
        blockingErrors.push({
          rowNumber: rowNumbers[1],
          message: msg,
        });
      }
    } else {
      mergedRows.push(group[0]!);
    }
  }

  const sortedRows = [...mergedRows].sort((a, b) => {
    if (a.order !== b.order) return a.order - b.order;
    return a.name.localeCompare(b.name);
  });

  if (sortedRows.length > MAX_SCHEDULE_STANDARDS) {
    blockingErrors.push({
      message: `Schedule exceeds the maximum of ${MAX_SCHEDULE_STANDARDS} standards (found ${sortedRows.length}).`,
    });
  }

  const standards: StandardFee[] = sortedRows.map((row, idx) => ({
    id: row.id,
    name: row.name,
    baseStandard: row.baseStandard,
    stream: row.stream,
    order: idx,
    fees: row.fees,
  }));

  if (standards.length === 0 && blockingErrors.length === 0 && rowErrors.length === 0) {
    blockingErrors.push({
      message: "No valid standard rows could be imported. Fix the flagged row errors above.",
    });
  }

  const ambiguousStreamRows = mappingRows.filter(
    (row) => !row.rowError && row.needsStreamChoice
  );

  const needsGapChoice = missingYears.length > 0 && gapStrategy === "ask";
  const hasErrors = blockingErrors.length > 0 || rowErrors.length > 0;
  const needsInput = needsGapChoice || ambiguousStreamRows.length > 0;

  return {
    status: hasErrors ? "error" : needsInput ? "needs_input" : "ready",
    delimiter,
    headers,
    totalRows: dataRows.length,
    needsStandardColumnSelection: false,
    detectedStandardColumnIndex,
    detectedStreamColumnIndex,
    detectedBoardColumnIndex,
    detectedMediumColumnIndex,
    yearMappings,
    detectedYears,
    outputYears,
    missingYears,
    yearsReorderedFromNewest,
    detectedBoards: Array.from(boardSet),
    detectedMediums: Array.from(mediumSet),
    detectedStreams: Array.from(streamSet),
    unrecognizedBoards: Array.from(unrecognizedBoardSet),
    unrecognizedMediums: Array.from(unrecognizedMediumSet),
    mappingRows,
    ambiguousStreamRows,
    duplicateStandardConflicts,
    standards,
    rows: sortedRows,
    duplicateYearWarnings,
    yearConflicts,
    warnings,
    rowErrors,
    blockingErrors,
  };
}

export function parseFeeCsvText(
  rawText: string,
  options: ParseOptions = {}
): ParseResult {
  if (!rawText || !rawText.replace(/\uFEFF/g, "").trim()) {
    return emptyErrorResult(
      "The CSV is empty. Paste CSV/TSV rows or upload a spreadsheet file."
    );
  }
  const delimiter = detectDelimiter(rawText);
  const rawRows = parseDelimitedText(rawText, delimiter);
  return parseFeeMatrixRows(rawRows, delimiter, options);
}
