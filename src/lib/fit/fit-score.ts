import { computeDistanceKm } from "@/lib/compare/compare-selection";
import type { PublicSchoolCardData } from "@/lib/fees/school-card-summary";

export const FIT_STORAGE_KEY = "shalacheck_fit_profile_v1";

export type FitFactorKey =
  | "budget"
  | "teaching"
  | "safety"
  | "commute"
  | "activities"
  | "lowPressure";

export interface FitWeights {
  budget: number;
  teaching: number;
  safety: number;
  commute: number;
  activities: number;
  lowPressure: number;
}

export interface FitFilters {
  board: string;
  medium: string;
  maxFee: number | null;
  maxDistanceKm: number | null;
}

export interface FitProfile {
  weights: FitWeights;
  filters: FitFilters;
}

export const FIT_FACTOR_META: ReadonlyArray<{
  key: FitFactorKey;
  param: string;
  label: string;
  hint: string;
}> = [
  {
    key: "budget",
    param: "w_budget",
    label: "Budget & value",
    hint: "Lower approved annual fees and smaller parent-reported fee gaps",
  },
  {
    key: "teaching",
    param: "w_teaching",
    label: "Teaching",
    hint: "Parent teaching rating & official teachers/staffing component",
  },
  {
    key: "safety",
    param: "w_safety",
    label: "Safety",
    hint: "Parent safety rating & official infrastructure/safety component",
  },
  {
    key: "commute",
    param: "w_commute",
    label: "Commute",
    hint: "Distance from your current location (requires location access)",
  },
  {
    key: "activities",
    param: "w_activities",
    label: "Activities & sports",
    hint: "Parent activities rating, listed activities, and playground",
  },
  {
    key: "lowPressure",
    param: "w_pressure",
    label: "Low academic pressure",
    hint: "Preference only — never part of Official or Parent quality scores",
  },
];

export const DEFAULT_FIT_WEIGHTS: FitWeights = {
  budget: 3,
  teaching: 4,
  safety: 4,
  commute: 2,
  activities: 2,
  lowPressure: 1,
};

export const DEFAULT_FIT_FILTERS: FitFilters = {
  board: "",
  medium: "",
  maxFee: null,
  maxDistanceKm: null,
};

export const DEFAULT_FIT_PROFILE: FitProfile = {
  weights: DEFAULT_FIT_WEIGHTS,
  filters: DEFAULT_FIT_FILTERS,
};

export interface FitFactorEvaluation {
  key: FitFactorKey;
  label: string;
  weight: number;
  normalized: number | null; // 0..1 when available, null when excluded
  source: "parent" | "official" | "both" | "location" | "unavailable";
  note: string;
  highlight?: string;
}

export interface RankedSchoolFit {
  school: PublicSchoolCardData;
  rank: number;
  fitScore: number | null; // 0..100 integer when at least 1 weighted factor exists
  activeWeightUsed: number;
  totalRequestedWeight: number;
  factors: FitFactorEvaluation[];
  highlights: string[];
  excludedNotes: string[];
  distanceKm: number | null;
}

export interface RelaxFilterSuggestion {
  filterKey: keyof FitFilters;
  label: string;
  resultingCount: number;
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

function clampWeight(raw: string | number | null | undefined, fallback: number): number {
  if (raw === null || raw === undefined || raw === "") return fallback;
  const num = typeof raw === "number" ? raw : Number.parseInt(String(raw), 10);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(5, Math.round(num)));
}

function parsePositiveNum(raw: string | null | undefined): number | null {
  if (!raw || !raw.trim()) return null;
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num <= 0) return null;
  return num;
}

export function hasPositiveWeight(weights: FitWeights): boolean {
  return (
    weights.budget > 0 ||
    weights.teaching > 0 ||
    weights.safety > 0 ||
    weights.commute > 0 ||
    weights.activities > 0 ||
    weights.lowPressure > 0
  );
}

function getOfficialComponentPct(
  school: PublicSchoolCardData,
  componentId: "teachers_staffing" | "infrastructure_safety"
): number | null {
  const comp = school.officialScore?.components.find((c) => c.id === componentId);
  if (!comp || comp.insufficient || comp.normalizedPct === null) return null;
  return comp.normalizedPct;
}

function getFeeMidpoint(school: PublicSchoolCardData): number | null {
  if (!school.feeSummary) return null;
  return (school.feeSummary.minFee + school.feeSummary.maxFee) / 2;
}

