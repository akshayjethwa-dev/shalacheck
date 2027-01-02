import { groupSchoolFactsByYear } from "@/lib/schemas/school-facts";
import type {
  FactSource,
  School,
  SchoolFactsFields,
  SchoolFactsRecord,
} from "@/types";

export const METHODOLOGY_VERSION = "1.0.0";
export const OFFICIAL_SCORE_DISPLAY_LABEL =
  "Official — based on UDISE+/CBSE data";
export const MIN_REVIEWS_FOR_PARENT_SCORE = 5;

export type BadgeSourceLabel = "Official" | "Parent-reported";

export type OfficialScoreStatus =
  | "scored"
  | "insufficient_data"
  | "no_official_facts";

export interface ScoreMetricDoc {
  key: string;
  label: string;
  rule: string;
}

export interface ScoreComponentDoc {
  id:
    | "teachers_staffing"
    | "infrastructure_safety"
    | "learning_resources"
    | "accessibility_inclusion";
  title: string;
  weight: number;
  metrics: ScoreMetricDoc[];
}

/**
 * Single source of truth for both score calculation weights and
 * the published methodology page at /how-we-score.
 */
export const SCORE_METHODOLOGY_COMPONENTS: ReadonlyArray<ScoreComponentDoc> = [
  {
    id: "teachers_staffing",
    title: "Teachers & staffing",
    weight: 30,
    metrics: [
      {
        key: "ptr",
        label: "Pupil–teacher ratio (PTR)",
        rule: "PTR ≤ 20 = 100%; linearly decreases from 20 to 40; PTR > 40 = 0%.",
      },
      {
        key: "teachersTrainedPct",
        label: "Trained teachers (%)",
        rule: "Direct linear scale from 0% to 100%.",
      },
      {
        key: "teachersPerSection",
        label: "Teacher count per section",
        rule: "Uses total teachers ÷ classrooms as section proxy. ≥ 1.5 = 100%; linearly scaled from 0.5 to 1.5; ≤ 0.5 = 0%.",
      },
    ],
  },
  {
    id: "infrastructure_safety",
    title: "Infrastructure & safety",
    weight: 30,
    metrics: [
      {
        key: "campusAreaPerStudent",
        label: "Campus area per student",
        rule: "≥ 10 sq m/student = 100%; linearly scaled from 2 to 10 sq m; ≤ 2 sq m/student = 0%.",
      },
      {
        key: "classrooms",
        label: "Classrooms",
        rule: "With enrolment: ≤ 30 students/classroom = 100%, linearly scaled to 0% at ≥ 50. Without enrolment: ≥ 20 classrooms = 100%, linear from 0.",
      },
      {
        key: "toiletsPerStudent",
        label: "Toilets per student",
        rule: "Combined boys + girls + CWSN toilets vs enrolment. ≤ 40 students/toilet = 100%; linearly scaled to 0% at ≥ 80.",
      },
      {
        key: "drinkingWater",
        label: "Drinking water",
        rule: "Yes = 100%; No = 0%.",
      },
      {
        key: "electricity",
        label: "Electricity",
        rule: "Yes = 100%; No = 0%.",
      },
      {
        key: "boundaryWall",
        label: "Boundary wall",
        rule: "Yes = 100%; No = 0%.",
      },
      {
        key: "cctv",
        label: "CCTV surveillance",
        rule: "Yes = 100%; No = 0%.",
      },
      {
        key: "fireSafety",
        label: "Fire safety",
        rule: "Yes = 100%; No = 0%.",
      },
    ],
  },
  {
    id: "learning_resources",
    title: "Learning resources",
    weight: 25,
    metrics: [
      {
        key: "library",
        label: "Library",
        rule: "Yes = 100%; No = 0%.",
      },
      {
        key: "computersPerStudent",
        label: "Computers per student",
        rule: "≤ 15 students/computer = 100%; linearly scaled to 0% at ≥ 50 students/computer (0 computers = 0%).",
      },
      {
        key: "internet",
        label: "Internet access",
        rule: "Yes = 100%; No = 0%.",
      },
      {
        key: "labs",
        label: "Laboratories",
        rule: "≥ 3 labs = 100%; 2 labs = 75%; 1 lab = 50%; 0 labs = 0%.",
      },
      {
        key: "playground",
        label: "Playground",
        rule: "Yes = 100%; No = 0%.",
      },
    ],
  },
  {
    id: "accessibility_inclusion",
    title: "Accessibility & inclusion",
    weight: 15,
    metrics: [
      {
        key: "ramps",
        label: "Ramps",
        rule: "Yes = 100%; No = 0%.",
      },
      {
        key: "toiletsCWSN",
        label: "CWSN toilets",
        rule: "≥ 1 accessible toilet = 100%; 0 = 0%.",
      },
      {
        key: "cwsnFacilities",
        label: "CWSN facilities",
        rule: "Yes = 100%; No = 0%.",
      },
    ],
  },
] as const;

