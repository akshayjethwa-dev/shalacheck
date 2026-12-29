// src/lib/fees/reimport.ts
import { buildStandardMatchKey } from "../fee-engine/aliases";
import {
  MAX_SCHEDULE_STANDARDS,
  MAX_SCHEDULE_YEARS,
} from "../schemas/fee-schedule";
import type { FeeSchedule, StandardFee } from "@/types";

export interface ReplaceImpact {
  removedYears: string[];
  addedYears: string[];
  removedStandards: Array<{ id: string; name: string }>;
  addedStandards: Array<{ id: string; name: string }>;
  warnings: string[];
}

export interface MergeConflictCell {
  /** Key: `${targetStandardId}::${year}` */
  key: string;
  standardId: string;
  standardName: string;
  year: string;
  existingValue: number;
  csvValue: number;
}

export type MergeConflictChoice = "existing" | "csv";

export interface MergePlan {
  mergedYears: string[];
  addedYears: string[];
  keptScheduleYears: string[];
  matchedStandardsCount: number;
  addedStandards: StandardFee[];
  updatedNonConflictCount: number;
  conflicts: MergeConflictCell[];
  /** Internal aligned rows before conflict resolution is applied. */
  alignedRows: Array<{
    standard: StandardFee;
    isNew: boolean;
    cells: Array<{
      year: string;
      existingValue: number | null;
      csvValue: number | null;
      conflictKey: string | null;
    }>;
  }>;
  boundsError: string | null;
}

function yearStartNumber(canonicalYear: string): number {
  const num = Number(canonicalYear.slice(0, 4));
  return Number.isInteger(num) ? num : 9999;
}

function formatYearRangeText(years: string[]): string {
  if (years.length === 0) return "";
  const sorted = [...years].sort((a, b) => yearStartNumber(a) - yearStartNumber(b));
  if (sorted.length === 1) return sorted[0]!;
  return `${sorted[0]} through ${sorted[sorted.length - 1]}`;
}

export function computeReplaceImpact(
  existing: Pick<FeeSchedule, "years" | "standards">,
  csvYears: string[],
  csvStandards: StandardFee[]
): ReplaceImpact {
  const nextYearSet = new Set(csvYears);
  const prevYearSet = new Set(existing.years);

  const removedYears = existing.years.filter((y) => !nextYearSet.has(y));
  const addedYears = csvYears.filter((y) => !prevYearSet.has(y));

  const nextStdKeys = new Set(
    csvStandards.map((s) => buildStandardMatchKey(s.baseStandard || s.name, s.stream))
  );
  const prevStdKeys = new Set(
    existing.standards.map((s) =>
      buildStandardMatchKey(s.baseStandard || s.name, s.stream)
    )
  );

  const removedStandards = existing.standards
    .filter(
      (s) => !nextStdKeys.has(buildStandardMatchKey(s.baseStandard || s.name, s.stream))
    )
    .map((s) => ({ id: s.id, name: s.name }));

  const addedStandards = csvStandards
    .filter(
      (s) => !prevStdKeys.has(buildStandardMatchKey(s.baseStandard || s.name, s.stream))
    )
    .map((s) => ({ id: s.id, name: s.name }));

  const warnings: string[] = [];

  if (removedYears.length > 0) {
    warnings.push(
      `This will remove ${removedYears.length} year column${
        removedYears.length === 1 ? "" : "s"
      } (${formatYearRangeText(
        removedYears
      )}). Parent reports referencing those years will be unlinked.`
    );
  }

  if (removedStandards.length > 0) {
    warnings.push(
      `This will remove ${removedStandards.length} standard${
        removedStandards.length === 1 ? "" : "s"
      } (${removedStandards
        .map((s) => s.name)
        .join(", ")}). Parent reports referencing those standards will be unlinked.`
    );
  }

  return {
    removedYears,
    addedYears,
    removedStandards,
    addedStandards,
    warnings,
  };
}

