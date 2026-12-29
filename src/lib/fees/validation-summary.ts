import {
  computeScheduleGrouping,
  formatInrFee,
  type FeeGroup,
} from "./grouping";
import type { StandardFee } from "@/types";

export type ValidationWarningKind =
  | "missing_latest_year"
  | "non_monotonic_jump"
  | "all_null_year_column"
  | "split_identical_groups"
  | "single_year_schedule"
  | "very_large_jump";

export type ValidationWarningSeverity = "info" | "warning" | "attention";

export interface JumpAnomaly {
  standardId: string;
  standardName: string;
  fromYear: string;
  toYear: string;
  fromValue: number;
  toValue: number;
  percentIncrease: number;
}

export interface SplitGroupDiffCluster {
  value: number;
  year: string;
  groups: FeeGroup[];
}

export interface ValidationWarning {
  id: string;
  kind: ValidationWarningKind;
  severity: ValidationWarningSeverity;
  title: string;
  summary: string;
  why: string;
  /** Optional canonical footnote appended when admin clicks "Add footnote". */
  suggestedFootnote?: string;
  /** Present for all_null_year_column so admin can remove the blank column. */
  colIndex?: number;
  yearLabel?: string;
  /** Present for split_identical_groups so "View diff" opens a comparison dialog. */
  splitClusters?: SplitGroupDiffCluster[];
  /** Present for jump warnings so admins can inspect exact transitions. */
  jumps?: JumpAnomaly[];
  /** Informational label shown directly when no mutation button applies. */
  infoLabel?: string;
  /** True when this warning encourages verifying with the FRC source. */
  verifySource?: boolean;
}

const JUMP_WARNING_THRESHOLD = 0.25; // >25%
const VERY_LARGE_JUMP_THRESHOLD = 0.5; // >50%

function formatJumpListText(jumps: JumpAnomaly[], suffix: string): string {
  const shown = jumps.slice(0, 3);
  const parts = shown.map(
    (j) =>
      `${j.standardName} (${j.fromYear} → ${j.toYear}, +${j.percentIncrease.toFixed(1)}%)`
  );
  const extra =
    jumps.length > 3 ? ` and ${jumps.length - 3} more` : "";
  return `Fee jump observed for ${parts.join(", ")}${extra}${suffix}`;
}

/**
 * Pure non-blocking validation summary scanner for a single schedule.
 * Never blocks saving or publishing.
 */
