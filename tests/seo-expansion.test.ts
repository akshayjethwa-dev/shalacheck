import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { PublicSchoolCardData } from "../src/lib/fees/school-card-summary";
import type { OfficialScoreResult, ParentScoreResult } from "../src/lib/schools/scores";
import type { FeeSchedule, School } from "../src/types";
import {
  ALL_SEO_LANDING_PAGES,
  SEO_LANDING_PAGES,
  buildLandingIntroCopy,
  computeLandingCounts,
  filterSchoolsForLanding,
} from "../src/lib/seo/landing-pages";
import {
  CURATED_COMPARE_PAGES,
  getCuratedCompareBySlug,
  hasSufficientDataForCuratedCompare,
  selectCuratedCompareSchools,
} from "../src/lib/seo/curated-compares";
import {
  buildCuratedCompareMetadata,
  buildSchoolEducationalOrgJsonLd,
  buildSchoolFaqItems,
  buildSchoolFaqJsonLd,
  buildSchoolMetadata,
  serializeJsonLd,
} from "../src/lib/seo";

const MOCK_OFFICIAL_SCORE: OfficialScoreResult = {
  status: "scored",
  eligible: true,
  score: 78,
  outOf: 100,
  label: "78/100",
  sourceLabel: "Official",
  displayLabel: "Official — based on UDISE+/CBSE data",
  methodologyVersion: "1.0.0",
  components: [],
  insufficientComponents: [],
  detail: "Scored from verified official disclosures.",
};

const MOCK_PARENT_SCORE: ParentScoreResult = {
  kind: "score",
  reviewCount: 6,
  average: 4.1,
  label: "Parent-reported — not official",
  sourceLabel: "Parent-reported",
};

function makeCard(
  overrides: Partial<PublicSchoolCardData> &
    Pick<PublicSchoolCardData, "id" | "slug" | "name">
): PublicSchoolCardData {
  return {
    board: "CBSE",
    medium: "English",
    city: "Anand",
    frcNotApplicable: false,
    feeSummary: null,
    hasParentReportedData: false,
    parentReportCount: 0,
    scheduleCount: 0,
    ...overrides,
  };
}

function makeSchool(overrides: Partial<School> = {}): School {
  return {
    id: "school-1",
    slug: "st-xavier-high-school-anand",
    name: "St. Xavier High School",
    board: "CBSE",
    medium: "English",
    address: "College Road, Anand",
    location: {
      city: "Anand",
      area: "College Road",
      pincode: "388001",
    },
    status: "published",
    claimStatus: "unclaimed",
    infrastructure: {
      facilities: ["Library", "Playground"],
    },
    labels: {
      frcVerified: true,
      udiseVerified: true,
      cbseDisclosureVerified: false,
    },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-06-01T00:00:00.000Z",
    ...overrides,
  };
}

function makeSchedule(overrides: Partial<FeeSchedule> = {}): FeeSchedule {
  return {
    id: "sched-1",
    schoolId: "school-1",
    board: "CBSE",
    medium: "English",
    stream: null,
    years: ["2026-27"],
    standards: [
      {
        id: "class-1",
        name: "Class 1",
        baseStandard: "Class 1",
        stream: null,
        order: 1,
        fees: [24000],
      },
      {
        id: "class-10",
        name: "Class 10",
        baseStandard: "Class 10",
        stream: null,
        order: 10,
        fees: [42000],
      },
    ],
    source: {
      type: "FRC",
      url: "https://example.com/frc.pdf",
      retrievedAt: "2026-04-01T00:00:00.000Z",
    },
    status: "published",
    notes: [],
    createdAt: "2026-04-01T00:00:00.000Z",
    updatedAt: "2026-04-01T00:00:00.000Z",
    ...overrides,
  };
}

