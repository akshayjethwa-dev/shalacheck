import type { FeeSchedule } from "@/types";
import { computeScheduleGrouping } from "./grouping";
import {
  extractAncillaryLineItems,
  type ParentReportAncillaryCosts,
} from "./ancillary-costs";

export const MIN_PARENT_REPORTS_FOR_GAP = 3;

export interface ParentReportFeeRecord {
  id: string;
  amount: number;
  receiptVerified: boolean;
  scheduleId: string | null;
  year: string | null;
  standardId: string | null;
  standardName: string | null;
  ancillary?: ParentReportAncillaryCosts;
}

export interface FeeGapReference {
  scheduleId: string;
  scheduleLabel: string;
  year: string;
  frcAmount: number;
  standardScopeLabel: string;
}

export type FeeGapResult =
  | {
      status: "sufficient";
      sampleSize: number;
      min: number;
      max: number;
      median: number;
      frcAmount: number;
      frcYear: string;
      gapAmount: number;
      gapPercent: number | null;
      standardScopeLabel: string;
    }
  | {
      status: "insufficient";
      sampleSize: number;
      frcYear: string | null;
    };

function parsePositiveAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/[₹,\s]/g, "");
    const num = Number(cleaned);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return null;
}

/**
 * Extracts a normalized parent report fee record from a Firestore document.
 * Returns null if the document has no valid positive reported fee amount.
 */
export function extractParentReportFeeRecord(
  id: string,
  data: Record<string, unknown>
): ParentReportFeeRecord | null {
  const receiptVerified =
    data.receiptVerified === true ||
    data.verified === true ||
    data.status === "verified" ||
    data.verificationStatus === "verified";

  const amount =
    parsePositiveAmount(data.totalPaid) ??
    parsePositiveAmount(data.amountPaid) ??
    parsePositiveAmount(data.annualFee) ??
    parsePositiveAmount(data.reportedFee) ??
    parsePositiveAmount(data.amount);

  if (amount === null) return null;

  const ancillary = extractAncillaryLineItems(data);

  return {
    id,
    amount,
    receiptVerified,
    scheduleId:
      typeof data.scheduleId === "string" && data.scheduleId.trim()
        ? data.scheduleId.trim()
        : null,
    year:
      typeof data.year === "string" && data.year.trim()
        ? data.year.trim()
        : typeof data.academicYear === "string" && data.academicYear.trim()
        ? data.academicYear.trim()
        : null,
    standardId:
      typeof data.standardId === "string" && data.standardId.trim()
        ? data.standardId.trim()
        : null,
    standardName:
      typeof data.standard === "string" && data.standard.trim()
        ? data.standard.trim()
        : null,
    ...(ancillary ? { ancillary } : {}),
  };
}

function computeMedian(sortedValues: number[]): number {
  const len = sortedValues.length;
  if (len === 0) return 0;
  const mid = Math.floor(len / 2);
  return len % 2 === 1
    ? sortedValues[mid]!
    : (sortedValues[mid - 1]! + sortedValues[mid]!) / 2;
}

/**
 * Picks the baseline FRC ceiling used to compute the school-wide Fee Gap Block.
 * Uses the newest approved year across published FRC schedules and takes the
 * median group value as the representative tuition ceiling.
 */
export function pickPrimaryFrcReference(
  schedules: FeeSchedule[]
): FeeGapReference | null {
  const frcSchedules = schedules.filter(
    (s) => s.status !== "draft" && s.source.type === "FRC"
  );
  if (frcSchedules.length === 0) return null;

  const candidates: Array<{
    schedule: FeeSchedule;
    year: string;
    yearNum: number;
    values: number[];
  }> = [];

  for (const schedule of frcSchedules) {
    const grouped = computeScheduleGrouping(schedule.years, schedule.standards);
    if (
      grouped.status === "single" &&
      grouped.singleStandard?.value !== null &&
      grouped.singleStandard?.year
    ) {
      candidates.push({
        schedule,
        year: grouped.singleStandard.year,
        yearNum: Number(grouped.singleStandard.year.slice(0, 4)) || -1,
        values: [grouped.singleStandard.value],
      });
    } else if (
      grouped.status === "grouped" &&
      grouped.effectiveYear &&
      grouped.groups.length > 0
    ) {
      candidates.push({
        schedule,
        year: grouped.effectiveYear,
        yearNum: Number(grouped.effectiveYear.slice(0, 4)) || -1,
        values: grouped.groups.map((g) => g.value),
      });
    }
  }

  if (candidates.length === 0) return null;

  candidates.sort((a, b) => b.yearNum - a.yearNum);
  const top = candidates[0]!;
  const sortedVals = [...top.values].sort((a, b) => a - b);
  const frcAmount = computeMedian(sortedVals);

  return {
    scheduleId: top.schedule.id,
    scheduleLabel: `${top.schedule.board} ${top.schedule.medium}${
      top.schedule.stream ? ` ${top.schedule.stream}` : ""
    }`,
    year: top.year,
    frcAmount,
    standardScopeLabel:
      sortedVals.length === 1
        ? "Latest approved FRC ceiling"
        : "Median latest-year FRC ceiling",
  };
}

/**
 * Computes the Fee Gap between receipt-verified parent reports and the FRC ceiling.
 * Enforces sampleSize >= 3 before exposing any range or median.
 */
export function computeFeeGap(
  reports: ParentReportFeeRecord[],
  reference: FeeGapReference | null
): FeeGapResult {
  const verified = reports.filter((r) => {
    if (!r.receiptVerified) return false;
    if (
      reference &&
      r.scheduleId &&
      r.scheduleId !== reference.scheduleId
    ) {
      return false;
    }
    return true;
  });

  if (verified.length < MIN_PARENT_REPORTS_FOR_GAP || !reference) {
    return {
      status: "insufficient",
      sampleSize: verified.length,
      frcYear: reference?.year ?? null,
    };
  }

  const sorted = verified.map((r) => r.amount).sort((a, b) => a - b);
  const min = sorted[0]!;
  const max = sorted[sorted.length - 1]!;
  const median = computeMedian(sorted);
  const gapAmount = median - reference.frcAmount;
  const gapPercent =
    reference.frcAmount > 0 ? (gapAmount / reference.frcAmount) * 100 : null;

  return {
    status: "sufficient",
    sampleSize: verified.length,
    min,
    max,
    median,
    frcAmount: reference.frcAmount,
    frcYear: reference.year,
    gapAmount,
    gapPercent,
    standardScopeLabel: reference.standardScopeLabel,
  };
}
