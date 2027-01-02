import assert from "node:assert/strict";
import {
  MAX_COMPARE_SCHOOLS,
  buildCompareUrl,
  computeDistanceKm,
  formatDistanceKm,
  parseCompareSlugsParam,
  resolveCompareSchools,
} from "../src/lib/compare/compare-selection";
import { buildCuratedCompareMetadata } from "../src/lib/seo";
import type { PublicSchoolCardData } from "../src/lib/fees/school-card-summary";

function makeSchool(slug: string, name: string): PublicSchoolCardData {
  return {
    id: slug,
    slug,
    name,
    board: "CBSE",
    medium: "English",
    city: "Anand",
    frcNotApplicable: false,
    feeSummary: null,
    hasParentReportedData: false,
    scheduleCount: 0,
  };
}

// 1. Parse, trim, dedupe, and cap at MAX_COMPARE_SCHOOLS (4)
assert.equal(MAX_COMPARE_SCHOOLS, 4);
assert.deepEqual(
  parseCompareSlugsParam(" Alpha , beta,ALPHA,gamma,delta,epsilon "),
  ["alpha", "beta", "gamma", "delta"]
);
assert.deepEqual(parseCompareSlugsParam(["one,two", "three"]), [
  "one",
  "two",
  "three",
]);
assert.deepEqual(parseCompareSlugsParam(""), []);

// 2. Ignore invalid slugs while preserving remaining valid schools in order
const catalog = [
  makeSchool("alpha", "Alpha School"),
  makeSchool("beta", "Beta School"),
  makeSchool("gamma", "Gamma School"),
];
const resolved = resolveCompareSchools(
  ["alpha", "does-not-exist", "gamma", "fake-2"],
  catalog
);
assert.deepEqual(
  resolved.validSchools.map((s) => s.slug),
  ["alpha", "gamma"]
);
assert.deepEqual(resolved.invalidSlugs, ["does-not-exist", "fake-2"]);

// 3. Shareable URL builder
assert.equal(buildCompareUrl([]), "/compare");
assert.equal(
  buildCompareUrl(["alpha", "beta", "gamma"]),
  "/compare?schools=alpha,beta,gamma"
);

// 4. Haversine distance calculation (Anand to Vallabh Vidyanagar ~4-5 km)
const dist = computeDistanceKm(22.5645, 72.9289, 22.5526, 72.9238);
assert.ok(dist > 1 && dist < 3, `Expected ~1.4 km, got ${dist}`);
assert.equal(formatDistanceKm(dist), `${dist.toFixed(1)} km`);
assert.equal(formatDistanceKm(Number.NaN), "Data not available");

// 5. Curated comparison metadata helper is indexable
const curatedMeta = buildCuratedCompareMetadata({
  slug: "top-cbse-anand",
  title: "Top CBSE Schools in Anand",
  description: "Curated comparison of CBSE schools in Anand.",
});
assert.deepEqual(curatedMeta.robots, { index: true, follow: true });
assert.equal(curatedMeta.alternates?.canonical, "/compare/top-cbse-anand");

console.log("compare-selection.test.ts passed");