// 1. S13.1 Landing page filtering, counts, and unique intro copy
const fixtureSchools: PublicSchoolCardData[] = [
  makeCard({
    id: "1",
    slug: "anand-cbse-1",
    name: "Anand CBSE One",
    board: "CBSE",
    city: "Anand",
    medium: "English",
    feeSummary: { year: "2026-27", minFee: 25000, maxFee: 45000, groupCount: 2 },
    officialScore: MOCK_OFFICIAL_SCORE,
    parentScore: MOCK_PARENT_SCORE,
    ptr: 22,
  }),
  makeCard({
    id: "2",
    slug: "anand-cbse-2",
    name: "Anand CBSE Two",
    board: "CBSE",
    city: "Anand",
    medium: "English",
    feeSummary: null,
    ptr: 28,
  }),
  makeCard({
    id: "3",
    slug: "anand-cbse-sparse",
    name: "Anand CBSE Sparse",
    board: "CBSE",
    city: "Anand",
    medium: "Gujarati",
  }),
  makeCard({
    id: "4",
    slug: "anand-gseb-1",
    name: "Anand GSEB One",
    board: "GSEB",
    city: "Anand",
    medium: "Gujarati",
    feeSummary: { year: "2026-27", minFee: 12000, maxFee: 18000, groupCount: 2 },
    totalTeachers: 30,
  }),
  makeCard({
    id: "5",
    slug: "vvn-school-1",
    name: "VVN Vidyalaya",
    board: "CBSE",
    city: "Vallabh Vidyanagar",
    medium: "English",
    feeSummary: { year: "2026-27", minFee: 30000, maxFee: 50000, groupCount: 2 },
    campusAreaSqm: 8500,
    parentReportCount: 3,
  }),
  makeCard({
    id: "6",
    slug: "vvn-alias-school",
    name: "VVN Alias School",
    board: "GSEB",
    city: "VVN",
    medium: "Gujarati",
  }),
];

assert.equal(ALL_SEO_LANDING_PAGES.length, 4);

const anandCbse = filterSchoolsForLanding(fixtureSchools, SEO_LANDING_PAGES["cbse-anand"]);
assert.deepEqual(
  anandCbse.map((s) => s.slug),
  ["anand-cbse-1", "anand-cbse-2", "anand-cbse-sparse"]
);
const cbseCounts = computeLandingCounts(anandCbse);
assert.equal(cbseCounts.total, 3);
assert.equal(cbseCounts.withOfficialFacts, 2);
assert.equal(cbseCounts.withParentReviews, 1);
assert.equal(cbseCounts.withFeeData, 1);

const cbseIntro = buildLandingIntroCopy(SEO_LANDING_PAGES["cbse-anand"], cbseCounts);
assert.ok(
  cbseIntro.startsWith(
    "3 CBSE schools in Anand, 2 with official facts, 1 with parent reviews."
  ),
  `Unexpected CBSE intro copy: ${cbseIntro}`
);

const anandGseb = filterSchoolsForLanding(fixtureSchools, SEO_LANDING_PAGES["gseb-anand"]);
assert.deepEqual(anandGseb.map((s) => s.slug), ["anand-gseb-1"]);
const gsebIntro = buildLandingIntroCopy(
  SEO_LANDING_PAGES["gseb-anand"],
  computeLandingCounts(anandGseb)
);
assert.ok(
  gsebIntro.startsWith(
    "1 GSEB school in Anand, 1 with official facts, 0 with parent reviews."
  ),
  `Unexpected GSEB intro copy: ${gsebIntro}`
);

const vvnSchools = filterSchoolsForLanding(
  fixtureSchools,
  SEO_LANDING_PAGES["vallabh-vidyanagar"]
);
assert.deepEqual(vvnSchools.map((s) => s.slug), ["vvn-school-1", "vvn-alias-school"]);

const emptyIntro = buildLandingIntroCopy(SEO_LANDING_PAGES.anand, {
  total: 0,
  withOfficialFacts: 0,
  withParentReviews: 0,
  withFeeData: 0,
});
assert.ok(emptyIntro.includes("verifying published schools in Anand"));

// 2. S13.2 School page metadata
const school = makeSchool();
const schedules = [makeSchedule()];
const meta = buildSchoolMetadata(school, schedules, {
  reviewCount: 12,
  ptr: 24,
  tab: "overview",
});
assert.equal(
  meta.title,
  "St. Xavier High School Fees, Reviews & Infrastructure 2026-27 | ShalaCheck"
);
assert.equal(meta.alternates?.canonical, "/schools/st-xavier-high-school-anand");
assert.ok(typeof meta.description === "string");
assert.ok(meta.description.length <= 160, `Description too long: ${meta.description.length}`);
assert.ok(meta.description.includes("CBSE"), "Description missing board");
assert.ok(meta.description.includes("Anand"), "Description missing city");
assert.ok(meta.description.includes("24,000"), "Description missing min fee");
assert.ok(meta.description.includes("42,000"), "Description missing max fee");
assert.ok(meta.description.includes("PTR: 24:1"), "Description missing PTR");
assert.ok(meta.description.includes("12 verified reviews"), "Description missing review count");

