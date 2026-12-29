import type { StandardFee } from "@/types";

export interface FeeGroup {
  key: string;
  /** Latest-year fee value shared by every standard in this group. */
  value: number;
  /** Effective academic year (canonical YYYY-YY) used for this group. */
  year: string;
  standards: StandardFee[];
  /** Formatted label e.g. "Class 2–8 (7 standards) — ₹74,529 (2026-27)". */
  label: string;
  /** Concise short label of the covered standards e.g. "Class 2–8". */
  standardsLabel: string;
  /** Historical consistency note shown beneath the group label. */
  historyNote: string;
  /** True when standards in this group match another group on latest value but differ in history. */
  splitByHistory: boolean;
  /** True when 2+ standards share identical values across all recorded years. */
  identicalHistory: boolean;
}

export interface PendingStandardEntry {
  standard: StandardFee;
  lastKnownValue: number | null;
  lastKnownYear: string | null;
}

export interface FeeGroupingResult {
  status: "empty" | "single" | "no_values" | "grouped";
  /** Last year declared in schedule.years[] (null if years is empty). */
  declaredLatestYear: string | null;
  /** Year actually used for grouping (falls back if declared latest is all-null). */
  effectiveYear: string | null;
  effectiveYearIndex: number;
  /** True when declared latest year was null for all standards and we fell back. */
  usedFallback: boolean;
  /** Single standard entry when status === "single". */
  singleStandard: {
    standard: StandardFee;
    value: number | null;
    year: string | null;
    notYetApprovedFor: string | null;
  } | null;
  /** Approved fee groups for effectiveYear. */
  groups: FeeGroup[];
  /** Standards with null at effectiveYearIndex while at least one other standard has a value. */
  pending: PendingStandardEntry[];
  /** Label for the pending bucket e.g. "Not yet approved for 2026-27". */
  pendingLabel: string | null;
}

export function formatInrFee(value: number | null): string {
  if (value === null || value === undefined) return "—";
  const isWhole = Number.isInteger(value);
  return `₹${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: isWhole ? 0 : 2,
  }).format(value)}`;
}

interface ParsedClassToken {
  num: number;
  stream: string | null;
}

function parseClassToken(std: StandardFee): ParsedClassToken | null {
  // Match canonical plain "Class N" or "Class N (Stream)" display names
  const plainMatch = std.name.trim().match(/^Class\s+(\d+)$/i);
  if (plainMatch) {
    return { num: Number(plainMatch[1]), stream: std.stream ?? null };
  }
  const streamMatch = std.name.trim().match(/^Class\s+(\d+)\s*\(([^)]+)\)$/i);
  if (streamMatch) {
    return { num: Number(streamMatch[1]), stream: streamMatch[2]!.trim() };
  }
  return null;
}

/**
 * Formats a list of standards into a concise label, collapsing consecutive
 * Class N entries with matching streams into ranges like "Class 2–8".
 */
export function formatStandardRangeLabel(standards: StandardFee[]): string {
  if (standards.length === 0) return "";
  if (standards.length === 1) return standards[0]!.name;

  // Separate class-numbered standards from non-class standards while preserving order
  const parts: string[] = [];
  let i = 0;

  // Sort a copy by order first so contiguous ranges reflect editor ordering
  const sorted = [...standards].sort((a, b) => a.order - b.order);

  while (i < sorted.length) {
    const current = sorted[i]!;
    const token = parseClassToken(current);

    if (!token) {
      parts.push(current.name);
      i += 1;
      continue;
    }

    // Collect contiguous ascending Class numbers sharing the same stream
    const runStart = token.num;
    let runEnd = token.num;
    let j = i + 1;

    while (j < sorted.length) {
      const nextToken = parseClassToken(sorted[j]!);
      if (
        nextToken &&
        nextToken.stream === token.stream &&
        nextToken.num === runEnd + 1
      ) {
        runEnd = nextToken.num;
        j += 1;
      } else {
        break;
      }
    }

    const streamSuffix = token.stream ? ` (${token.stream})` : "";
    if (runEnd > runStart) {
      parts.push(`Class ${runStart}–${runEnd}${streamSuffix}`);
    } else {
      parts.push(`Class ${runStart}${streamSuffix}`);
    }
    i = j;
  }

  return parts.join(", ");
}