export function schoolMatchesFitFilters(
  school: PublicSchoolCardData,
  filters: FitFilters,
  userCoords: { lat: number; lng: number } | null
): boolean {
  if (filters.board && school.board.toLowerCase() !== filters.board.toLowerCase()) {
    return false;
  }
  if (filters.medium && school.medium.toLowerCase() !== filters.medium.toLowerCase()) {
    return false;
  }
  if (filters.maxFee !== null) {
    // Schools without fee data do not match an explicit max-fee constraint.
    if (!school.feeSummary) return false;
    if (school.feeSummary.minFee > filters.maxFee) return false;
  }
  if (filters.maxDistanceKm !== null && userCoords !== null) {
    if (typeof school.lat !== "number" || typeof school.lng !== "number") {
      return false;
    }
    const km = computeDistanceKm(
      userCoords.lat,
      userCoords.lng,
      school.lat,
      school.lng
    );
    if (km > filters.maxDistanceKm) return false;
  }
  return true;
}

function getCatalogFeeBounds(
  schools: ReadonlyArray<PublicSchoolCardData>
): { min: number; max: number } | null {
  const mids = schools
    .map(getFeeMidpoint)
    .filter((v): v is number => v !== null && v > 0);
  if (mids.length === 0) return null;
  return { min: Math.min(...mids), max: Math.max(...mids) };
}

