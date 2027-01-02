import assert from "node:assert/strict";
import {
  DEFAULT_FIT_PROFILE,
  buildFitSearchParams,
  computeFitRanking,
  hasPositiveWeight,
  parseFitProfileFromParams,
} from "../src/lib/fit/fit-score";
import type { PublicSchoolCardData } from "../src/lib/fees/school-card-summary";
import type { OfficialScoreResult } from "../src/lib/schools/scores";

function makeOfficialScore(
  teachingPct: number | null,
  safetyPct: number | null
): OfficialScoreResult {
  return {
    status: "scored",
    eligible: true,
    score: 75,
    outOf: 100,
    label: "75/100",
    sourceLabel: "Official",
    displayLabel: "Official — based on UDISE+/CBSE data",
    methodologyVersion: "1.0.0",
    components: [
      {
        id: "teachers_staffing",
        title: "Teachers & staffing",
        weight: 30,
        points: teachingPct === null ? null : (teachingPct / 100) * 30,
        normalizedPct: teachingPct,
        presentCount: teachingPct === null ? 0 : 3,
        requiredCount: 3,
        missingFields: [],
        insufficient: teachingPct === null,
      },
      {
        id: "infrastructure_safety",
        title: "Infrastructure & safety",
        weight: 30,
        points: safetyPct === null ? null : (safetyPct / 100) * 30,
        normalizedPct: safetyPct,
        presentCount: safetyPct === null ? 0 : 7,
        requiredCount: 7,
        missingFields: [],
        insufficient: safetyPct === null,
      },
    ],
    insufficientComponents: [],
    detail: "",
  };
}

function makeSchool(
  overrides: Partial<PublicSchoolCardData> & { slug: string; name: string }
): PublicSchoolCardData {
  return {
    id: overrides.slug,
    board: "CBSE",
    medium: "English",
    city: "Anand",
    frcNotApplicable: false,
    feeSummary: null,
    hasParentReportedData: false,
    scheduleCount: 0,
    ...overrides,
  };
}

// 1. All-zero weights fails validation
{
  const zeroWeights = {
    budget: 0,
    teaching: 0,
    safety: 0,
    commute: 0,
    activities: 0,
    lowPressure: 0,
  };
  assert.equal(hasPositiveWeight(zeroWeights), false);
  const res = computeFitRanking({
    schools: [makeSchool({ slug: "a", name: "Alpha" })],
    profile: { weights: zeroWeights, filters: DEFAULT_FIT_PROFILE.filters },
  });
  assert.equal(res.valid, false);
  assert.ok(res.error && res.error.includes("above 0"));
  assert.equal(res.ranked.length, 0);
}

// 2. Exact weighted 0-100 score calculation and descending ranking
{
  const budgetFriendly = makeSchool({
    slug: "budget",
    name: "Budget High School",
    feeSummary: { minFee: 20000, maxFee: 20000, year: "2025-26", groupCount: 1 },
    feeGapPct: 0,
    parentDimensions: { teachingQuality: 5, safety: 3, activities: 4 },
    officialScore: makeOfficialScore(100, 50),
  });
  const expensive = makeSchool({
    slug: "expensive",
    name: "Expensive Academy",
    feeSummary: { minFee: 100000, maxFee: 100000, year: "2025-26", groupCount: 1 },
    feeGapPct: 30,
    parentDimensions: { teachingQuality: 1, safety: 5, activities: 2 },
    officialScore: makeOfficialScore(0, 100),
  });

  const res = computeFitRanking({
    schools: [expensive, budgetFriendly],
    profile: {
      weights: {
        budget: 5,
        teaching: 5,
        safety: 0,
        commute: 0,
        activities: 0,
        lowPressure: 0,
      },
      filters: DEFAULT_FIT_PROFILE.filters,
    },
  });

  assert.equal(res.valid, true);
  assert.equal(res.ranked.length, 2);
  assert.equal(res.ranked[0]!.school.slug, "budget");
  assert.equal(res.ranked[0]!.rank, 1);
  assert.equal(res.ranked[0]!.fitScore, 100);
  assert.ok(res.ranked[0]!.highlights.includes("Low fee gap"));
  assert.ok(res.ranked[0]!.highlights.includes("High parent teaching score"));

  assert.equal(res.ranked[1]!.school.slug, "expensive");
  assert.equal(res.ranked[1]!.rank, 2);
  assert.equal(res.ranked[1]!.fitScore, 0);
}

