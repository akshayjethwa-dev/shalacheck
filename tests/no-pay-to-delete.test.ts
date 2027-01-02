import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  computeTextSimilarity,
  detectCoordinatedCampaign,
} from "../src/lib/reviews/campaign-rules";
import { validateSchoolResponseText } from "../src/lib/reviews/school-response";
import { evaluatePreModeration } from "../src/lib/reviews/moderation";

function collectRouteFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...collectRouteFiles(full));
    } else if (entry.name === "route.ts" || entry.name === "route.tsx") {
      results.push(full);
    }
  }
  return results;
}

// 1. S8.4: Assert NO school-facing endpoint can delete or mutate review status
const schoolApiRoutes = collectRouteFiles(
  path.resolve(process.cwd(), "src/app/api/schools")
);
assert.ok(schoolApiRoutes.length > 0, "Expected at least one school API route");

for (const file of schoolApiRoutes) {
  const rel = path.relative(process.cwd(), file);
  const content = fs.readFileSync(file, "utf8");

  assert.ok(
    !/export\s+(?:async\s+)?function\s+DELETE\b/.test(content),
    `School API route must not export DELETE: ${rel}`
  );
  assert.ok(
    !/export\s+(?:async\s+)?function\s+PUT\b/.test(content),
    `School API route must not export PUT: ${rel}`
  );
  assert.ok(
    !/export\s+(?:async\s+)?function\s+PATCH\b/.test(content),
    `School API route must not export PATCH: ${rel}`
  );

  // Flagging endpoint must never write to schoolReviews
  if (rel.includes("/flag/")) {
    assert.ok(
      !/collection\(["']schoolReviews["']\)[\s\S]{0,120}\.(?:update|set|delete)\(/.test(
        content
      ),
      `Flag endpoint must be ticket-only and never mutate schoolReviews: ${rel}`
    );
  }

  // School response endpoint must never mutate status, ratings, worksWell, couldBeBetter, or delete
  if (rel.includes("/response/")) {
    assert.ok(
      !/\.delete\(/.test(content),
      `School response route must never call .delete(): ${rel}`
    );
    const updateMatch = content.match(/tx\.update\(reviewRef,\s*\{([\s\S]*?)\}\)/);
    assert.ok(updateMatch, "School response route must use tx.update(reviewRef, ...)");
    const updateBody = updateMatch[1] ?? "";
    for (const forbidden of [
      "status:",
      "ratings:",
      "worksWell:",
      "couldBeBetter:",
      "wouldRecommend:",
      "authorUid:",
    ]) {
      assert.ok(
        !updateBody.includes(forbidden),
        `School response route must not mutate ${forbidden} (${rel})`
      );
    }
  }
}

// 2. Assert admin moderation Server Actions enforce verifyAdminSession()
const modActions = fs.readFileSync(
  path.resolve(process.cwd(), "src/app/admin/actions/review-moderation-actions.ts"),
  "utf8"
);
const exportedActions = modActions.match(/export\s+async\s+function\s+\w+/g) ?? [];
const authChecks = modActions.match(/await\s+verifyAdminSession\(\)/g) ?? [];
assert.ok(exportedActions.length >= 3, "Expected moderation Server Actions");
assert.equal(
  authChecks.length,
  exportedActions.length,
  "Every moderation Server Action must call await verifyAdminSession()"
);

// 3. Assert reviewer edit/delete route enforces owner verification
const reviewerRoute = fs.readFileSync(
  path.resolve(process.cwd(), "src/app/api/reviewer/reviews/[reviewId]/route.ts"),
  "utf8"
);
assert.ok(
  reviewerRoute.includes("isReviewOwner(existingData, reviewer)"),
  "Reviewer edit/delete route must enforce owner check"
);

// 4. Unit test S8.3: Coordinated campaign detection
const baseTime = Date.parse("2027-01-01T08:00:00Z");
const burstReviews = Array.from({ length: 6 }, (_, i) => ({
  id: `r${i}`,
  schoolId: "s1",
  schoolSlug: "test-school",
  schoolName: "Test School",
  status: "pending",
  createdAt: new Date(baseTime + i * 60 * 60 * 1000).toISOString(),
  authorCreatedAt: new Date(baseTime - 2 * 24 * 60 * 60 * 1000).toISOString(),
  worksWell: `Unique review text number ${i} praising different classrooms and science activities.`,
  couldBeBetter: "",
  ratings: {
    teachingQuality: (i % 5) + 1,
    safety: 4,
    infrastructure: ((i + 1) % 5) + 1,
    administration: 3,
  },
}));
const burstOutcome = detectCoordinatedCampaign(burstReviews);
assert.equal(burstOutcome.burstDetected, true, "Should flag >5 reviews in 24h from same-week accounts");
assert.equal(burstOutcome.flagged, true);

// Text similarity > 80%
const sim = computeTextSimilarity(
  "The school has very supportive teachers and clean classrooms for primary kids.",
  "The school has very supportive teachers and clean classrooms for primary students."
);
assert.ok(sim > 0.8, `Expected similarity > 0.8, got ${sim}`);

// Identical rating pattern >= 3 reviews
const identicalOutcome = detectCoordinatedCampaign([
  { ...burstReviews[0]!, id: "i1", createdAt: "2026-01-01T00:00:00Z", ratings: { teachingQuality: 5, safety: 5, infrastructure: 5, administration: 5 } },
  { ...burstReviews[0]!, id: "i2", createdAt: "2026-02-01T00:00:00Z", ratings: { teachingQuality: 5, safety: 5, infrastructure: 5, administration: 5 } },
  { ...burstReviews[0]!, id: "i3", createdAt: "2026-03-01T00:00:00Z", ratings: { teachingQuality: 5, safety: 5, infrastructure: 5, administration: 5 } },
]);
assert.equal(identicalOutcome.identicalRatingGroups.length, 1, "Should flag identical rating pattern across >=3 reviews");

// 5. Unit test S8.5: School response moderation blocks reviewer identity & PII
assert.equal(
  validateSchoolResponseText("Thank you parent of Aarav for your feedback about the school.", "rev_abc123").allowed,
  false,
  "Must block reviewer identity disclosure"
);
assert.equal(
  validateSchoolResponseText("Please contact us at +91 98765 43210 regarding your concern.", "rev_abc123").allowed,
  false,
  "Must block phone PII in school response"
);
const cleanResp = validateSchoolResponseText(
  "Thank you for sharing this feedback. Our administration reviews transport feedback every month.",
  "rev_abc123"
);
assert.equal(cleanResp.allowed, true, "Clean school response should pass");

// 6. Confirm allegation keywords NEVER auto-publish
const alleg = evaluatePreModeration({
  worksWell: "",
  couldBeBetter: "There were reports of harassment and cheating during annual exams.",
  ratings: { teachingQuality: 2, safety: 1, infrastructure: 3, administration: 2 },
});
assert.equal(alleg.canAutoPublish, false);
assert.equal(alleg.hasAllegationKeywords, true);
assert.equal(alleg.requiresManualReview, true);

console.log("ALL NO-PAY-TO-DELETE, CAMPAIGN DETECTION, RESPONSE MODERATION & PRE-MOD TESTS PASSED");