// Missing optional fields handled gracefully
const minimalMeta = buildSchoolMetadata(school, [], { tab: "overview" });
assert.equal(
  minimalMeta.title,
  "St. Xavier High School Fees, Reviews & Infrastructure 2026-27 | ShalaCheck"
);
assert.ok(minimalMeta.description?.includes("CBSE"));
assert.ok(!minimalMeta.description?.includes("PTR:"));
assert.ok(!minimalMeta.description?.includes("verified review"));

// 3. S13.2 School/EducationalOrganization JSON-LD strictly has name, address, url ONLY (no aggregateRating)
const orgJsonLd = buildSchoolEducationalOrgJsonLd(school);
assert.deepEqual(orgJsonLd["@type"], ["School", "EducationalOrganization"]);
assert.deepEqual(Object.keys(orgJsonLd).sort(), ["@context", "@type", "address", "name", "url"]);
assert.equal(orgJsonLd.name, "St. Xavier High School");
assert.ok(orgJsonLd.url.endsWith("/schools/st-xavier-high-school-anand"));
assert.equal(orgJsonLd.address["@type"], "PostalAddress");
assert.equal(orgJsonLd.address.addressLocality, "Anand");
assert.equal(orgJsonLd.address.postalCode, "388001");
assert.ok(!("aggregateRating" in orgJsonLd));
assert.ok(!("review" in orgJsonLd));

// Safe JSON-LD serialization escapes `<`
const escaped = serializeJsonLd({ name: "</script><script>alert(1)</script>" });
assert.ok(!escaped.includes("</script>"));
assert.ok(escaped.includes("\\u003c"));

// 4. S13.2 FAQ blocks + FAQPage JSON-LD
const faqItems = buildSchoolFaqItems({
  school,
  schedules,
  ptr: 24,
  teachersTotal: 40,
  enrolmentTotal: 960,
  factsSource: "UDISE+",
  factsYear: "2025-26",
});
assert.equal(faqItems.length, 2);
assert.equal(faqItems[0]!.question, "How much does St. Xavier High School cost?");
assert.ok(faqItems[0]!.answer.includes("24,000"));
assert.ok(faqItems[0]!.answer.includes("42,000"));
assert.equal(
  faqItems[1]!.question,
  "What is the teacher-student ratio at St. Xavier High School?"
);
assert.ok(faqItems[1]!.answer.includes("24:1"));
assert.ok(faqItems[1]!.answer.includes("960"));
assert.ok(faqItems[1]!.answer.includes("40"));
assert.ok(faqItems[1]!.answer.includes("UDISE+"));

const faqFallback = buildSchoolFaqItems({ school, schedules: [] });
assert.ok(faqFallback[0]!.answer.includes("has not been published"));
assert.ok(faqFallback[1]!.answer.includes("is not available yet"));

const faqJsonLd = buildSchoolFaqJsonLd(faqItems);
assert.equal(faqJsonLd["@type"], "FAQPage");
assert.equal(faqJsonLd.mainEntity.length, 2);
assert.equal(faqJsonLd.mainEntity[0]!["@type"], "Question");
assert.equal(faqJsonLd.mainEntity[0]!.acceptedAnswer["@type"], "Answer");

// 5. S13.3 Curated comparison pages + indexability
assert.ok(CURATED_COMPARE_PAGES.length >= 4);
const cbseCompare = getCuratedCompareBySlug("cbse-schools-in-anand");
assert.ok(cbseCompare);
assert.equal(hasSufficientDataForCuratedCompare(fixtureSchools[0]!), true);
assert.equal(hasSufficientDataForCuratedCompare(fixtureSchools[2]!), false);

const selectedCbseCompare = selectCuratedCompareSchools(fixtureSchools, cbseCompare);
// Sparse school excluded; richest school ranked first
assert.deepEqual(
  selectedCbseCompare.map((s) => s.slug),
  ["anand-cbse-1", "anand-cbse-2"]
);

const curatedMeta = buildCuratedCompareMetadata({
  slug: cbseCompare.slug,
  title: cbseCompare.title,
  description: cbseCompare.description,
});
assert.equal(curatedMeta.alternates?.canonical, "/compare/cbse-schools-in-anand");
assert.deepEqual(curatedMeta.robots, { index: true, follow: true });

// Confirm user-generated /compare?schools=... remains noindex, follow
const comparePageSource = fs.readFileSync(
  path.join(process.cwd(), "src/app/compare/page.tsx"),
  "utf8"
);
assert.ok(comparePageSource.includes("index: false, follow: true"));

console.log("seo-expansion.test.ts: ALL ASSERTIONS PASSED");