export function computeFitRanking(params: {
  schools: ReadonlyArray<PublicSchoolCardData>;
  profile: FitProfile;
  userCoords?: { lat: number; lng: number } | null;
}): {
  valid: boolean;
  error?: string;
  filteredCount: number;
  ranked: RankedSchoolFit[];
  relaxSuggestions: RelaxFilterSuggestion[];
} {
  const { schools, profile, userCoords = null } = params;
  const { weights, filters } = profile;

  if (!hasPositiveWeight(weights)) {
    return {
      valid: false,
      error: "Set at least one priority weight above 0 to calculate school fit.",
      filteredCount: 0,
      ranked: [],
      relaxSuggestions: [],
    };
  }

  const feeBounds = getCatalogFeeBounds(schools);
  const matching = schools.filter((s) =>
    schoolMatchesFitFilters(s, filters, userCoords)
  );

  if (matching.length === 0) {
    return {
      valid: true,
      filteredCount: 0,
      ranked: [],
      relaxSuggestions: getRelaxFilterSuggestions(filters, schools, userCoords),
    };
  }

  const totalRequestedWeight =
    weights.budget +
    weights.teaching +
    weights.safety +
    weights.commute +
    weights.activities +
    weights.lowPressure;

  const entries: RankedSchoolFit[] = matching.map((school) => {
    const factors: FitFactorEvaluation[] = [];
    const highlights: string[] = [];
    const excludedNotes: string[] = [];

    // 1. Budget
    {
      const midFee = getFeeMidpoint(school);
      const hasFee = midFee !== null && feeBounds !== null;
      const feeNorm = hasFee
        ? feeBounds!.max === feeBounds!.min
          ? 0.8
          : clamp01(1 - (midFee! - feeBounds!.min) / (feeBounds!.max - feeBounds!.min))
        : null;
      const gapNorm =
        typeof school.feeGapPct === "number" && Number.isFinite(school.feeGapPct)
          ? clamp01(1 - Math.max(0, school.feeGapPct) / 30)
          : null;

      let normalized: number | null = null;
      let note = "Fee data unavailable — budget excluded";
      let highlight: string | undefined;

      if (feeNorm !== null && gapNorm !== null) {
        normalized = clamp01(0.6 * feeNorm + 0.4 * gapNorm);
        note = "Official fee level + parent-reported fee gap";
        if (school.feeGapPct! <= 5) highlight = "Low fee gap";
        else if (feeNorm >= 0.7) highlight = "Budget-friendly fees";
      } else if (feeNorm !== null) {
        normalized = feeNorm;
        note = "Approved FRC fee range";
        if (feeNorm >= 0.7) highlight = "Budget-friendly fees";
      } else if (gapNorm !== null) {
        normalized = gapNorm;
        note = "Parent-reported fee gap";
        if (school.feeGapPct! <= 5) highlight = "Low fee gap";
      }

      if (weights.budget > 0) {
        if (normalized === null) excludedNotes.push(note);
        else if (highlight) highlights.push(highlight);
      }

      factors.push({
        key: "budget",
        label: "Budget & value",
        weight: weights.budget,
        normalized,
        source: normalized === null ? "unavailable" : gapNorm !== null && feeNorm !== null ? "both" : feeNorm !== null ? "official" : "parent",
        note,
        highlight,
      });
    }

    // 2. Teaching
    {
      const parentVal = school.parentDimensions?.teachingQuality;
      const parentNorm =
        typeof parentVal === "number" && parentVal >= 1 && parentVal <= 5
          ? clamp01((parentVal - 1) / 4)
          : null;
      const officialPct = getOfficialComponentPct(school, "teachers_staffing");
      const officialNorm = officialPct !== null ? clamp01(officialPct / 100) : null;

      let normalized: number | null = null;
      let source: FitFactorEvaluation["source"] = "unavailable";
      let note = "Teaching data unavailable — excluded";
      let highlight: string | undefined;

      if (parentNorm !== null && officialNorm !== null) {
        normalized = 0.5 * parentNorm + 0.5 * officialNorm;
        source = "both";
        note = `Parent teaching (${parentVal!.toFixed(2)}/5) + official staffing (${officialPct}%)`;
        if (parentNorm >= 0.7) highlight = "High parent teaching score";
        else if (officialNorm >= 0.75) highlight = "Strong official staffing";
      } else if (parentNorm !== null) {
        normalized = parentNorm;
        source = "parent";
        note = `Parent teaching (${parentVal!.toFixed(2)}/5)`;
        if (parentNorm >= 0.7) highlight = "High parent teaching score";
      } else if (officialNorm !== null) {
        normalized = officialNorm;
        source = "official";
        note = "Teaching from official score only (no parent reviews)";
        if (officialNorm >= 0.7) highlight = "Strong official staffing (no parent reviews)";
      }

      if (weights.teaching > 0) {
        if (normalized === null) {
          excludedNotes.push(note);
        } else {
          if (source === "official") excludedNotes.push(note);
          if (highlight) highlights.push(highlight);
        }
      }

      factors.push({
        key: "teaching",
        label: "Teaching",
        weight: weights.teaching,
        normalized,
        source,
        note,
        highlight,
      });
    }

    // 3. Safety
    {
      const parentVal = school.parentDimensions?.safety;
      const parentNorm =
        typeof parentVal === "number" && parentVal >= 1 && parentVal <= 5
          ? clamp01((parentVal - 1) / 4)
          : null;
      const officialPct = getOfficialComponentPct(school, "infrastructure_safety");
      const officialNorm = officialPct !== null ? clamp01(officialPct / 100) : null;

      let normalized: number | null = null;
      let source: FitFactorEvaluation["source"] = "unavailable";
      let note = "Safety data unavailable — excluded";
      let highlight: string | undefined;

      if (parentNorm !== null && officialNorm !== null) {
        normalized = 0.5 * parentNorm + 0.5 * officialNorm;
        source = "both";
        note = `Parent safety (${parentVal!.toFixed(2)}/5) + official infra/safety (${officialPct}%)`;
        if (normalized >= 0.75) highlight = "High safety score";
      } else if (parentNorm !== null) {
        normalized = parentNorm;
        source = "parent";
        note = `Parent safety (${parentVal!.toFixed(2)}/5)`;
        if (parentNorm >= 0.7) highlight = "High parent safety rating";
      } else if (officialNorm !== null) {
        normalized = officialNorm;
        source = "official";
        note = "Safety from official score only (no parent reviews)";
        if (officialNorm >= 0.7) highlight = "Strong official safety score (no parent reviews)";
      }

      if (weights.safety > 0) {
        if (normalized === null) {
          excludedNotes.push(note);
        } else {
          if (source === "official") excludedNotes.push(note);
          if (highlight) highlights.push(highlight);
        }
      }

      factors.push({
        key: "safety",
        label: "Safety",
        weight: weights.safety,
        normalized,
        source,
        note,
        highlight,
      });
    }

    // 4. Commute
    const distanceKm =
      userCoords !== null &&
      typeof school.lat === "number" &&
      typeof school.lng === "number"
        ? computeDistanceKm(userCoords.lat, userCoords.lng, school.lat, school.lng)
        : null;
    {
      let normalized: number | null = null;
      let note = "Distance unavailable — commute excluded";
      let highlight: string | undefined;

      if (distanceKm !== null) {
        if (distanceKm <= 1) normalized = 1;
        else if (distanceKm >= 15) normalized = 0;
        else normalized = clamp01((15 - distanceKm) / 14);
        note = `${distanceKm.toFixed(1)} km from your location`;
        highlight = `${distanceKm.toFixed(1)} km away`;
      }

      if (weights.commute > 0) {
        if (normalized === null) excludedNotes.push(note);
        else if (highlight) highlights.push(highlight);
      }

      factors.push({
        key: "commute",
        label: "Commute",
        weight: weights.commute,
        normalized,
        source: normalized === null ? "unavailable" : "location",
        note,
        highlight,
      });
    }

    // 5. Activities
    {
      const parentVal = school.parentDimensions?.activities;
      const parentNorm =
        typeof parentVal === "number" && parentVal >= 1 && parentVal <= 5
          ? clamp01((parentVal - 1) / 4)
          : null;
      const officialNorm =
        typeof school.activitiesCount === "number"
          ? clamp01(school.activitiesCount / 5)
          : typeof school.keyFacilities?.playground === "boolean"
            ? school.keyFacilities.playground
              ? 0.6
              : 0.2
            : null;

      let normalized: number | null = null;
      let source: FitFactorEvaluation["source"] = "unavailable";
      let note = "Activities data unavailable — excluded";
      let highlight: string | undefined;

      if (parentNorm !== null && officialNorm !== null) {
        normalized = 0.6 * parentNorm + 0.4 * officialNorm;
        source = "both";
        note = "Parent activities rating + official facilities";
        if (normalized >= 0.7) highlight = "Strong activities & sports";
      } else if (parentNorm !== null) {
        normalized = parentNorm;
        source = "parent";
        note = `Parent activities (${parentVal!.toFixed(2)}/5)`;
        if (parentNorm >= 0.7) highlight = "Strong activities & sports";
      } else if (officialNorm !== null) {
        normalized = officialNorm;
        source = "official";
        note = "Official activities / playground data (no parent reviews)";
        if (officialNorm >= 0.6) highlight = "Playground / activities listed";
      }

      if (weights.activities > 0) {
        if (normalized === null) excludedNotes.push(note);
        else if (highlight) highlights.push(highlight);
      }

      factors.push({
        key: "activities",
        label: "Activities & sports",
        weight: weights.activities,
        normalized,
        source,
        note,
        highlight,
      });
    }

    // 6. Low academic pressure (preference only — never part of quality scores)
    {
      const pAvg = school.parentAcademicPressureAvg;
      const normalized =
        typeof pAvg === "number" && pAvg >= 1 && pAvg <= 5
          ? clamp01((5 - pAvg) / 4)
          : null;
      const note =
        normalized !== null
          ? `Academic pressure ${pAvg!.toFixed(1)}/5 (preference only)`
          : "Academic pressure data unavailable — excluded";
      const highlight =
        normalized !== null && normalized >= 0.65
          ? "Lower academic pressure"
          : undefined;

      if (weights.lowPressure > 0) {
        if (normalized === null) excludedNotes.push(note);
        else if (highlight) highlights.push(highlight);
      }

      factors.push({
        key: "lowPressure",
        label: "Low academic pressure",
        weight: weights.lowPressure,
        normalized,
        source: normalized === null ? "unavailable" : "parent",
        note,
        highlight,
      });
    }

    let weightedSum = 0;
    let activeWeightUsed = 0;
    for (const f of factors) {
      if (f.weight > 0 && f.normalized !== null) {
        weightedSum += f.weight * f.normalized;
        activeWeightUsed += f.weight;
      }
    }

    const fitScore =
      activeWeightUsed > 0
        ? Math.round((weightedSum / activeWeightUsed) * 100)
        : null;

    return {
      school,
      rank: 0,
      fitScore,
      activeWeightUsed,
      totalRequestedWeight,
      factors,
      highlights,
      excludedNotes,
      distanceKm,
    };
  });

  entries.sort((a, b) => {
    if (a.fitScore === null && b.fitScore === null) {
      return a.school.name.localeCompare(b.school.name);
    }
    if (a.fitScore === null) return 1;
    if (b.fitScore === null) return -1;
    if (b.fitScore !== a.fitScore) return b.fitScore - a.fitScore;
    return a.school.name.localeCompare(b.school.name);
  });

  const ranked = entries.map((entry, idx) => ({ ...entry, rank: idx + 1 }));

  return {
    valid: true,
    filteredCount: ranked.length,
    ranked,
    relaxSuggestions: [],
  };
}