export interface OfficialScoreComponentResult {
  id: ScoreComponentDoc["id"];
  title: string;
  weight: number;
  points: number | null; // weighted points earned (0..weight) when sufficient
  normalizedPct: number | null; // 0..100 when sufficient
  presentCount: number;
  requiredCount: number;
  missingFields: string[];
  insufficient: boolean; // true when > 50% of required fields are missing
}

export interface OfficialScoreResult {
  status: OfficialScoreStatus;
  eligible: boolean;
  score: number | null; // 0..100 integer when scored, else null
  outOf: 100;
  label: string | null; // e.g. "78/100" | "Insufficient official data" | null
  sourceLabel: "Official";
  displayLabel: string; // "Official — based on UDISE+/CBSE data"
  methodologyVersion: string;
  academicYear?: string;
  source?: Exclude<FactSource, "SCHOOL_SUBMITTED">;
  components: OfficialScoreComponentResult[];
  insufficientComponents: string[];
  detail: string;
}

export type ParentScoreResult =
  | {
      kind: "none";
      reviewCount: 0;
      average: null;
      label: null;
      sourceLabel: "Parent-reported";
    }
  | {
      kind: "count_only";
      reviewCount: number;
      average: null;
      label: string;
      sourceLabel: "Parent-reported";
    }
  | {
      kind: "score";
      reviewCount: number;
      average: number;
      label: string;
      sourceLabel: "Parent-reported";
    };

export interface RatioOrTeacherMetric {
  label: "PTR" | "Teachers";
  value: string;
  sourceLabel: "Official";
}

function clamp01(val: number): number {
  if (!Number.isFinite(val)) return 0;
  return Math.max(0, Math.min(1, val));
}

function hasNum(val: unknown): val is number {
  return typeof val === "number" && Number.isFinite(val);
}

function hasBool(val: unknown): val is boolean {
  return typeof val === "boolean";
}

interface MetricEval {
  label: string;
  score: number | null; // null = missing (never imputed)
}

