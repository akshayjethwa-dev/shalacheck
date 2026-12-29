import type { FeeSchedule, StandardFee } from "@/types";
import { formatInrFee } from "./grouping";

export interface TrendPoint {
  year: string;
  yearIndex: number;
  startYear: number;
  value: number;
}

export interface CovidDropCheck {
  status: "drop" | "no_drop" | "unavailable";
  dropPercent: number | null;
  dropAmount: number | null;
  rebounded: boolean | null;
  sentence: string;
}

export interface StandardTrendResult {
  points: TrendPoint[];
  hasEnoughData: boolean;
  cagr: number | null; // decimal e.g. 0.052 for 5.2%
  firstPoint: TrendPoint | null;
  lastPoint: TrendPoint | null;
  spanYears: number;
  cagrSentence: string;
  covidCheck: CovidDropCheck;
}

export interface ScheduleCagrSummary {
  /** Decimal annual growth rate (e.g. 0.04 for 4.0%). */
  rate: number;
  /** True when fewer than 1 standard had enough history and 4.0% fallback was used. */
  usedFallback: boolean;
  /** Number of standards contributing to the observed CAGR. */
  sampleStandards: number;
}

export function parseAcademicStartYear(canonicalYear: string): number {
  const num = Number(canonicalYear.slice(0, 4));
  return Number.isInteger(num) ? num : -1;
}

export function formatPercent(decimalValue: number, decimals = 1): string {
  return `${(decimalValue * 100).toFixed(decimals)}%`;
}

function checkCovidDrop(
  years: string[],
  standard: StandardFee
): CovidDropCheck {
  const idx2019 = years.indexOf("2019-20");
  const idx2020 = years.indexOf("2020-21");

  if (idx2019 === -1 || idx2020 === -1) {
    return {
      status: "unavailable",
      dropPercent: null,
      dropAmount: null,
      rebounded: null,
      sentence:
        "2019-20 and 2020-21 data are not both available to check for a COVID-era fee reduction.",
    };
  }

  const fee2019 = standard.fees[idx2019] ?? null;
  const fee2020 = standard.fees[idx2020] ?? null;

  if (fee2019 === null || fee2020 === null || fee2019 <= 0) {
    return {
      status: "unavailable",
      dropPercent: null,
      dropAmount: null,
      rebounded: null,
      sentence:
        "2019-20 and 2020-21 data are not both available to check for a COVID-era fee reduction.",
    };
  }

  if (fee2020 < fee2019) {
    const dropAmount = fee2019 - fee2020;
    const dropPercent = dropAmount / fee2019;

    // Check whether the next recorded fee after 2020-21 rebounded to >= 2019-20
    let reboundYear: string | null = null;
    let rebounded = false;
    for (let i = idx2020 + 1; i < years.length; i++) {
      const nextVal = standard.fees[i] ?? null;
      if (nextVal !== null) {
        if (nextVal >= fee2019) {
          rebounded = true;
          reboundYear = years[i] ?? null;
        }
        break;
      }
    }

    const reboundNote =
      rebounded && reboundYear
        ? ` and returned to the pre-COVID level by ${reboundYear}`
        : "";

    return {
      status: "drop",
      dropPercent,
      dropAmount,
      rebounded,
      sentence: `A ${formatPercent(dropPercent)} COVID-era fee reduction (${formatInrFee(
        dropAmount
      )}) occurred in 2020-21 compared with 2019-20${reboundNote}.`,
    };
  }

  if (fee2020 === fee2019) {
    return {
      status: "no_drop",
      dropPercent: 0,
      dropAmount: 0,
      rebounded: null,
      sentence:
        "Fees remained unchanged in 2020-21 relative to 2019-20 (no COVID-era fee reduction recorded).",
    };
  }

  return {
    status: "no_drop",
    dropPercent: null,
    dropAmount: null,
    rebounded: null,
    sentence:
      "No fee reduction was recorded for 2020-21 compared with 2019-20.",
  };
}