export function computeMergePlan(
  existing: Pick<FeeSchedule, "years" | "standards">,
  csvYears: string[],
  csvStandards: StandardFee[]
): MergePlan {
  // Union of years sorted chronologically (oldest-first)
  const yearSet = new Set([...existing.years, ...csvYears]);
  const mergedYears = Array.from(yearSet).sort(
    (a, b) => yearStartNumber(a) - yearStartNumber(b)
  );

  const existingYearIndex = new Map<string, number>();
  existing.years.forEach((y, idx) => existingYearIndex.set(y, idx));

  const csvYearIndex = new Map<string, number>();
  csvYears.forEach((y, idx) => csvYearIndex.set(y, idx));

  const addedYears = mergedYears.filter((y) => !existingYearIndex.has(y));
  const keptScheduleYears = existing.years.filter((y) => !csvYearIndex.has(y));

  // Index existing standards by canonical alias match key AND id
  const existingById = new Map<string, StandardFee>();
  const existingByMatchKey = new Map<string, StandardFee>();
  for (const std of existing.standards) {
    existingById.set(std.id, std);
    existingByMatchKey.set(
      buildStandardMatchKey(std.baseStandard || std.name, std.stream),
      std
    );
    existingByMatchKey.set(buildStandardMatchKey(std.name, std.stream), std);
  }

  // Match incoming CSV standards to existing ones (case/whitespace/alias insensitive)
  const csvByExistingId = new Map<string, StandardFee>();
  const addedStandards: StandardFee[] = [];

  for (const csvStd of csvStandards) {
    const match =
      existingById.get(csvStd.id) ??
      existingByMatchKey.get(
        buildStandardMatchKey(csvStd.baseStandard || csvStd.name, csvStd.stream)
      ) ??
      existingByMatchKey.get(buildStandardMatchKey(csvStd.name, csvStd.stream));

    if (match) {
      csvByExistingId.set(match.id, csvStd);
    } else {
      addedStandards.push(csvStd);
    }
  }

  const orderedExisting = [...existing.standards].sort((a, b) => a.order - b.order);
  const alignedRows: MergePlan["alignedRows"] = [];
  const conflicts: MergeConflictCell[] = [];
  let updatedNonConflictCount = 0;

  for (const std of orderedExisting) {
    const incoming = csvByExistingId.get(std.id);
    const cells = mergedYears.map((year) => {
      const exCol = existingYearIndex.get(year);
      const existingValue =
        exCol !== undefined ? (std.fees[exCol] ?? null) : null;

      const csvCol = incoming ? csvYearIndex.get(year) : undefined;
      const csvValue =
        incoming && csvCol !== undefined ? (incoming.fees[csvCol] ?? null) : null;

      let conflictKey: string | null = null;
      if (existingValue !== null && csvValue !== null && existingValue !== csvValue) {
        conflictKey = `${std.id}::${year}`;
        conflicts.push({
          key: conflictKey,
          standardId: std.id,
          standardName: std.name,
          year,
          existingValue,
          csvValue,
        });
      } else if (existingValue === null && csvValue !== null) {
        updatedNonConflictCount += 1;
      }

      return { year, existingValue, csvValue, conflictKey };
    });

    alignedRows.push({
      standard: std,
      isNew: false,
      cells,
    });
  }

  for (const csvStd of addedStandards) {
    const cells = mergedYears.map((year) => {
      const csvCol = csvYearIndex.get(year);
      const csvValue =
        csvCol !== undefined ? (csvStd.fees[csvCol] ?? null) : null;
      if (csvValue !== null) {
        updatedNonConflictCount += 1;
      }
      return { year, existingValue: null, csvValue, conflictKey: null };
    });

    alignedRows.push({
      standard: csvStd,
      isNew: true,
      cells,
    });
  }

  let boundsError: string | null = null;
  if (mergedYears.length > MAX_SCHEDULE_YEARS) {
    boundsError = `Merging would create ${mergedYears.length} academic years, which exceeds the maximum of ${MAX_SCHEDULE_YEARS}.`;
  } else if (alignedRows.length > MAX_SCHEDULE_STANDARDS) {
    boundsError = `Merging would create ${alignedRows.length} standards, which exceeds the maximum of ${MAX_SCHEDULE_STANDARDS}.`;
  }

  return {
    mergedYears,
    addedYears,
    keptScheduleYears,
    matchedStandardsCount: csvByExistingId.size,
    addedStandards,
    updatedNonConflictCount,
    conflicts,
    alignedRows,
    boundsError,
  };
}

export function buildMergedSchedule(
  plan: MergePlan,
  conflictChoices: Record<string, MergeConflictChoice>
): { years: string[]; standards: StandardFee[] } {
  const standards: StandardFee[] = plan.alignedRows.map((row, idx) => ({
    ...row.standard,
    order: idx,
    fees: row.cells.map((cell) => {
      if (cell.conflictKey) {
        const choice = conflictChoices[cell.conflictKey] ?? "existing";
        return choice === "csv" ? cell.csvValue : cell.existingValue;
      }
      // Update only where CSV has non-null; keep existing where CSV has null
      if (cell.csvValue !== null) return cell.csvValue;
      return cell.existingValue;
    }),
  }));

  return {
    years: plan.mergedYears,
    standards,
  };
}