// 3. Missing factors are excluded and renormalised over active weights (never scored as 0)
{
  const partialSchool = makeSchool({
    slug: "partial",
    name: "Partial Data School",
    parentDimensions: { teachingQuality: 5 }, // normalized = 1.0
    // No fee data, no safety data, no coordinates, no activities, no pressure
  });

  const res = computeFitRanking({
    schools: [partialSchool],
    profile: {
      weights: {
        budget: 5,
        teaching: 2,
        safety: 4,
        commute: 3,
        activities: 2,
        lowPressure: 1,
      },
      filters: DEFAULT_FIT_PROFILE.filters,
    },
    userCoords: null,
  });

  assert.equal(res.valid, true);
  const entry = res.ranked[0]!;
  // Only teaching is present (weight 2, normalized 1.0) -> 100, NOT diluted by missing factors
  assert.equal(entry.fitScore, 100);
  assert.equal(entry.activeWeightUsed, 2);
  assert.equal(entry.totalRequestedWeight, 17);
  assert.ok(
    entry.excludedNotes.includes("Distance unavailable — commute excluded")
  );
  assert.ok(entry.excludedNotes.includes("Fee data unavailable — budget excluded"));
}

// 4. School with no parent reviews uses official score only for teaching/safety with note
{
  const officialOnly = makeSchool({
    slug: "official-only",
    name: "Official Only School",
    officialScore: makeOfficialScore(80, 60),
    // No parentDimensions
  });

  const res = computeFitRanking({
    schools: [officialOnly],
    profile: {
      weights: {
        budget: 0,
        teaching: 4,
        safety: 4,
        commute: 0,
        activities: 0,
        lowPressure: 0,
      },
      filters: DEFAULT_FIT_PROFILE.filters,
    },
  });

  const entry = res.ranked[0]!;
  assert.equal(entry.fitScore, 70); // average of 80% and 60%
  assert.ok(
    entry.excludedNotes.includes(
      "Teaching from official score only (no parent reviews)"
    )
  );
  assert.ok(
    entry.excludedNotes.includes(
      "Safety from official score only (no parent reviews)"
    )
  );
}

// 5. Missing user/school coordinates excludes commute cleanly; present coords scores distance
{
  const withCoords = makeSchool({
    slug: "near",
    name: "Near School",
    lat: 22.5645,
    lng: 72.9289,
  });
  const withoutCoords = makeSchool({
    slug: "no-coords",
    name: "No Coords School",
  });

  // Without user coords
  const noUser = computeFitRanking({
    schools: [withCoords],
    profile: {
      weights: {
        budget: 0,
        teaching: 0,
        safety: 0,
        commute: 5,
        activities: 0,
        lowPressure: 0,
      },
      filters: DEFAULT_FIT_PROFILE.filters,
    },
    userCoords: null,
  });
  assert.equal(noUser.ranked[0]!.fitScore, null);
  assert.ok(
    noUser.ranked[0]!.excludedNotes.includes(
      "Distance unavailable — commute excluded"
    )
  );

  // With user coords matching near school exactly (0 km => 100)
  const withUser = computeFitRanking({
    schools: [withoutCoords, withCoords],
    profile: {
      weights: {
        budget: 0,
        teaching: 0,
        safety: 0,
        commute: 5,
        activities: 0,
        lowPressure: 0,
      },
      filters: DEFAULT_FIT_PROFILE.filters,
    },
    userCoords: { lat: 22.5645, lng: 72.9289 },
  });
  assert.equal(withUser.ranked[0]!.school.slug, "near");
  assert.equal(withUser.ranked[0]!.fitScore, 100);
  assert.equal(withUser.ranked[1]!.school.slug, "no-coords");
  assert.equal(withUser.ranked[1]!.fitScore, null);
}

