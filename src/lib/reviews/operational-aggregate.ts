import type {
  HomeworkLoad,
  OperationalExperience,
  RatingDistribution,
  TeacherChangesLevel,
  TransportMode,
} from "@/types";
import { emptyDistribution, isCommunityRole, MIN_REVIEWS_FOR_BAYESIAN_SCORE } from "./bayesian-aggregate";

export const MIN_OPERATIONAL_SAMPLE_SIZE = MIN_REVIEWS_FOR_BAYESIAN_SCORE; // 5

export const TRANSPORT_MODE_LABELS: Record<TransportMode, string> = {
  school_bus: "School bus",
  private_vehicle: "Private vehicle",
  walk: "Walk",
  public_transport: "Public transport",
  other: "Other",
};

export const HOMEWORK_LOAD_LABELS: Record<HomeworkLoad, string> = {
  light: "Light",
  moderate: "Moderate",
  heavy: "Heavy",
};

export const TEACHER_CHANGES_LABELS: Record<TeacherChangesLevel, string> = {
  none: "None",
  occasional: "Occasional",
  frequent: "Frequent",
};

const VALID_TRANSPORT_MODES = new Set<string>(Object.keys(TRANSPORT_MODE_LABELS));
const VALID_HOMEWORK_LOADS = new Set<string>(Object.keys(HOMEWORK_LOAD_LABELS));
const VALID_TEACHER_CHANGES = new Set<string>(Object.keys(TEACHER_CHANGES_LABELS));

export function sanitizeOperationalExperience(
  raw: unknown
): OperationalExperience | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const obj = raw as Record<string, unknown>;
  const out: OperationalExperience = {};

  if (
    typeof obj.commuteMinutes === "number" &&
    Number.isFinite(obj.commuteMinutes) &&
    Number.isInteger(obj.commuteMinutes) &&
    obj.commuteMinutes >= 0 &&
    obj.commuteMinutes <= 240
  ) {
    out.commuteMinutes = obj.commuteMinutes;
  }

  if (
    typeof obj.transportMode === "string" &&
    VALID_TRANSPORT_MODES.has(obj.transportMode)
  ) {
    out.transportMode = obj.transportMode as TransportMode;
  }

  if (
    typeof obj.homeworkLoad === "string" &&
    VALID_HOMEWORK_LOADS.has(obj.homeworkLoad)
  ) {
    out.homeworkLoad = obj.homeworkLoad as HomeworkLoad;
  }

  if (
    typeof obj.teacherChanges === "string" &&
    VALID_TEACHER_CHANGES.has(obj.teacherChanges)
  ) {
    out.teacherChanges = obj.teacherChanges as TeacherChangesLevel;
  }

  if (
    typeof obj.campusSecurity === "number" &&
    Number.isInteger(obj.campusSecurity) &&
    obj.campusSecurity >= 1 &&
    obj.campusSecurity <= 5
  ) {
    out.campusSecurity = obj.campusSecurity;
  }

  if (
    typeof obj.washroomCleanliness === "number" &&
    Number.isInteger(obj.washroomCleanliness) &&
    obj.washroomCleanliness >= 1 &&
    obj.washroomCleanliness <= 5
  ) {
    out.washroomCleanliness = obj.washroomCleanliness;
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

export interface OperationalReviewInput {
  status?: unknown;
  role?: unknown;
  operational?: unknown;
}

export interface CommuteSummary {
  n: number;
  eligible: boolean;
  averageMinutes: number | null;
  medianMinutes: number | null;
  minMinutes: number | null;
  maxMinutes: number | null;
}

export interface CategorySummary<T extends string> {
  n: number;
  eligible: boolean;
  counts: Record<T, number>;
}

export interface OperationalRatingSummary {
  n: number;
  eligible: boolean;
  average: number | null;
  distribution: RatingDistribution;
}

export interface OperationalExperienceAggregate {
  totalResponses: number;
  commuteMinutes: CommuteSummary;
  transportMode: CategorySummary<TransportMode>;
  homeworkLoad: CategorySummary<HomeworkLoad>;
  teacherChanges: CategorySummary<TeacherChangesLevel>;
  campusSecurity: OperationalRatingSummary;
  washroomCleanliness: OperationalRatingSummary;
}

function median(sorted: number[]): number {
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid]!;
  }
  return Math.round(((sorted[mid - 1]! + sorted[mid]!) / 2) * 10) / 10;
}

/**
 * Aggregates day-to-day operational experience fields strictly separately from star ratings.
 * Enforces n >= 5 before returning numeric averages/medians/ranges.
 * Below threshold, raw counts/distributions are preserved with numeric summaries set to null.
 */
