import assert from "node:assert/strict";
import {
  buildSchoolSubmittedDocId,
  isFactPubliclyVisible,
  isOfficialSourceProtected,
  isSchoolClaimed,
  normalizeApprovalStatus,
  schoolSubmittedFactsSchema,
} from "../src/lib/facts/school-submitted";
import {
  buildSchoolMonthlyReportCsv,
  computeSchoolMonthlyReport,
  MIN_THEME_SAMPLE_SIZE,
  normalizeReportMonth,
} from "../src/lib/analytics/school-report";
import { validateSchoolResponseText } from "../src/lib/reviews/school-response";

let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

test("buildSchoolSubmittedDocId never collides with UDISE+ or CBSE_DISCLOSURE", () => {
  const docId = buildSchoolSubmittedDocId("school-abc", "2025-26");
  assert.equal(docId, "school-abc_2025-26_SCHOOL_SUBMITTED");
  assert.notEqual(docId, "school-abc_2025-26_UDISE+");
  assert.notEqual(docId, "school-abc_2025-26_CBSE_DISCLOSURE");
});

test("isOfficialSourceProtected protects UDISE+ and CBSE_DISCLOSURE only", () => {
  assert.equal(isOfficialSourceProtected("UDISE+"), true);
  assert.equal(isOfficialSourceProtected("CBSE_DISCLOSURE"), true);
  assert.equal(isOfficialSourceProtected("SCHOOL_SUBMITTED"), false);
});

test("isSchoolClaimed accepts claimed and verified only", () => {
  assert.equal(isSchoolClaimed("claimed"), true);
  assert.equal(isSchoolClaimed("verified"), true);
  assert.equal(isSchoolClaimed("unclaimed"), false);
  assert.equal(isSchoolClaimed("pending"), false);
  assert.equal(isSchoolClaimed(undefined), false);
});

test("isFactPubliclyVisible hides pending and rejected SCHOOL_SUBMITTED facts", () => {
  assert.equal(isFactPubliclyVisible({ source: "UDISE+" }), true);
  assert.equal(
    isFactPubliclyVisible({ source: "CBSE_DISCLOSURE", approvalStatus: "pending" }),
    true
  );
  assert.equal(isFactPubliclyVisible({ source: "SCHOOL_SUBMITTED" }), true); // legacy
  assert.equal(
    isFactPubliclyVisible({ source: "SCHOOL_SUBMITTED", approvalStatus: "approved" }),
    true
  );
  assert.equal(
    isFactPubliclyVisible({ source: "SCHOOL_SUBMITTED", approvalStatus: "pending" }),
    false
  );
  assert.equal(
    isFactPubliclyVisible({ source: "SCHOOL_SUBMITTED", approvalStatus: "rejected" }),
    false
  );
});

test("normalizeApprovalStatus normalizes valid statuses and drops unknown", () => {
  assert.equal(normalizeApprovalStatus("pending"), "pending");
  assert.equal(normalizeApprovalStatus("approved"), "approved");
  assert.equal(normalizeApprovalStatus("rejected"), "rejected");
  assert.equal(normalizeApprovalStatus("other"), undefined);
  assert.equal(normalizeApprovalStatus(null), undefined);
});

test("schoolSubmittedFactsSchema validates academicYear and sourceUrl", () => {
  const valid = schoolSubmittedFactsSchema.safeParse({
    academicYear: "2025-26",
    sourceUrl: "https://example.edu/disclosure",
    submittedNote: "Updated classroom count from annual audit.",
    fields: { classrooms: 28 },
  });
  assert.equal(valid.success, true);

  const badYear = schoolSubmittedFactsSchema.safeParse({
    academicYear: "2025/2026",
    fields: { classrooms: 28 },
  });
  assert.equal(badYear.success, false);

  const jsUrl = schoolSubmittedFactsSchema.safeParse({
    academicYear: "2025-26",
    sourceUrl: "javascript:alert(1)",
    fields: { classrooms: 28 },
  });
  assert.equal(jsUrl.success, false);
});

test("validateSchoolResponseText rejects empty or abusive text and accepts neutral reply", () => {
  assert.equal(validateSchoolResponseText("").allowed, false);
  assert.equal(
    validateSchoolResponseText(
      "Thank you for sharing your feedback. We have updated our bus arrival checklist this term."
    ).allowed,
    true
  );
});

test("normalizeReportMonth keeps valid YYYY-MM and falls back to current month", () => {
  const ref = new Date("2026-04-15T10:00:00.000Z");
  assert.equal(normalizeReportMonth("2026-02", ref), "2026-02");
  assert.equal(normalizeReportMonth("2026-13", ref), "2026-04");
  assert.equal(normalizeReportMonth(undefined, ref), "2026-04");
});