function getHistorySignature(fees: (number | null)[], maxIndex: number): string {
  const parts: string[] = [];
  for (let i = 0; i <= maxIndex; i++) {
    const val = fees[i];
    parts.push(val === null || val === undefined ? "null" : String(val));
  }
  return parts.join("|");
}

function formatHistoryValue(value: number | null): string {
  return value === null || value === undefined ? "no value" : formatInrFee(value);
}

function findFirstDiffNote(
  groupStandards: StandardFee[],
  otherStandards: StandardFee[],
  years: string[],
  maxIndex: number
): string {
  const mine = groupStandards[0]!;
  const theirs = otherStandards[0]!;
  const mineName = formatStandardRangeLabel(groupStandards);
  const theirsName = formatStandardRangeLabel(otherStandards);

  let firstDiffIndex = -1;
  let totalDiffs = 0;

  for (let i = 0; i <= maxIndex; i++) {
    const a = mine.fees[i] ?? null;
    const b = theirs.fees[i] ?? null;
    if (a !== b) {
      if (firstDiffIndex === -1) firstDiffIndex = i;
      totalDiffs += 1;
    }
  }

  if (firstDiffIndex === -1) {
    return "Different historical values";
  }

  const diffYear = years[firstDiffIndex]!;
  const aVal = formatHistoryValue(mine.fees[firstDiffIndex] ?? null);
  const bVal = formatHistoryValue(theirs.fees[firstDiffIndex] ?? null);
  const extra =
    totalDiffs > 1 ? ` (+${totalDiffs - 1} other year${totalDiffs - 1 === 1 ? "" : "s"})` : "";

  return `Different history: ${mineName} had ${aVal} in ${diffYear} vs ${theirsName} ${bVal}${extra}.`;
}

function getLastKnownFee(
  std: StandardFee,
  years: string[],
  beforeIndex: number
): { value: number | null; year: string | null } {
  for (let i = Math.min(beforeIndex, years.length - 1); i >= 0; i--) {
    const val = std.fees[i];
    if (val !== null && val !== undefined) {
      return { value: val, year: years[i] ?? null };
    }
  }
  return { value: null, year: null };
}

/**
 * Pure per-schedule grouping engine.
 * Never mixes standards across schedules.
 */