export function getRelaxFilterSuggestions(
  filters: FitFilters,
  schools: ReadonlyArray<PublicSchoolCardData>,
  userCoords: { lat: number; lng: number } | null
): RelaxFilterSuggestion[] {
  const suggestions: RelaxFilterSuggestion[] = [];

  if (filters.board) {
    const count = schools.filter((s) =>
      schoolMatchesFitFilters(s, { ...filters, board: "" }, userCoords)
    ).length;
    suggestions.push({
      filterKey: "board",
      label: `Remove board filter (${filters.board})`,
      resultingCount: count,
    });
  }
  if (filters.medium) {
    const count = schools.filter((s) =>
      schoolMatchesFitFilters(s, { ...filters, medium: "" }, userCoords)
    ).length;
    suggestions.push({
      filterKey: "medium",
      label: `Remove medium filter (${filters.medium})`,
      resultingCount: count,
    });
  }
  if (filters.maxFee !== null) {
    const count = schools.filter((s) =>
      schoolMatchesFitFilters(s, { ...filters, maxFee: null }, userCoords)
    ).length;
    suggestions.push({
      filterKey: "maxFee",
      label: `Remove max fee filter (₹${filters.maxFee.toLocaleString("en-IN")})`,
      resultingCount: count,
    });
  }
  if (filters.maxDistanceKm !== null) {
    const count = schools.filter((s) =>
      schoolMatchesFitFilters(s, { ...filters, maxDistanceKm: null }, userCoords)
    ).length;
    suggestions.push({
      filterKey: "maxDistanceKm",
      label: `Remove max distance filter (${filters.maxDistanceKm} km)`,
      resultingCount: count,
    });
  }

  return suggestions.sort((a, b) => b.resultingCount - a.resultingCount);
}

