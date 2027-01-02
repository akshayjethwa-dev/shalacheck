import assert from "node:assert/strict";
import {
  hasAnyOperationalExperience,
  operationalExperienceSchema,
  structuredReviewSchema,
} from "../src/lib/schemas/review";
import {
  computeOperationalExperienceAggregate,
  MIN_OPERATIONAL_SAMPLE_SIZE,
  sanitizeOperationalExperience,
} from "../src/lib/reviews/operational-aggregate";
import { computeReviewGroupAggregates } from "../src/lib/reviews/bayesian-aggregate";

let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

const BASE_REVIEW = {
  schoolSlug: "anand-public-school",
  role: "parent" as const,
  childClassBand: "primary" as const,
  yearsAtSchool: "current" as const,
  ratings: {
    teachingQuality: 4,
    teacherAttention: 4,
    safety: 5,
    infrastructure: 4,
  },
  wouldRecommend: "yes" as const,
  worksWell: "Teachers are responsive and classes stay well organized throughout the term.",
  couldBeBetter: "",
  language: "en" as const,
};

test("Full review accepts omitted or partial operational fields", () => {
  const withoutOp = structuredReviewSchema.safeParse(BASE_REVIEW);
  assert.equal(withoutOp.success, true);

  const withPartial = structuredReviewSchema.safeParse({
    ...BASE_REVIEW,
    operational: {
      commuteMinutes: 20,
      homeworkLoad: "moderate",
    },
  });
  assert.equal(withPartial.success, true);
});

test("Fee report requires at least one operational field and relaxes star/text minimums", () => {
  const missingOp = structuredReviewSchema.safeParse({
    schoolSlug: "anand-public-school",
    submissionKind: "fee_report",
    role: "parent",
    childClassBand: "primary",
    yearsAtSchool: "current",
    ratings: {},
    wouldRecommend: "yes",
    worksWell: "",
    couldBeBetter: "",
    language: "en",
  });
  assert.equal(missingOp.success, false);
  assert.equal(missingOp.error?.issues[0]?.path[0], "operational");

  const validFeeReport = structuredReviewSchema.safeParse({
    schoolSlug: "anand-public-school",
    submissionKind: "fee_report",
    role: "parent",
    childClassBand: "primary",
    yearsAtSchool: "current",
    ratings: {},
    operational: { transportMode: "school_bus" },
    wouldRecommend: "yes",
    worksWell: "",
    couldBeBetter: "",
    language: "en",
  });
  assert.equal(validFeeReport.success, true);
});

test("operationalExperienceSchema enforces numeric bounds and enum values", () => {
  assert.equal(
    operationalExperienceSchema.safeParse({ commuteMinutes: -5 }).success,
    false
  );
  assert.equal(
    operationalExperienceSchema.safeParse({ commuteMinutes: 300 }).success,
    false
  );
  assert.equal(
    operationalExperienceSchema.safeParse({ commuteMinutes: 12.5 }).success,
    false
  );
  assert.equal(
    operationalExperienceSchema.safeParse({ campusSecurity: 6 }).success,
    false
  );
  assert.equal(
    operationalExperienceSchema.safeParse({ washroomCleanliness: 0 }).success,
    false
  );
  assert.equal(
    operationalExperienceSchema.safeParse({
      commuteMinutes: 35,
      transportMode: "public_transport",
      homeworkLoad: "heavy",
      teacherChanges: "occasional",
      campusSecurity: 4,
      washroomCleanliness: 3,
    }).success,
    true
  );
});

test("sanitizeOperationalExperience strips invalid keys and values", () => {
  assert.equal(sanitizeOperationalExperience(null), undefined);
  assert.equal(sanitizeOperationalExperience({}), undefined);
  assert.deepEqual(
    sanitizeOperationalExperience({
      commuteMinutes: 18,
      transportMode: "walk",
      homeworkLoad: "extreme",
      teacherChanges: "none",
      campusSecurity: 5,
      washroomCleanliness: 99,
      authorUid: "should-drop",
    }),
    {
      commuteMinutes: 18,
      transportMode: "walk",
      teacherChanges: "none",
      campusSecurity: 5,
    }
  );
  assert.equal(hasAnyOperationalExperience({ commuteMinutes: 0 }), true);
  assert.equal(hasAnyOperationalExperience({}), false);
});