function evaluateComponents(
  fields: SchoolFactsFields
): OfficialScoreComponentResult[] {
  const enrolment =
    hasNum(fields.enrolmentTotal) && fields.enrolmentTotal > 0
      ? fields.enrolmentTotal
      : undefined;
  const teachers =
    hasNum(fields.teachersTotal) && fields.teachersTotal >= 0
      ? fields.teachersTotal
      : undefined;
  const classrooms =
    hasNum(fields.classrooms) && fields.classrooms >= 0
      ? fields.classrooms
      : undefined;

  // Derived PTR only when both valid enrolment & teachers > 0
  const ptrVal = hasNum(fields.ptr)
    ? fields.ptr
    : enrolment !== undefined && teachers !== undefined && teachers > 0
      ? enrolment / teachers
      : undefined;

  // 1. Teachers & staffing (weight 30)
  const staffingMetrics: MetricEval[] = [
    {
      label: "PTR",
      score:
        ptrVal === undefined
          ? null
          : ptrVal <= 20
            ? 1
            : ptrVal > 40
              ? 0
              : clamp01((40 - ptrVal) / 20),
    },
    {
      label: "Trained teachers (%)",
      score: hasNum(fields.teachersTrainedPct)
        ? clamp01(fields.teachersTrainedPct / 100)
        : null,
    },
    {
      label: "Teacher count per section",
      score:
        teachers !== undefined && classrooms !== undefined && classrooms > 0
          ? (() => {
              const ratio = teachers / classrooms;
              if (ratio >= 1.5) return 1;
              if (ratio <= 0.5) return 0;
              return clamp01((ratio - 0.5) / 1.0);
            })()
          : null,
    },
  ];

  // 2. Infrastructure & safety (weight 30)
  const hasAnyToilets =
    hasNum(fields.toiletsBoys) ||
    hasNum(fields.toiletsGirls) ||
    hasNum(fields.toiletsCWSN);
  const totalToilets =
    (hasNum(fields.toiletsBoys) ? fields.toiletsBoys : 0) +
    (hasNum(fields.toiletsGirls) ? fields.toiletsGirls : 0) +
    (hasNum(fields.toiletsCWSN) ? fields.toiletsCWSN : 0);

  const infraMetrics: MetricEval[] = [
    {
      label: "Campus area per student",
      score:
        hasNum(fields.campusAreaSqm) && enrolment !== undefined
          ? (() => {
              const areaPerStudent = fields.campusAreaSqm / enrolment;
              if (areaPerStudent >= 10) return 1;
              if (areaPerStudent <= 2) return 0;
              return clamp01((areaPerStudent - 2) / 8);
            })()
          : null,
    },
    {
      label: "Classrooms",
      score:
        classrooms === undefined
          ? null
          : enrolment !== undefined
            ? classrooms <= 0
              ? 0
              : (() => {
                  const spc = enrolment / classrooms;
                  if (spc <= 30) return 1;
                  if (spc >= 50) return 0;
                  return clamp01((50 - spc) / 20);
                })()
            : clamp01(classrooms / 20),
    },
    {
      label: "Toilets per student",
      score:
        hasAnyToilets && enrolment !== undefined
          ? totalToilets <= 0
            ? 0
            : (() => {
                const spt = enrolment / totalToilets;
                if (spt <= 40) return 1;
                if (spt >= 80) return 0;
                return clamp01((80 - spt) / 40);
              })()
          : null,
    },
    {
      label: "Drinking water",
      score: hasBool(fields.drinkingWater) ? (fields.drinkingWater ? 1 : 0) : null,
    },
    {
      label: "Electricity",
      score: hasBool(fields.electricity) ? (fields.electricity ? 1 : 0) : null,
    },
    {
      label: "Boundary wall",
      score: hasBool(fields.boundaryWall) ? (fields.boundaryWall ? 1 : 0) : null,
    },
    {
      label: "CCTV surveillance",
      score: hasBool(fields.cctv) ? (fields.cctv ? 1 : 0) : null,
    },
    {
      label: "Fire safety",
      score: hasBool(fields.fireSafety) ? (fields.fireSafety ? 1 : 0) : null,
    },
  ];

  // 3. Learning resources (weight 25)
  const learningMetrics: MetricEval[] = [
    {
      label: "Library",
      score: hasBool(fields.library) ? (fields.library ? 1 : 0) : null,
    },
    {
      label: "Computers per student",
      score:
        hasNum(fields.computers) && enrolment !== undefined
          ? fields.computers <= 0
            ? 0
            : (() => {
                const spc = enrolment / fields.computers;
                if (spc <= 15) return 1;
                if (spc >= 50) return 0;
                return clamp01((50 - spc) / 35);
              })()
          : null,
    },
    {
      label: "Internet access",
      score: hasBool(fields.internet) ? (fields.internet ? 1 : 0) : null,
    },
    {
      label: "Laboratories",
      score: hasNum(fields.labs)
        ? fields.labs >= 3
          ? 1
          : fields.labs === 2
            ? 0.75
            : fields.labs === 1
              ? 0.5
              : 0
        : null,
    },
    {
      label: "Playground",
      score: hasBool(fields.playground) ? (fields.playground ? 1 : 0) : null,
    },
  ];

  // 4. Accessibility & inclusion (weight 15)
  const accessibilityMetrics: MetricEval[] = [
    {
      label: "Ramps",
      score: hasBool(fields.ramps) ? (fields.ramps ? 1 : 0) : null,
    },
    {
      label: "CWSN toilets",
      score: hasNum(fields.toiletsCWSN) ? (fields.toiletsCWSN >= 1 ? 1 : 0) : null,
    },
    {
      label: "CWSN facilities",
      score: hasBool(fields.cwsnFacilities)
        ? fields.cwsnFacilities
          ? 1
          : 0
        : null,
    },
  ];

  const bundles: Array<{ doc: ScoreComponentDoc; metrics: MetricEval[] }> = [
    { doc: SCORE_METHODOLOGY_COMPONENTS[0]!, metrics: staffingMetrics },
    { doc: SCORE_METHODOLOGY_COMPONENTS[1]!, metrics: infraMetrics },
    { doc: SCORE_METHODOLOGY_COMPONENTS[2]!, metrics: learningMetrics },
    { doc: SCORE_METHODOLOGY_COMPONENTS[3]!, metrics: accessibilityMetrics },
  ];

  return bundles.map(({ doc, metrics }) => {
    const requiredCount = metrics.length;
    const present = metrics.filter((m) => m.score !== null);
    const missingFields = metrics
      .filter((m) => m.score === null)
      .map((m) => m.label);
    const missingRatio = (requiredCount - present.length) / requiredCount;
    const insufficient = missingRatio > 0.5;

    if (insufficient || present.length === 0) {
      return {
        id: doc.id,
        title: doc.title,
        weight: doc.weight,
        points: null,
        normalizedPct: null,
        presentCount: present.length,
        requiredCount,
        missingFields,
        insufficient: true,
      };
    }

    const avgNormalized =
      present.reduce((sum, m) => sum + (m.score ?? 0), 0) / present.length;
    const points = Math.round(avgNormalized * doc.weight * 10) / 10;

    return {
      id: doc.id,
      title: doc.title,
      weight: doc.weight,
      points,
      normalizedPct: Math.round(avgNormalized * 100),
      presentCount: present.length,
      requiredCount,
      missingFields,
      insufficient: false,
    };
  });
}