export function computeScheduleValidationWarnings(
  years: string[],
  standards: StandardFee[]
): ValidationWarning[] {
  const warnings: ValidationWarning[] = [];
  const orderedStandards = [...standards].sort((a, b) => a.order - b.order);

  // 1. Single-year schedule
  if (years.length === 1) {
    warnings.push({
      id: "single-year-schedule",
      kind: "single_year_schedule",
      severity: "info",
      title: "Single-year schedule",
      summary: `Only ${years[0]} is recorded in this schedule.`,
      infoLabel: "Trend chart will not be available",
      why: "Trend charts and year-over-year fee checks require at least two academic years in the schedule.",
    });
  }

  if (orderedStandards.length === 0 || years.length === 0) {
    return warnings;
  }

  // 2. Missing latest year
  const lastCol = years.length - 1;
  const latestYear = years[lastCol]!;
  const missingLatest = orderedStandards.filter(
    (std) => std.fees[lastCol] === null || std.fees[lastCol] === undefined
  );
  if (missingLatest.length > 0) {
    const names = missingLatest.map((s) => s.name);
    const preview =
      names.length <= 4
        ? names.join(", ")
        : `${names.slice(0, 4).join(", ")} and ${names.length - 4} more`;
    warnings.push({
      id: `missing-latest:${latestYear}`,
      kind: "missing_latest_year",
      severity: "warning",
      title: "Missing latest year",
      summary: `${missingLatest.length} standard${missingLatest.length === 1 ? " has" : "s have"} blank values for ${latestYear}: ${preview}.`,
      why: "Parents expect the latest academic year to show an approved fee or explain why it is blank. Adding a footnote clarifies pending FRC approval.",
      suggestedFootnote: `${latestYear} not yet approved by FRC.`,
    });
  }

  // 3. All-null year columns
  for (let col = 0; col < years.length; col++) {
    const year = years[col]!;
    const allNull = orderedStandards.every(
      (std) => std.fees[col] === null || std.fees[col] === undefined
    );
    if (allNull) {
      warnings.push({
        id: `all-null-year:${year}`,
        kind: "all_null_year_column",
        severity: "warning",
        title: "All-null year column",
        summary: `Column ${year} has no recorded fee values for any standard.`,
        why: "Empty year columns add clutter to the public fee table unless they are intentionally held open for an upcoming approval cycle.",
        colIndex: col,
        yearLabel: year,
        suggestedFootnote:
          col === lastCol
            ? `${year} not yet approved by FRC.`
            : `No fee data recorded for ${year}.`,
      });
    }
  }

  // 4. Consecutive year jumps (>25% vs >50%)
  if (years.length >= 2) {
    const moderateJumps: JumpAnomaly[] = [];
    const veryLargeJumps: JumpAnomaly[] = [];

    for (const std of orderedStandards) {
      for (let col = 1; col < years.length; col++) {
        const prev = std.fees[col - 1];
        const curr = std.fees[col];
        if (
          typeof prev !== "number" ||
          typeof curr !== "number" ||
          !Number.isFinite(prev) ||
          !Number.isFinite(curr) ||
          prev <= 0
        ) {
          continue;
        }
        const ratio = (curr - prev) / prev;
        if (ratio > VERY_LARGE_JUMP_THRESHOLD) {
          veryLargeJumps.push({
            standardId: std.id,
            standardName: std.name,
            fromYear: years[col - 1]!,
            toYear: years[col]!,
            fromValue: prev,
            toValue: curr,
            percentIncrease: ratio * 100,
          });
        } else if (ratio > JUMP_WARNING_THRESHOLD) {
          moderateJumps.push({
            standardId: std.id,
            standardName: std.name,
            fromYear: years[col - 1]!,
            toYear: years[col]!,
            fromValue: prev,
            toValue: curr,
            percentIncrease: ratio * 100,
          });
        }
      }
    }

    if (veryLargeJumps.length > 0) {
      const sample = veryLargeJumps[0]!;
      const summary =
        veryLargeJumps.length === 1
          ? `${sample.standardName} increased ${sample.percentIncrease.toFixed(1)}% from ${formatInrFee(sample.fromValue)} (${sample.fromYear}) to ${formatInrFee(sample.toValue)} (${sample.toYear}).`
          : `${veryLargeJumps.length} year-over-year increases exceed 50% (largest: ${sample.standardName}, ${sample.fromYear} → ${sample.toYear}).`;
      warnings.push({
        id: `very-large-jump:${veryLargeJumps.map((j) => `${j.standardId}:${j.toYear}`).join(",")}`,
        kind: "very_large_jump",
        severity: "attention",
        title: "Very large jump",
        summary,
        why: "Fee increases above 50% in a single year often indicate a typo, a wrong decimal, or a missing digit. Double-check against the official FRC order before publishing.",
        jumps: veryLargeJumps,
        verifySource: true,
        suggestedFootnote: formatJumpListText(
          veryLargeJumps,
          " — verify against the FRC source."
        ),
      });
    }

    if (moderateJumps.length > 0) {
      const sample = moderateJumps[0]!;
      const summary =
        moderateJumps.length === 1
          ? `${sample.standardName} increased ${sample.percentIncrease.toFixed(1)}% from ${formatInrFee(sample.fromValue)} (${sample.fromYear}) to ${formatInrFee(sample.toValue)} (${sample.toYear}).`
          : `${moderateJumps.length} consecutive-year increases exceed 25% (e.g. ${sample.standardName}, ${sample.fromYear} → ${sample.toYear}).`;
      warnings.push({
        id: `non-monotonic-jump:${moderateJumps.map((j) => `${j.standardId}:${j.toYear}`).join(",")}`,
        kind: "non_monotonic_jump",
        severity: "warning",
        title: "Non-monotonic jump",
        summary,
        why: "Annual school fee hikes above 25% are unusual under FRC norms. Confirm the numbers match the source document or add context for parents.",
        jumps: moderateJumps,
        suggestedFootnote: formatJumpListText(moderateJumps, "."),
      });
    }
  }

  // 5. Split identical groups (same latest-year value, different historical values)
  const grouping = computeScheduleGrouping(years, orderedStandards);
  if (grouping.status === "grouped") {
    const splitGroups = grouping.groups.filter((g) => g.splitByHistory);
    if (splitGroups.length > 0) {
      const byValue = new Map<number, FeeGroup[]>();
      for (const group of splitGroups) {
        const list = byValue.get(group.value) ?? [];
        list.push(group);
        byValue.set(group.value, list);
      }
      const splitClusters: SplitGroupDiffCluster[] = Array.from(
        byValue.entries()
      ).map(([value, groups]) => ({
        value,
        year: grouping.effectiveYear ?? years[lastCol]!,
        groups,
      }));

      const totalGroups = splitGroups.length;
      const clusterDesc = splitClusters
        .map(
          (c) =>
            `${c.groups.map((g) => g.standardsLabel).join(" vs ")} at ${formatInrFee(c.value)}`
        )
        .join("; ");

      warnings.push({
        id: `split-identical-groups:${splitClusters.map((c) => `${c.year}:${c.value}`).join(",")}`,
        kind: "split_identical_groups",
        severity: "info",
        title: "Split identical groups",
        summary: `${totalGroups} groups share the same latest-year fee but have different historical values: ${clusterDesc}.`,
        why: "Standards are only merged when their full fee history matches. Inspect the year-by-year diff to make sure the historical difference is intentional.",
        splitClusters,
      });
    }
  }

  return warnings;
}
