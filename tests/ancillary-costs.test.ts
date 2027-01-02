import assert from "node:assert/strict";
import {
  computeAncillaryCostsSummary,
  extractAncillaryLineItems,
  MIN_PARENT_REPORTS_FOR_ANCILLARY,
} from "../src/lib/fees/ancillary-costs";
import { extractParentReportFeeRecord } from "../src/lib/fees/fee-gap";

let passed = 0;

function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`PASS ${name}`);
}

test("extractAncillaryLineItems supports flat fields and combined books + uniform", () => {
  const parsed = extractAncillaryLineItems({
    transportFee: "₹12,000",
    booksFee: 4000,
    uniformFee: 2500,
    activitiesFee: 3000,
  });
  assert.deepEqual(parsed, {
    transport: 12000,
    booksAndUniform: 6500,
    activities: 3000,
  });
});

test("extractAncillaryLineItems supports nested breakdown object and lineItems array", () => {
  const nested = extractAncillaryLineItems({
    breakdown: {
      transport: 10000,
      booksAndUniform: 5500,
      activities: 2000,
    },
  });
  assert.deepEqual(nested, {
    transport: 10000,
    booksAndUniform: 5500,
    activities: 2000,
  });

  const fromArray = extractAncillaryLineItems({
    lineItems: [
      { label: "School bus transport", amount: "14,000" },
      { label: "Textbooks", amount: 3200 },
      { label: "Winter uniform", amount: 1800 },
      { label: "Annual activities", amount: 2500 },
    ],
  });
  assert.deepEqual(fromArray, {
    transport: 14000,
    booksAndUniform: 5000,
    activities: 2500,
  });
});

test("extractParentReportFeeRecord attaches ancillary line items without breaking fee totals", () => {
  const record = extractParentReportFeeRecord("rep-1", {
    totalPaid: 48000,
    receiptVerified: true,
    transportFee: 12000,
    booksAndUniformFee: 6000,
    activitiesFee: 2500,
  });
  assert.ok(record);
  assert.equal(record.amount, 48000);
  assert.equal(record.receiptVerified, true);
  assert.deepEqual(record.ancillary, {
    transport: 12000,
    booksAndUniform: 6000,
    activities: 2500,
  });
});

test("computeAncillaryCostsSummary hides ranges when fewer than 3 verified reports exist", () => {
  const summary = computeAncillaryCostsSummary([
    {
      receiptVerified: true,
      ancillary: { transport: 12000, booksAndUniform: 6000, activities: 2000 },
    },
    {
      receiptVerified: true,
      ancillary: { transport: 15000, booksAndUniform: 7000, activities: 3000 },
    },
    // Unverified report must be ignored
    {
      receiptVerified: false,
      ancillary: { transport: 18000, booksAndUniform: 8000, activities: 4000 },
    },
  ]);

  assert.equal(MIN_PARENT_REPORTS_FOR_ANCILLARY, 3);
  assert.equal(summary.totalVerifiedReports, 2);
  assert.equal(summary.anySufficient, false);
  assert.equal(summary.headlineSentence, null);
  for (const line of summary.lines) {
    assert.equal(line.status, "insufficient");
    assert.equal(line.sourceLabel, "Parent-reported");
    assert.equal(line.median, null);
    assert.equal(line.min, null);
    assert.equal(line.max, null);
    assert.equal(line.sampleSize, 2);
  }
});

test("computeAncillaryCostsSummary builds exact headline sentence and keeps per-line labels when >= 3 verified reports exist", () => {
  const summary = computeAncillaryCostsSummary([
    {
      receiptVerified: true,
      ancillary: { transport: 10000, booksAndUniform: 5000, activities: 2000 },
    },
    {
      receiptVerified: true,
      ancillary: { transport: 12000, booksAndUniform: 6500, activities: 3000 },
    },
    {
      receiptVerified: true,
      ancillary: { transport: 16000, booksAndUniform: 8000, activities: 4500 },
    },
  ]);

  assert.equal(summary.totalVerifiedReports, 3);
  assert.equal(summary.anySufficient, true);
  assert.equal(
    summary.headlineSentence,
    "Parents at this school typically also pay: transport ₹12,000, books and uniform ₹6,500, activities ₹3,000."
  );

  assert.equal(summary.lines[0].median, 12000);
  assert.equal(summary.lines[0].min, 10000);
  assert.equal(summary.lines[0].max, 16000);
  assert.equal(summary.lines[0].sourceLabel, "Parent-reported");

  assert.equal(summary.lines[1].median, 6500);
  assert.equal(summary.lines[1].sourceLabel, "Parent-reported");

  assert.equal(summary.lines[2].median, 3000);
  assert.equal(summary.lines[2].sourceLabel, "Parent-reported");
});

test("computeAncillaryCostsSummary enforces n >= 3 independently per line item", () => {
  const summary = computeAncillaryCostsSummary([
    { receiptVerified: true, ancillary: { transport: 12000, activities: 2000 } },
    { receiptVerified: true, ancillary: { transport: 14000, activities: 3000 } },
    { receiptVerified: true, ancillary: { transport: 16000 } },
  ]);

  assert.equal(summary.anySufficient, true);
  assert.equal(
    summary.headlineSentence,
    "Parents at this school typically also pay: transport ₹14,000."
  );
  assert.equal(summary.lines[0].status, "sufficient");
  assert.equal(summary.lines[1].status, "insufficient");
  assert.equal(summary.lines[2].status, "insufficient");
});

console.log(`\n${passed} ancillary-costs tests passed.`);