/**
 * Computes the 0–100 official school score strictly from official
 * UDISE+ or CBSE_DISCLOSURE facts. Never uses SCHOOL_SUBMITTED figures
 * or parent reviews. Never imputes missing data.
 */
export function computeOfficialScoreFromFacts(
  factRecords: SchoolFactsRecord[] | undefined
): OfficialScoreResult {
  const officialOnly = (factRecords ?? []).filter(
    (rec): rec is SchoolFactsRecord & { source: "UDISE+" | "CBSE_DISCLOSURE" } =>
      rec.source === "UDISE+" || rec.source === "CBSE_DISCLOSURE"
  );

  if (officialOnly.length === 0) {
    return {
      status: "no_official_facts",
      eligible: false,
      score: null,
      outOf: 100,
      label: null,
      sourceLabel: "Official",
      displayLabel: OFFICIAL_SCORE_DISPLAY_LABEL,
      methodologyVersion: METHODOLOGY_VERSION,
      components: [],
      insufficientComponents: [],
      detail:
        "No UDISE+ or CBSE disclosure facts available yet. No official score is shown.",
    };
  }

  const grouped = groupSchoolFactsByYear(officialOnly);
  const primary = grouped[0]!.primary;
  const officialSource =
    primary.source === "CBSE_DISCLOSURE" ? "CBSE_DISCLOSURE" : "UDISE+";

  const components = evaluateComponents(primary.fields);
  const insufficientComponents = components
    .filter((c) => c.insufficient)
    .map((c) => c.title);

  if (insufficientComponents.length > 0) {
    return {
      status: "insufficient_data",
      eligible: false,
      score: null,
      outOf: 100,
      label: "Insufficient official data",
      sourceLabel: "Official",
      displayLabel: OFFICIAL_SCORE_DISPLAY_LABEL,
      methodologyVersion: METHODOLOGY_VERSION,
      academicYear: primary.academicYear,
      source: officialSource,
      components,
      insufficientComponents,
      detail: `Insufficient official data: more than 50% of required fields are missing in ${insufficientComponents.join(", ")}.`,
    };
  }

  const rawTotal = components.reduce((sum, c) => sum + (c.points ?? 0), 0);
  const score = Math.max(0, Math.min(100, Math.round(rawTotal)));

  return {
    status: "scored",
    eligible: true,
    score,
    outOf: 100,
    label: `${score}/100`,
    sourceLabel: "Official",
    displayLabel: OFFICIAL_SCORE_DISPLAY_LABEL,
    methodologyVersion: METHODOLOGY_VERSION,
    academicYear: primary.academicYear,
    source: officialSource,
    components,
    insufficientComponents: [],
    detail: `${OFFICIAL_SCORE_DISPLAY_LABEL} (${primary.academicYear} · v${METHODOLOGY_VERSION}). Never includes parent reviews.`,
  };
}