export function computeStandardTrend(
  years: string[],
  standard: StandardFee
): StandardTrendResult {
  const points: TrendPoint[] = [];

  for (let i = 0; i < years.length; i++) {
    const year = years[i];
    const value = standard.fees[i];
    if (!year || value === null || value === undefined || !Number.isFinite(value)) {
      continue;
    }
    const startYear = parseAcademicStartYear(year);
    if (startYear === -1) continue;
    points.push({ year, yearIndex: i, startYear, value });
  }

  // Ensure chronological order
  points.sort((a, b) => a.startYear - b.startYear);

  const covidCheck = checkCovidDrop(years, standard);

  if (points.length < 3) {
    return {
      points,
      hasEnoughData: false,
      cagr: null,
      firstPoint: points[0] ?? null,
      lastPoint: points[points.length - 1] ?? null,
      spanYears: 0,
      cagrSentence: "At least 3 years of approved fees are required to calculate a trend and CAGR.",
      covidCheck,
    };
  }

  const firstPoint = points[0]!;
  const lastPoint = points[points.length - 1]!;
  const spanYears = lastPoint.startYear - firstPoint.startYear;

  let cagr: number | null = null;
  let cagrSentence: string;

  if (spanYears > 0 && firstPoint.value > 0 && lastPoint.value > 0) {
    cagr = Math.pow(lastPoint.value / firstPoint.value, 1 / spanYears) - 1;
    const pct = Math.abs(cagr * 100).toFixed(1);
    if (Math.abs(cagr) < 0.0005) {
      cagrSentence = `Fees stayed flat (0.0% CAGR) from ${firstPoint.year} to ${lastPoint.year} (${formatInrFee(
        firstPoint.value
      )} → ${formatInrFee(lastPoint.value)}).`;
    } else if (cagr > 0) {
      cagrSentence = `Fees grew at a compound annual growth rate (CAGR) of ${pct}% per year from ${firstPoint.year} to ${lastPoint.year} (${formatInrFee(
        firstPoint.value
      )} → ${formatInrFee(lastPoint.value)}).`;
    } else {
      cagrSentence = `Fees decreased at a compound annual rate (CAGR) of -${pct}% per year from ${firstPoint.year} to ${lastPoint.year} (${formatInrFee(
        firstPoint.value
      )} → ${formatInrFee(lastPoint.value)}).`;
    }
  } else {
    cagrSentence = `Recorded fees span ${firstPoint.year} to ${lastPoint.year}, but CAGR could not be computed from zero base values.`;
  }

  return {
    points,
    hasEnoughData: true,
    cagr,
    firstPoint,
    lastPoint,
    spanYears,
    cagrSentence,
    covidCheck,
  };
}

export function computeScheduleObservedCagr(
  years: string[],
  standards: StandardFee[],
  fallbackRate = 0.04
): ScheduleCagrSummary {
  const rates: number[] = [];

  for (const std of standards) {
    const trend = computeStandardTrend(years, std);
    if (trend.hasEnoughData && trend.cagr !== null && Number.isFinite(trend.cagr)) {
      rates.push(trend.cagr);
    }
  }

  if (rates.length === 0) {
    return {
      rate: fallbackRate,
      usedFallback: true,
      sampleStandards: 0,
    };
  }

  const sorted = [...rates].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median =
    sorted.length % 2 === 1
      ? sorted[mid]!
      : (sorted[mid - 1]! + sorted[mid]!) / 2;

  return {
    rate: median,
    usedFallback: false,
    sampleStandards: rates.length,
  };
}

export function computeLastVerifiedDateLabel(
  schoolUpdatedAt: string | null | undefined,
  schedules: FeeSchedule[]
): string | null {
  const timestamps: number[] = [];

  const pushDate = (raw: string | null | undefined) => {
    if (!raw) return;
    const ms = Date.parse(raw);
    if (Number.isFinite(ms) && ms > 0) {
      timestamps.push(ms);
    }
  };

  for (const schedule of schedules) {
    pushDate(schedule.source.retrievedAt);
    pushDate(schedule.updatedAt);
  }
  pushDate(schoolUpdatedAt);

  if (timestamps.length === 0) return null;

  const latest = new Date(Math.max(...timestamps));
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(latest);
}