test("computeSchoolMonthlyReport scopes events strictly to target school and month", () => {
  const report = computeSchoolMonthlyReport({
    schoolId: "sch-1",
    schoolName: "Anand Public School",
    schoolSlug: "anand-public-school",
    month: "2026-03",
    events: [
      {
        name: "tab_view",
        createdAt: "2026-03-01T00:00:00.000Z",
        props: { schoolSlug: "anand-public-school", tab: "overview" },
      },
      {
        name: "tab_view",
        createdAt: "2026-03-10T12:00:00.000Z",
        props: { schoolSlug: "anand-public-school", tab: "fees" },
      },
      {
        name: "tab_view",
        createdAt: "2026-03-12T12:00:00.000Z",
        props: { schoolSlug: "anand-public-school", tab: "facts" },
      },
      {
        name: "compare_add",
        createdAt: "2026-03-15T12:00:00.000Z",
        props: { schoolSlug: "anand-public-school" },
      },
      {
        name: "claim_click",
        createdAt: "2026-03-20T12:00:00.000Z",
        props: { schoolSlug: "anand-public-school" },
      },
      {
        name: "flag_incorrect",
        createdAt: "2026-03-25T12:00:00.000Z",
        props: { schoolSlug: "anand-public-school" },
      },
      // Wrong month — must be ignored
      {
        name: "tab_view",
        createdAt: "2026-02-28T23:59:59.000Z",
        props: { schoolSlug: "anand-public-school", tab: "overview" },
      },
      // Wrong school — must be ignored
      {
        name: "compare_add",
        createdAt: "2026-03-18T12:00:00.000Z",
        props: { schoolSlug: "other-school" },
      },
    ],
    verifiedReviews: [],
  });

  assert.equal(report.profileViews, 1);
  assert.equal(report.tabViewsTotal, 3);
  assert.equal(report.tabViewsByTab.overview, 1);
  assert.equal(report.tabViewsByTab.fees, 1);
  assert.equal(report.tabViewsByTab.facts, 1);
  assert.equal(report.tabViewsByTab["parent-experience"], 0);
  assert.equal(report.compareAppearances, 1);
  assert.equal(report.claimClicks, 1);
  assert.equal(report.flagsSubmitted, 1);
});

test("computeSchoolMonthlyReport withholds themes when verified parent n < 5 even with community reviews", () => {
  const report = computeSchoolMonthlyReport({
    schoolId: "sch-1",
    schoolName: "Anand Public School",
    schoolSlug: "anand-public-school",
    month: "2026-03",
    events: [],
    verifiedReviews: [
      { role: "parent", wouldRecommend: "yes", ratings: { teachingQuality: 5 } },
      { role: "parent", wouldRecommend: "yes", ratings: { teachingQuality: 4 } },
      { role: "parent", wouldRecommend: "no", ratings: { teachingQuality: 3 } },
      { role: "parent", wouldRecommend: "yes", ratings: { teachingQuality: 5 } },
      // Community reviews must NOT count toward the 5-parent threshold
      { role: "alumni", wouldRecommend: "yes", ratings: { teachingQuality: 5 } },
      { role: "teacher", wouldRecommend: "yes", ratings: { teachingQuality: 5 } },
    ],
  });

  assert.equal(MIN_THEME_SAMPLE_SIZE, 5);
  assert.equal(report.verifiedParentReviewCount, 4);
  assert.equal(report.verifiedCommunityReviewCount, 2);
  assert.equal(report.themesEligible, false);
  assert.equal(report.wouldRecommendPct, null);
  assert.deepEqual(report.themes, []);
  assert.equal(
    report.themesStatusMessage,
    "Not enough verified parent reviews to display themes (4 of 5)."
  );
});

test("computeSchoolMonthlyReport reveals aggregated themes at n >= 5 with zero reviewer identity fields", () => {
  const report = computeSchoolMonthlyReport({
    schoolId: "sch-1",
    schoolName: "Anand Public School",
    schoolSlug: "anand-public-school",
    month: "2026-03",
    events: [],
    verifiedReviews: [
      { role: "parent", wouldRecommend: "yes", ratings: { teachingQuality: 5, safety: 4 } },
      { role: "parent", wouldRecommend: "yes", ratings: { teachingQuality: 4, safety: 4 } },
      { role: "parent", wouldRecommend: "yes", ratings: { teachingQuality: 4, safety: 3 } },
      { role: "parent", wouldRecommend: "yes", ratings: { teachingQuality: 5, safety: 3 } },
      { role: "parent", wouldRecommend: "no", ratings: { teachingQuality: 2, safety: 2 } },
    ],
  });

  assert.equal(report.themesEligible, true);
  assert.equal(report.verifiedParentReviewCount, 5);
  assert.equal(report.wouldRecommendPct, 80);
  const teaching = report.themes.find((t) => t.key === "teachingQuality");
  assert.ok(teaching);
  assert.equal(teaching.average, 4);
  assert.equal(teaching.count, 5);
  assert.equal(teaching.sentiment, "Strength");

  const safety = report.themes.find((t) => t.key === "safety");
  assert.ok(safety);
  assert.equal(safety.average, 3.2);
  assert.equal(safety.sentiment, "Mixed");

  const serialized = JSON.stringify(report);
  assert.equal(serialized.includes("authorUid"), false);
  assert.equal(serialized.includes("phone"), false);
  assert.equal(serialized.includes("email"), false);
});

test("buildSchoolMonthlyReportCsv escapes formula injection and omits themes when ineligible", () => {
  const report = computeSchoolMonthlyReport({
    schoolId: "sch-1",
    schoolName: "=HYPERLINK(\"https://evil.example\")",
    schoolSlug: "evil-school",
    month: "2026-03",
    events: [],
    verifiedReviews: [
      { role: "parent", wouldRecommend: "yes", ratings: { teachingQuality: 5 } },
    ],
  });

  const csv = buildSchoolMonthlyReportCsv(report);
  assert.equal(csv.includes("'=HYPERLINK"), true);
  assert.equal(csv.includes("would_recommend_pct"), false);
  assert.equal(csv.includes("theme,Teaching quality"), false);
});

console.log(`\n${passed} claim-school-tools tests passed.`);
