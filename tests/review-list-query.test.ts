import assert from "node:assert/strict";
import {
  applyReviewListQuery,
  buildReviewListSearchParams,
  parseReviewListQuery,
} from "../src/lib/reviews/list-query";
import type { PublicSchoolReview } from "../src/types";

function makeReview(
  id: string,
  overrides: Partial<PublicSchoolReview>
): PublicSchoolReview {
  return {
    id,
    schoolSlug: "demo-school",
    role: "parent",
    childClassBand: "primary",
    yearsAtSchool: "current",
    ratings: { teachingQuality: 4, safety: 4, infrastructure: 4, administration: 4 },
    wouldRecommend: "yes",
    worksWell: "Strong teachers and clear communication.",
    couldBeBetter: "Parking near the main gate.",
    language: "en",
    createdAt: "2026-01-01T00:00:00.000Z",
    helpfulCount: 0,
    ...overrides,
  };
}

const sample: PublicSchoolReview[] = [
  makeReview("r1", {
    createdAt: "2026-05-01T00:00:00.000Z",
    helpfulCount: 2,
    role: "parent",
    childClassBand: "primary",
    ratings: { teachingQuality: 5, safety: 5, infrastructure: 5, administration: 5 },
  }),
  makeReview("r2", {
    createdAt: "2026-04-01T00:00:00.000Z",
    helpfulCount: 15,
    role: "parent",
    childClassBand: "secondary",
    ratings: { teachingQuality: 2, safety: 2, infrastructure: 2, administration: 2 },
  }),
  makeReview("r3", {
    createdAt: "2026-03-01T00:00:00.000Z",
    helpfulCount: 8,
    role: "alumni",
    childClassBand: "sr_secondary",
    ratings: { teachingQuality: 4, safety: 3, infrastructure: 4, administration: 4 },
  }),
  makeReview("r4", {
    createdAt: "2026-02-01T00:00:00.000Z",
    helpfulCount: 5,
    role: "teacher",
    childClassBand: "middle",
    ratings: { teachingQuality: 3, safety: 3, infrastructure: 3, administration: 3 },
  }),
  makeReview("r5", {
    createdAt: "2026-01-01T00:00:00.000Z",
    helpfulCount: 1,
    role: "student",
    childClassBand: "secondary",
    ratings: { teachingQuality: 1, safety: 1, infrastructure: 1, administration: 1 },
  }),
];

// Sort: recent
assert.deepEqual(
  applyReviewListQuery(sample, {
    sort: "recent",
    role: "all",
    classBand: "all",
    rating: "all",
    page: 1,
  }).items.map((r) => r.id),
  ["r1", "r2", "r3", "r4", "r5"]
);

// Sort: most helpful
assert.deepEqual(
  applyReviewListQuery(sample, {
    sort: "helpful",
    role: "all",
    classBand: "all",
    rating: "all",
    page: 1,
  }).items.map((r) => r.id),
  ["r2", "r3", "r4", "r1", "r5"]
);

// Sort: highest rating
assert.deepEqual(
  applyReviewListQuery(sample, {
    sort: "highest",
    role: "all",
    classBand: "all",
    rating: "all",
    page: 1,
  }).items.map((r) => r.id),
  ["r1", "r3", "r4", "r2", "r5"]
);

// Sort: lowest rating
assert.deepEqual(
  applyReviewListQuery(sample, {
    sort: "lowest",
    role: "all",
    classBand: "all",
    rating: "all",
    page: 1,
  }).items.map((r) => r.id),
  ["r5", "r2", "r4", "r3", "r1"]
);

// Filter: role=community
assert.deepEqual(
  applyReviewListQuery(sample, {
    sort: "recent",
    role: "community",
    classBand: "all",
    rating: "all",
    page: 1,
  }).items.map((r) => r.id),
  ["r3", "r4", "r5"]
);

// Filter: classBand=secondary + rating=2
assert.deepEqual(
  applyReviewListQuery(sample, {
    sort: "recent",
    role: "all",
    classBand: "secondary",
    rating: "2",
    page: 1,
  }).items.map((r) => r.id),
  ["r2"]
);

// Pagination + page clamping
const page2 = applyReviewListQuery(
  sample,
  { sort: "recent", role: "all", classBand: "all", rating: "all", page: 2 },
  2
);
assert.equal(page2.totalPages, 3);
assert.equal(page2.startIndex, 3);
assert.equal(page2.endIndex, 4);
assert.deepEqual(page2.items.map((r) => r.id), ["r3", "r4"]);

const clamped = applyReviewListQuery(
  sample,
  { sort: "recent", role: "all", classBand: "all", rating: "all", page: 99 },
  2
);
assert.equal(clamped.currentPage, 3);
assert.deepEqual(clamped.items.map((r) => r.id), ["r5"]);

// Deep-link query param parsing & building (preserves `tab`, omits defaults)
const parsed = parseReviewListQuery({
  sort: "helpful",
  role: "parent",
  classBand: "secondary",
  rating: "2",
  page: "3",
});
assert.deepEqual(parsed, {
  sort: "helpful",
  role: "parent",
  classBand: "secondary",
  rating: "2",
  page: 3,
});

const built = buildReviewListSearchParams("tab=parent-experience&sort=helpful", {
  sort: "recent",
  role: "parent",
  page: 2,
});
assert.equal(built.get("tab"), "parent-experience");
assert.equal(built.get("sort"), null);
assert.equal(built.get("role"), "parent");
assert.equal(built.get("page"), "2");

console.log("review-list-query.test.ts passed");