export function extractValidRating(
  docData: Record<string, unknown>
): number | null {
  const candidates = [
    docData.rating,
    docData.overallRating,
    docData.parentRating,
  ];
  for (const raw of candidates) {
    if (
      typeof raw === "number" &&
      Number.isFinite(raw) &&
      raw >= 1 &&
      raw <= 5
    ) {
      return raw;
    }
  }
  return null;
}

export function extractPtrValue(
  docData: Record<string, unknown>,
  totalTeachers?: number
): number | null {
  const rawPtr = docData.ptr ?? docData.pupilTeacherRatio;
  if (typeof rawPtr === "number" && Number.isFinite(rawPtr) && rawPtr > 0) {
    return Math.round(rawPtr);
  }
  const infra =
    docData.infrastructure && typeof docData.infrastructure === "object"
      ? (docData.infrastructure as Record<string, unknown>)
      : null;
  const infraPtr = infra?.ptr ?? infra?.pupilTeacherRatio;
  if (
    typeof infraPtr === "number" &&
    Number.isFinite(infraPtr) &&
    infraPtr > 0
  ) {
    return Math.round(infraPtr);
  }

  const rawStudents =
    docData.totalStudents ??
    infra?.totalStudents ??
    docData.enrollment ??
    infra?.enrollment;
  if (
    typeof rawStudents === "number" &&
    Number.isFinite(rawStudents) &&
    rawStudents > 0 &&
    typeof totalTeachers === "number" &&
    Number.isFinite(totalTeachers) &&
    totalTeachers > 0
  ) {
    return Math.round(rawStudents / totalTeachers);
  }
  return null;
}

export function computeParentScoreSummary(params: {
  reviewCount: number;
  averageRating?: number | null;
}): ParentScoreResult {
  const count =
    Number.isFinite(params.reviewCount) && params.reviewCount > 0
      ? Math.floor(params.reviewCount)
      : 0;

  if (count === 0) {
    return {
      kind: "none",
      reviewCount: 0,
      average: null,
      label: null,
      sourceLabel: "Parent-reported",
    };
  }

  const avg = params.averageRating;
  const hasValidAvg =
    typeof avg === "number" && Number.isFinite(avg) && avg >= 1 && avg <= 5;

  // Edge rule: when n < 5, NEVER show a numeric score — show "Not enough reviews yet (n of 5)".
  if (count < MIN_REVIEWS_FOR_PARENT_SCORE || !hasValidAvg) {
    return {
      kind: "count_only",
      reviewCount: count,
      average: null,
      label: `Not enough reviews yet (${count} of ${MIN_REVIEWS_FOR_PARENT_SCORE})`,
      sourceLabel: "Parent-reported",
    };
  }

  const rounded = Math.round(avg * 100) / 100;
  return {
    kind: "score",
    reviewCount: count,
    average: rounded,
    label: `${rounded.toFixed(2)}/5`,
    sourceLabel: "Parent-reported",
  };
}

export function getRatioOrTeacherMetric(params: {
  ptr?: number | null;
  totalTeachers?: number | null;
}): RatioOrTeacherMetric | null {
  if (
    typeof params.ptr === "number" &&
    Number.isFinite(params.ptr) &&
    params.ptr > 0
  ) {
    return {
      label: "PTR",
      value: `${params.ptr}:1`,
      sourceLabel: "Official",
    };
  }
  if (
    typeof params.totalTeachers === "number" &&
    Number.isFinite(params.totalTeachers) &&
    params.totalTeachers > 0
  ) {
    return {
      label: "Teachers",
      value: params.totalTeachers.toLocaleString("en-IN"),
      sourceLabel: "Official",
    };
  }
  return null;
}

export function getClaimStatusBadge(
  claimStatus: School["claimStatus"] | undefined
): { label: string; sourceLabel: "Official" } {
  if (claimStatus === "verified") {
    return { label: "Verified", sourceLabel: "Official" };
  }
  if (claimStatus === "claimed") {
    return { label: "Claimed", sourceLabel: "Official" };
  }
  return { label: "Unclaimed", sourceLabel: "Official" };
}