export function parseFitProfileFromParams(
  raw:
    | URLSearchParams
    | Record<string, string | string[] | undefined>
    | undefined
): { profile: FitProfile; hasExplicitParams: boolean } {
  const get = (key: string): string | undefined => {
    if (!raw) return undefined;
    if (raw instanceof URLSearchParams) return raw.get(key) ?? undefined;
    const val = raw[key];
    return Array.isArray(val) ? val[0] : val;
  };

  const keys = [
    "w_budget",
    "w_teaching",
    "w_safety",
    "w_commute",
    "w_activities",
    "w_pressure",
    "board",
    "medium",
    "maxFee",
    "maxDist",
  ];
  const hasExplicitParams = keys.some((k) => get(k) !== undefined);

  const weights: FitWeights = {
    budget: clampWeight(get("w_budget"), DEFAULT_FIT_WEIGHTS.budget),
    teaching: clampWeight(get("w_teaching"), DEFAULT_FIT_WEIGHTS.teaching),
    safety: clampWeight(get("w_safety"), DEFAULT_FIT_WEIGHTS.safety),
    commute: clampWeight(get("w_commute"), DEFAULT_FIT_WEIGHTS.commute),
    activities: clampWeight(get("w_activities"), DEFAULT_FIT_WEIGHTS.activities),
    lowPressure: clampWeight(get("w_pressure"), DEFAULT_FIT_WEIGHTS.lowPressure),
  };

  const filters: FitFilters = {
    board: (get("board") ?? "").trim(),
    medium: (get("medium") ?? "").trim(),
    maxFee: parsePositiveNum(get("maxFee")),
    maxDistanceKm: parsePositiveNum(get("maxDist")),
  };

  return { profile: { weights, filters }, hasExplicitParams };
}

export function buildFitSearchParams(profile: FitProfile): URLSearchParams {
  const params = new URLSearchParams();
  params.set("w_budget", String(profile.weights.budget));
  params.set("w_teaching", String(profile.weights.teaching));
  params.set("w_safety", String(profile.weights.safety));
  params.set("w_commute", String(profile.weights.commute));
  params.set("w_activities", String(profile.weights.activities));
  params.set("w_pressure", String(profile.weights.lowPressure));

  if (profile.filters.board) params.set("board", profile.filters.board);
  if (profile.filters.medium) params.set("medium", profile.filters.medium);
  if (profile.filters.maxFee !== null) {
    params.set("maxFee", String(profile.filters.maxFee));
  }
  if (profile.filters.maxDistanceKm !== null) {
    params.set("maxDist", String(profile.filters.maxDistanceKm));
  }
  return params;
}