export function computeOperationalExperienceAggregate(
  reviews: ReadonlyArray<OperationalReviewInput>,
  options?: { treatAllAsVerified?: boolean; parentsOnly?: boolean }
): OperationalExperienceAggregate {
  const parentsOnly = options?.parentsOnly ?? true;
  const eligibleReviews = reviews.filter((rev) => {
    const statusOk = options?.treatAllAsVerified
      ? rev.status !== "deleted" && rev.status !== "rejected" && rev.status !== "pending"
      : rev.status === "verified";
    if (!statusOk) return false;
    if (parentsOnly && isCommunityRole(rev.role)) return false;
    return true;
  });

  const commuteValues: number[] = [];
  const transportCounts: Record<TransportMode, number> = {
    school_bus: 0,
    private_vehicle: 0,
    walk: 0,
    public_transport: 0,
    other: 0,
  };
  const homeworkCounts: Record<HomeworkLoad, number> = {
    light: 0,
    moderate: 0,
    heavy: 0,
  };
  const teacherChangeCounts: Record<TeacherChangesLevel, number> = {
    none: 0,
    occasional: 0,
    frequent: 0,
  };
  const securityDist = emptyDistribution();
  let securitySum = 0;
  let securityN = 0;
  const washroomDist = emptyDistribution();
  let washroomSum = 0;
  let washroomN = 0;
  let totalResponses = 0;

  for (const rev of eligibleReviews) {
    const op = sanitizeOperationalExperience(rev.operational);
    if (!op) continue;
    totalResponses += 1;

    if (op.commuteMinutes !== undefined) {
      commuteValues.push(op.commuteMinutes);
    }
    if (op.transportMode !== undefined) {
      transportCounts[op.transportMode] += 1;
    }
    if (op.homeworkLoad !== undefined) {
      homeworkCounts[op.homeworkLoad] += 1;
    }
    if (op.teacherChanges !== undefined) {
      teacherChangeCounts[op.teacherChanges] += 1;
    }
    if (op.campusSecurity !== undefined) {
      const star = op.campusSecurity as 1 | 2 | 3 | 4 | 5;
      securityDist[star] += 1;
      securitySum += star;
      securityN += 1;
    }
    if (op.washroomCleanliness !== undefined) {
      const star = op.washroomCleanliness as 1 | 2 | 3 | 4 | 5;
      washroomDist[star] += 1;
      washroomSum += star;
      washroomN += 1;
    }
  }

  const commuteN = commuteValues.length;
  const commuteEligible = commuteN >= MIN_OPERATIONAL_SAMPLE_SIZE;
  const sortedCommute = commuteValues.slice().sort((a, b) => a - b);

  const transportN = Object.values(transportCounts).reduce((s, c) => s + c, 0);
  const homeworkN = Object.values(homeworkCounts).reduce((s, c) => s + c, 0);
  const teacherN = Object.values(teacherChangeCounts).reduce((s, c) => s + c, 0);

  return {
    totalResponses,
    commuteMinutes: {
      n: commuteN,
      eligible: commuteEligible,
      averageMinutes: commuteEligible
        ? Math.round((sortedCommute.reduce((s, v) => s + v, 0) / commuteN) * 10) / 10
        : null,
      medianMinutes: commuteEligible ? median(sortedCommute) : null,
      minMinutes: commuteEligible ? sortedCommute[0]! : null,
      maxMinutes: commuteEligible ? sortedCommute[sortedCommute.length - 1]! : null,
    },
    transportMode: {
      n: transportN,
      eligible: transportN >= MIN_OPERATIONAL_SAMPLE_SIZE,
      counts: transportCounts,
    },
    homeworkLoad: {
      n: homeworkN,
      eligible: homeworkN >= MIN_OPERATIONAL_SAMPLE_SIZE,
      counts: homeworkCounts,
    },
    teacherChanges: {
      n: teacherN,
      eligible: teacherN >= MIN_OPERATIONAL_SAMPLE_SIZE,
      counts: teacherChangeCounts,
    },
    campusSecurity: {
      n: securityN,
      eligible: securityN >= MIN_OPERATIONAL_SAMPLE_SIZE,
      average:
        securityN >= MIN_OPERATIONAL_SAMPLE_SIZE
          ? Math.round((securitySum / securityN) * 10) / 10
          : null,
      distribution: securityDist,
    },
    washroomCleanliness: {
      n: washroomN,
      eligible: washroomN >= MIN_OPERATIONAL_SAMPLE_SIZE,
      average:
        washroomN >= MIN_OPERATIONAL_SAMPLE_SIZE
          ? Math.round((washroomSum / washroomN) * 10) / 10
          : null,
      distribution: washroomDist,
    },
  };
}