export function computeScheduleGrouping(
  years: string[],
  standards: StandardFee[]
): FeeGroupingResult {
  const orderedStandards = [...standards].sort((a, b) => a.order - b.order);

  if (orderedStandards.length === 0 || years.length === 0) {
    return {
      status: "empty",
      declaredLatestYear: years[years.length - 1] ?? null,
      effectiveYear: null,
      effectiveYearIndex: -1,
      usedFallback: false,
      singleStandard: null,
      groups: [],
      pending: [],
      pendingLabel: null,
    };
  }

  const declaredLatestIndex = years.length - 1;
  const declaredLatestYear = years[declaredLatestIndex]!;

  // Edge: single standard → no grouping needed
  if (orderedStandards.length === 1) {
    const only = orderedStandards[0]!;
    const latestVal = only.fees[declaredLatestIndex] ?? null;

    if (latestVal !== null) {
      return {
        status: "single",
        declaredLatestYear,
        effectiveYear: declaredLatestYear,
        effectiveYearIndex: declaredLatestIndex,
        usedFallback: false,
        singleStandard: {
          standard: only,
          value: latestVal,
          year: declaredLatestYear,
          notYetApprovedFor: null,
        },
        groups: [],
        pending: [],
        pendingLabel: null,
      };
    }

    const fallback = getLastKnownFee(only, years, declaredLatestIndex - 1);
    return {
      status: "single",
      declaredLatestYear,
      effectiveYear: fallback.year,
      effectiveYearIndex: fallback.year ? years.indexOf(fallback.year) : -1,
      usedFallback: fallback.year !== null,
      singleStandard: {
        standard: only,
        value: fallback.value,
        year: fallback.year,
        notYetApprovedFor: declaredLatestYear,
      },
      groups: [],
      pending: [],
      pendingLabel: null,
    };
  }

  // Find latest year index where at least one standard has a non-null fee
  let effectiveYearIndex = -1;
  for (let col = declaredLatestIndex; col >= 0; col--) {
    const hasAnyValue = orderedStandards.some(
      (std) => std.fees[col] !== null && std.fees[col] !== undefined
    );
    if (hasAnyValue) {
      effectiveYearIndex = col;
      break;
    }
  }

  if (effectiveYearIndex === -1) {
    return {
      status: "no_values",
      declaredLatestYear,
      effectiveYear: null,
      effectiveYearIndex: -1,
      usedFallback: false,
      singleStandard: null,
      groups: [],
      pending: orderedStandards.map((standard) => ({
        standard,
        lastKnownValue: null,
        lastKnownYear: null,
      })),
      pendingLabel: `Not yet approved for ${declaredLatestYear}`,
    };
  }

  const effectiveYear = years[effectiveYearIndex]!;
  const usedFallback = effectiveYearIndex < declaredLatestIndex;

  // Split into approved vs null at effectiveYearIndex
  const approved: StandardFee[] = [];
  const pending: PendingStandardEntry[] = [];

  for (const std of orderedStandards) {
    const val = std.fees[effectiveYearIndex];
    if (val === null || val === undefined) {
      const lastKnown = getLastKnownFee(std, years, effectiveYearIndex - 1);
      pending.push({
        standard: std,
        lastKnownValue: lastKnown.value,
        lastKnownYear: lastKnown.year,
      });
    } else {
      approved.push(std);
    }
  }

  // Bucket approved standards by their effective-year fee value
  const valueBuckets = new Map<number, StandardFee[]>();
  for (const std of approved) {
    const val = std.fees[effectiveYearIndex]!;
    const bucket = valueBuckets.get(val) ?? [];
    bucket.push(std);
    valueBuckets.set(val, bucket);
  }

  const groups: FeeGroup[] = [];

  for (const [value, bucket] of valueBuckets.entries()) {
    // Sub-group by exact historical fee signature across years[0..effectiveYearIndex]
    const historyBuckets = new Map<string, StandardFee[]>();
    for (const std of bucket) {
      const sig = getHistorySignature(std.fees, effectiveYearIndex);
      const sub = historyBuckets.get(sig) ?? [];
      sub.push(std);
      historyBuckets.set(sig, sub);
    }

    const subGroups = Array.from(historyBuckets.entries());
    const hasHistorySplit = subGroups.length > 1;

    subGroups.forEach(([sig, members], subIdx) => {
      const standardsLabel = formatStandardRangeLabel(members);
      const count = members.length;
      const countLabel = `${count} standard${count === 1 ? "" : "s"}`;
      const label = `${standardsLabel} (${countLabel}) — ${formatInrFee(value)} (${effectiveYear})`;

      let historyNote = "";
      let identicalHistory = false;

      if (hasHistorySplit) {
        // Compare against the next subgroup (wrap around for the last subgroup)
        const otherIdx = (subIdx + 1) % subGroups.length;
        const otherMembers = subGroups[otherIdx]![1];
        historyNote = findFirstDiffNote(
          members,
          otherMembers,
          years,
          effectiveYearIndex
        );
      } else if (count >= 2) {
        historyNote = "Identical history";
        identicalHistory = true;
      }

      groups.push({
        key: `${value}::${sig}`,
        value,
        year: effectiveYear,
        standards: members,
        label,
        standardsLabel,
        historyNote,
        splitByHistory: hasHistorySplit,
        identicalHistory,
      });
    });
  }

  // Sort groups by first standard's order so display matches the matrix top-to-bottom
  groups.sort((a, b) => a.standards[0]!.order - b.standards[0]!.order);

  return {
    status: "grouped",
    declaredLatestYear,
    effectiveYear,
    effectiveYearIndex,
    usedFallback,
    singleStandard: null,
    groups,
    pending,
    pendingLabel:
      pending.length > 0 ? `Not yet approved for ${effectiveYear}` : null,
  };
}