// 6. Empty filter state provides "Relax one filter" suggestions with accurate counts
{
  const schools = [
    makeSchool({
      slug: "cbse-eng-low",
      name: "CBSE English",
      board: "CBSE",
      medium: "English",
      feeSummary: { minFee: 40000, maxFee: 50000, year: "2025-26", groupCount: 1 },
    }),
    makeSchool({
      slug: "gseb-guj-low",
      name: "GSEB Gujarati",
      board: "GSEB",
      medium: "Gujarati",
      feeSummary: { minFee: 20000, maxFee: 25000, year: "2025-26", groupCount: 1 },
    }),
  ];

  const res = computeFitRanking({
    schools,
    profile: {
      weights: DEFAULT_FIT_PROFILE.weights,
      filters: {
        board: "ICSE",
        medium: "English",
        maxFee: 30000,
        maxDistanceKm: null,
      },
    },
  });

  assert.equal(res.valid, true);
  assert.equal(res.filteredCount, 0);
  assert.equal(res.ranked.length, 0);
  assert.ok(res.relaxSuggestions.length >= 2);
  const boardSuggestion = res.relaxSuggestions.find(
    (s) => s.filterKey === "board"
  );
  assert.equal(boardSuggestion?.resultingCount, 0);
}

// 7. Relax single filter reveals real matching count
{
  const schools = [
    makeSchool({
      slug: "cbse-eng",
      name: "CBSE English",
      board: "CBSE",
      medium: "English",
      feeSummary: { minFee: 25000, maxFee: 30000, year: "2025-26", groupCount: 1 },
    }),
  ];
  const res = computeFitRanking({
    schools,
    profile: {
      weights: DEFAULT_FIT_PROFILE.weights,
      filters: {
        board: "ICSE",
        medium: "English",
        maxFee: 50000,
        maxDistanceKm: null,
      },
    },
  });
  const boardSuggestion = res.relaxSuggestions.find(
    (s) => s.filterKey === "board"
  );
  assert.equal(boardSuggestion?.resultingCount, 1);
}

// 8. URL query params round-trip
{
  const original = {
    weights: {
      budget: 5,
      teaching: 3,
      safety: 4,
      commute: 1,
      activities: 2,
      lowPressure: 0,
    },
    filters: {
      board: "CBSE",
      medium: "English",
      maxFee: 60000,
      maxDistanceKm: 8,
    },
  };
  const qs = buildFitSearchParams(original);
  const parsed = parseFitProfileFromParams(qs);
  assert.equal(parsed.hasExplicitParams, true);
  assert.deepEqual(parsed.profile, original);
}

// 9. Low academic pressure is preference-only and scored inverted (lower pressure = higher fit)
{
  const calm = makeSchool({
    slug: "calm",
    name: "Calm School",
    parentAcademicPressureAvg: 1,
  });
  const intense = makeSchool({
    slug: "intense",
    name: "Intense School",
    parentAcademicPressureAvg: 5,
  });
  const res = computeFitRanking({
    schools: [intense, calm],
    profile: {
      weights: {
        budget: 0,
        teaching: 0,
        safety: 0,
        commute: 0,
        activities: 0,
        lowPressure: 5,
      },
      filters: DEFAULT_FIT_PROFILE.filters,
    },
  });
  assert.equal(res.ranked[0]!.school.slug, "calm");
  assert.equal(res.ranked[0]!.fitScore, 100);
  assert.equal(res.ranked[1]!.school.slug, "intense");
  assert.equal(res.ranked[1]!.fitScore, 0);
}

console.log("fit-score.test.ts passed");