test("Aggregate withholds numeric summaries when n < 5 and preserves raw counts only", () => {
  const agg = computeOperationalExperienceAggregate([
    {
      status: "verified",
      role: "parent",
      operational: {
        commuteMinutes: 15,
        transportMode: "school_bus",
        homeworkLoad: "light",
        teacherChanges: "none",
        campusSecurity: 5,
        washroomCleanliness: 4,
      },
    },
    {
      status: "verified",
      role: "parent",
      operational: {
        commuteMinutes: 25,
        transportMode: "school_bus",
        homeworkLoad: "moderate",
        teacherChanges: "none",
        campusSecurity: 4,
        washroomCleanliness: 3,
      },
    },
    {
      status: "verified",
      role: "parent",
      operational: {
        commuteMinutes: 35,
        transportMode: "walk",
        homeworkLoad: "moderate",
        teacherChanges: "occasional",
        campusSecurity: 3,
        washroomCleanliness: 2,
      },
    },
    {
      status: "verified",
      role: "parent",
      operational: {
        commuteMinutes: 45,
        transportMode: "private_vehicle",
        homeworkLoad: "heavy",
        teacherChanges: "frequent",
        campusSecurity: 4,
        washroomCleanliness: 4,
      },
    },
    // Community review must NOT push parent operational counts to 5
    {
      status: "verified",
      role: "alumni",
      operational: {
        commuteMinutes: 10,
        transportMode: "other",
        homeworkLoad: "light",
        teacherChanges: "none",
        campusSecurity: 5,
        washroomCleanliness: 5,
      },
    },
    // Pending / deleted reviews must be excluded
    {
      status: "pending",
      role: "parent",
      operational: { commuteMinutes: 10, campusSecurity: 5 },
    },
  ]);

  assert.equal(MIN_OPERATIONAL_SAMPLE_SIZE, 5);
  assert.equal(agg.totalResponses, 4);

  assert.equal(agg.commuteMinutes.n, 4);
  assert.equal(agg.commuteMinutes.eligible, false);
  assert.equal(agg.commuteMinutes.averageMinutes, null);
  assert.equal(agg.commuteMinutes.medianMinutes, null);
  assert.equal(agg.commuteMinutes.minMinutes, null);
  assert.equal(agg.commuteMinutes.maxMinutes, null);

  assert.equal(agg.transportMode.eligible, false);
  assert.equal(agg.transportMode.counts.school_bus, 2);
  assert.equal(agg.transportMode.counts.walk, 1);
  assert.equal(agg.transportMode.counts.private_vehicle, 1);
  assert.equal(agg.transportMode.counts.other, 0);

  assert.equal(agg.homeworkLoad.eligible, false);
  assert.equal(agg.homeworkLoad.counts.moderate, 2);

  assert.equal(agg.teacherChanges.eligible, false);
  assert.equal(agg.teacherChanges.counts.none, 2);

  assert.equal(agg.campusSecurity.n, 4);
  assert.equal(agg.campusSecurity.eligible, false);
  assert.equal(agg.campusSecurity.average, null);
  assert.equal(agg.campusSecurity.distribution[5], 1);
  assert.equal(agg.campusSecurity.distribution[4], 2);
  assert.equal(agg.campusSecurity.distribution[3], 1);

  assert.equal(agg.washroomCleanliness.eligible, false);
  assert.equal(agg.washroomCleanliness.average, null);
  assert.equal(agg.washroomCleanliness.distribution[4], 2);
});

test("Aggregate unlocks numeric summaries when n >= 5", () => {
  const agg = computeOperationalExperienceAggregate([
    {
      status: "verified",
      role: "parent",
      operational: { commuteMinutes: 10, campusSecurity: 5, washroomCleanliness: 4, transportMode: "walk", homeworkLoad: "light", teacherChanges: "none" },
    },
    {
      status: "verified",
      role: "parent",
      operational: { commuteMinutes: 20, campusSecurity: 4, washroomCleanliness: 4, transportMode: "school_bus", homeworkLoad: "moderate", teacherChanges: "none" },
    },
    {
      status: "verified",
      role: "parent",
      operational: { commuteMinutes: 25, campusSecurity: 4, washroomCleanliness: 3, transportMode: "school_bus", homeworkLoad: "moderate", teacherChanges: "occasional" },
    },
    {
      status: "verified",
      role: "parent",
      operational: { commuteMinutes: 30, campusSecurity: 5, washroomCleanliness: 5, transportMode: "private_vehicle", homeworkLoad: "moderate", teacherChanges: "none" },
    },
    {
      status: "verified",
      role: "parent",
      operational: { commuteMinutes: 40, campusSecurity: 2, washroomCleanliness: 4, transportMode: "public_transport", homeworkLoad: "heavy", teacherChanges: "frequent" },
    },
  ]);

  assert.equal(agg.totalResponses, 5);
  assert.equal(agg.commuteMinutes.eligible, true);
  assert.equal(agg.commuteMinutes.averageMinutes, 25);
  assert.equal(agg.commuteMinutes.medianMinutes, 25);
  assert.equal(agg.commuteMinutes.minMinutes, 10);
  assert.equal(agg.commuteMinutes.maxMinutes, 40);

  assert.equal(agg.campusSecurity.eligible, true);
  assert.equal(agg.campusSecurity.average, 4);
  assert.equal(agg.washroomCleanliness.eligible, true);
  assert.equal(agg.washroomCleanliness.average, 4);
  assert.equal(agg.transportMode.eligible, true);
  assert.equal(agg.homeworkLoad.eligible, true);
  assert.equal(agg.teacherChanges.eligible, true);
});

test("Operational fields never affect Bayesian Parent Score star averages", () => {
  const withoutOp = computeReviewGroupAggregates(
    Array.from({ length: 5 }, () => ({
      status: "verified",
      role: "parent",
      ratings: { teachingQuality: 4, safety: 4, infrastructure: 4, valueForMoney: 4 },
      wouldRecommend: "yes",
    })),
    "2026-04-01T00:00:00.000Z"
  );

  const withExtremeOp = computeReviewGroupAggregates(
    Array.from({ length: 5 }, () => ({
      status: "verified",
      role: "parent",
      ratings: { teachingQuality: 4, safety: 4, infrastructure: 4, valueForMoney: 4 },
      wouldRecommend: "yes",
      operational: { campusSecurity: 1, washroomCleanliness: 1, commuteMinutes: 120 },
    })),
    "2026-04-01T00:00:00.000Z"
  );

  assert.equal(withExtremeOp.parent.averageRating, withoutOp.parent.averageRating);
  assert.equal(withExtremeOp.parent.score, withoutOp.parent.score);
  assert.deepEqual(
    withExtremeOp.parent.dimensionAverages,
    withoutOp.parent.dimensionAverages
  );
});

console.log(`\n${passed} operational-experience tests passed.`);
