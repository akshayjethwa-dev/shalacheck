import type { FactSource } from "@/types";

export type FactFreshnessStatus = "fresh" | "stale" | "outdated";

export interface FactFreshnessResult {
  status: FactFreshnessStatus;
  ageMonths: number | null;
  retrievedLabel: string | null;
  verifiedLabel: string | null;
  badgeLabel: string | null;
}

const MONTH_NAMES = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

export const DISPLAY_FACT_SOURCE_LABELS: Record<FactSource, string> = {
  "UDISE+": "UDISE+",
  CBSE_DISCLOSURE: "CBSE disclosure",
  SCHOOL_SUBMITTED: "School-submitted",
};

/**
 * Formats an ISO date string (e.g. "2026-01-15" or "2026-01-15T00:00:00Z")
 * as "Jan 2026" in UTC to prevent server/client timezone drift.
 */
export function formatShortMonthYear(
  isoDate: string | undefined | null
): string | null {
  if (!isoDate || !isoDate.trim()) return null;
  const parsed = new Date(isoDate.trim());
  if (Number.isNaN(parsed.getTime())) return null;
  return `${MONTH_NAMES[parsed.getUTCMonth()]} ${parsed.getUTCFullYear()}`;
}

/**
 * Computes freshness from retrievedAt:
 * - > 18 months: "outdated" ("May be outdated" warning)
 * - > 12 months: "stale" ("Stale" badge)
 * - <= 12 months: "fresh"
 */
export function evaluateFactFreshness(params: {
  retrievedAt: string;
  lastVerifiedAt?: string;
  now?: Date | string;
}): FactFreshnessResult {
  const { retrievedAt, lastVerifiedAt } = params;
  const nowDate =
    params.now instanceof Date
      ? params.now
      : typeof params.now === "string"
        ? new Date(params.now)
        : new Date();

  const retrievedDate = new Date(retrievedAt);
  const isValidRetrieved =
    !Number.isNaN(retrievedDate.getTime()) && retrievedDate.getTime() > 0;
  const retrievedLabel = isValidRetrieved
    ? formatShortMonthYear(retrievedAt)
    : null;
  const verifiedLabel =
    formatShortMonthYear(lastVerifiedAt) ?? retrievedLabel;

  if (!isValidRetrieved || Number.isNaN(nowDate.getTime())) {
    return {
      status: "fresh",
      ageMonths: null,
      retrievedLabel,
      verifiedLabel,
      badgeLabel: null,
    };
  }

  const ageMonthsExact =
    (nowDate.getUTCFullYear() - retrievedDate.getUTCFullYear()) * 12 +
    (nowDate.getUTCMonth() - retrievedDate.getUTCMonth()) +
    (nowDate.getUTCDate() - retrievedDate.getUTCDate()) / 30.4375;

  const ageMonths = Math.max(0, Math.floor(ageMonthsExact));

  if (ageMonthsExact > 18) {
    return {
      status: "outdated",
      ageMonths,
      retrievedLabel,
      verifiedLabel,
      badgeLabel: "May be outdated",
    };
  }

  if (ageMonthsExact > 12) {
    return {
      status: "stale",
      ageMonths,
      retrievedLabel,
      verifiedLabel,
      badgeLabel: "Stale",
    };
  }

  return {
    status: "fresh",
    ageMonths,
    retrievedLabel,
    verifiedLabel,
    badgeLabel: null,
  };
}

/**
 * Formats source + year + last verified line, e.g.:
 * - "UDISE+ 2024-25 · last verified Jan 2026"
 * - "CBSE disclosure · last verified Jan 2026"
 */
export function formatFactSourceAttribution(params: {
  source: FactSource;
  academicYear?: string;
  retrievedAt: string;
  lastVerifiedAt?: string;
}): string {
  const sourceLabel = DISPLAY_FACT_SOURCE_LABELS[params.source];
  const includeYear =
    params.academicYear &&
    params.academicYear.trim() !== "" &&
    params.source === "UDISE+";
  const prefix = includeYear
    ? `${sourceLabel} ${params.academicYear!.trim()}`
    : sourceLabel;
  const verifiedLabel =
    formatShortMonthYear(params.lastVerifiedAt) ??
    formatShortMonthYear(params.retrievedAt);

  return verifiedLabel
    ? `${prefix} · last verified ${verifiedLabel}`
    : prefix;
}
