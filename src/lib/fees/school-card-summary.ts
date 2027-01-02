import { computeScheduleGrouping } from "./grouping";
import type {
  OfficialScoreResult,
  ParentScoreResult,
} from "@/lib/schools/scores";
import type { FeeSchedule, School } from "@/types";

export interface SchoolLatestFrcSummary {
  minFee: number;
  maxFee: number;
  year: string;
  groupCount: number;
}

export interface PublicSchoolCardData {
  id: string;
  name: string;
  slug: string;
  board: School["board"];
  medium: School["medium"];
  city: string;
  claimStatus?: School["claimStatus"];
  frcNotApplicable: boolean;
  feeSummary: SchoolLatestFrcSummary | null;
  hasParentReportedData: boolean;
  parentReportCount?: number;
  scheduleCount: number;
  campusAreaSqm?: number;
  totalTeachers?: number;
  ptr?: number | null;
  facilities?: string[];
  labels?: School["labels"];
  officialScore?: OfficialScoreResult;
  parentScore?: ParentScoreResult;
  communityScore?: {
    reviewCount: number;
    averageRating: number | null;
  };
  lat?: number;
  lng?: number;
  keyFacilities?: {
    library?: boolean;
    playground?: boolean;
    internet?: boolean;
    ramps?: boolean;
    cctv?: boolean;
  };
  feeGapSummary?: string;
  feeGapPct?: number | null;
  activitiesCount?: number;
  parentDimensions?: {
    teachingQuality?: number;
    safety?: number;
    activities?: number;
    valueForMoney?: number;
  };
  /** Preference-only average (1–5) from verified parent reviews (n >= 5); never part of quality scores. */
  parentAcademicPressureAvg?: number;
}

function yearStart(canonicalYear: string): number {
  const num = Number(canonicalYear.slice(0, 4));
  return Number.isInteger(num) ? num : -1;
}

/**
 * Computes the lowest and highest approved FRC fee for the school's latest
 * available academic year across all published FRC schedules (grouped).
 */
export function computeSchoolLatestFrcSummary(
  schedules: FeeSchedule[]
): SchoolLatestFrcSummary | null {
  const publishedFrc = schedules.filter(
    (s) => s.status !== "draft" && s.source.type === "FRC"
  );
  if (publishedFrc.length === 0) return null;

  const candidates: Array<{
    year: string;
    yearNum: number;
    values: number[];
    groupCount: number;
  }> = [];

  for (const schedule of publishedFrc) {
    const grouped = computeScheduleGrouping(schedule.years, schedule.standards);
    if (grouped.status === "single" && grouped.singleStandard?.value !== null && grouped.singleStandard?.year) {
      candidates.push({
        year: grouped.singleStandard.year,
        yearNum: yearStart(grouped.singleStandard.year),
        values: [grouped.singleStandard.value],
        groupCount: 1,
      });
    } else if (
      grouped.status === "grouped" &&
      grouped.effectiveYear &&
      grouped.groups.length > 0
    ) {
      candidates.push({
        year: grouped.effectiveYear,
        yearNum: yearStart(grouped.effectiveYear),
        values: grouped.groups.map((g) => g.value),
        groupCount: grouped.groups.length,
      });
    }
  }

  if (candidates.length === 0) return null;

  // Use the newest approved academic year available across this school's FRC schedules
  const newestYearNum = Math.max(...candidates.map((c) => c.yearNum));
  const atNewestYear = candidates.filter((c) => c.yearNum === newestYearNum);
  const allValues = atNewestYear.flatMap((c) => c.values);
  if (allValues.length === 0) return null;

  return {
    minFee: Math.min(...allValues),
    maxFee: Math.max(...allValues),
    year: atNewestYear[0]!.year,
    groupCount: atNewestYear.reduce((sum, c) => sum + c.groupCount, 0),
  };
}

export function hasParentReportedSource(
  schedules: FeeSchedule[],
  parentReportCount: number
): boolean {
  if (parentReportCount > 0) return true;
  return schedules.some(
    (s) =>
      s.status !== "draft" &&
      (s.source.type === "ParentReportedVerified" ||
        s.source.type === "ParentReportedUnverified")
  );
}
