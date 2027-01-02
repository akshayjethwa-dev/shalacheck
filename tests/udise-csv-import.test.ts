import assert from "node:assert/strict";
import {
  UDISE_PREVIEW_ROW_LIMIT,
  UDISE_SPECIAL_TARGETS,
  analyzeUdiseImport,
  extractAcademicYearFromText,
  isAllowedFactFieldTarget,
  matchPreparedRowsToSchools,
  normalizeAcademicYearCell,
  parseUdiseCsvText,
} from "../src/lib/facts/udise-csv-import";

// 1. Extract academic year from filename & normalize cell formats
assert.equal(extractAcademicYearFromText("udise_anand_2025-26.csv"), "2025-26");
assert.equal(extractAcademicYearFromText("UDISE_2024_2025_export.csv"), "2024-25");
assert.equal(extractAcademicYearFromText("schools.csv"), null);
assert.equal(normalizeAcademicYearCell("2025-26"), "2025-26");
assert.equal(normalizeAcademicYearCell("2025-2026"), "2025-26");
assert.equal(normalizeAcademicYearCell("2025/26"), "2025-26");
assert.equal(normalizeAcademicYearCell("2025"), "2025-26");
assert.equal(normalizeAcademicYearCell("2025-28"), null);

// 2. Allowlist rejects prototype-pollution and unknown keys
assert.equal(isAllowedFactFieldTarget("enrolmentTotal"), true);
assert.equal(isAllowedFactFieldTarget("__proto__"), false);
assert.equal(isAllowedFactFieldTarget("constructor"), false);
assert.equal(isAllowedFactFieldTarget("nonExistentField"), false);

// 3. Auto-detect columns, ignore extra columns, skip invalid & missing UDISE rows, duplicate last row wins
{
  const csv = [
    "udise_code,extra_notes,enrolment_total,teachers_total,teachers_trained_pct,library,playground,coed,activities",
    // Row 2: valid (will be overridden by duplicate Row 5)
    "24150100101,ignore me,500,20,80%,Yes,No,coed,\"sports; music\"",
    // Row 3: invalid percentage & integer
    "24150100102,bad row,not_a_num,15,150%,Yes,Yes,coed,sports",
    // Row 4: missing UDISE code
    ",no udise,300,12,75,Yes,Yes,boys,dance",
    // Row 5: duplicate of 24150100101 — LAST ROW WINS
    "24150100101,updated dup,840,35,91.5%,1,true,co-ed,\"Sports; indoor_games; sports\"",
    // Row 6: unmatched valid UDISE code
    "24150199999,unknown school,420,21,90,Yes,Yes,girls,music",
  ].join("\n");

  const parsed = parseUdiseCsvText(csv, "udise_anand_2025-26.csv");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error("Expected CSV parse success");

  assert.equal(parsed.filenameAcademicYear, "2025-26");
  assert.equal(parsed.initialMappings[0], UDISE_SPECIAL_TARGETS.UDISE_CODE);
  assert.equal(parsed.initialMappings[1], UDISE_SPECIAL_TARGETS.IGNORE); // extra column ignored
  assert.equal(parsed.initialMappings[2], "enrolmentTotal");
  assert.equal(parsed.initialMappings[3], "teachersTotal");
  assert.equal(parsed.initialMappings[4], "teachersTrainedPct");
  assert.equal(parsed.initialMappings[5], "library");
  assert.equal(parsed.initialMappings[6], "playground");
  assert.equal(parsed.initialMappings[7], "coed");
  assert.equal(parsed.initialMappings[8], "activities");

  const analysis = analyzeUdiseImport({
    parsed,
    columnMappings: parsed.initialMappings,
    fallbackAcademicYear: parsed.filenameAcademicYear,
  });

  assert.equal(analysis.missingUdiseColumn, false);
  assert.equal(analysis.missingAcademicYearSource, false);
  assert.equal(analysis.ignoredColumns.length, 1);
  assert.equal(analysis.ignoredColumns[0]?.header, "extra_notes");

  // Two skipped invalid rows: Row 3 (invalid values) + Row 4 (missing UDISE)
  assert.equal(analysis.skippedRows.length, 2);
  assert.equal(analysis.skippedRows[0]?.rowNumber, 3);
  assert.equal(analysis.skippedRows[1]?.rowNumber, 4);
  assert.ok(analysis.skippedRows[1]?.reason.includes("Missing UDISE code"));

  // Duplicate warning: Row 2 replaced by Row 5
  assert.equal(analysis.duplicateWarnings.length, 1);
  assert.equal(analysis.duplicateWarnings[0]?.udiseCode, "24150100101");
  assert.equal(analysis.duplicateWarnings[0]?.keptRowNumber, 5);
  assert.deepEqual(analysis.duplicateWarnings[0]?.droppedRowNumbers, [2]);

  // Ready rows contain last row for 24150100101 + row for 24150199999
  assert.equal(analysis.readyRows.length, 2);
  const kept = analysis.readyRows.find((r) => r.udiseCode === "24150100101")!;
  assert.equal(kept.rowNumber, 5);
  assert.equal(kept.academicYear, "2025-26");
  assert.equal(kept.fields.enrolmentTotal, 840);
  assert.equal(kept.fields.teachersTotal, 35);
  assert.equal(kept.fields.teachersTrainedPct, 91.5);
  assert.equal(kept.fields.library, true);
  assert.equal(kept.fields.playground, true);
  assert.equal(kept.fields.coed, "coed");
  assert.deepEqual(kept.fields.activities, ["sports", "indoor_games"]);

  // Preview marks Row 2 as duplicate_dropped
  const previewRow2 = analysis.previewRows.find((r) => r.rowNumber === 2);
  assert.equal(previewRow2?.status, "duplicate_dropped");

  // School matching: one matched, one unmatched, one DB school without UDISE counted
  const match = matchPreparedRowsToSchools(analysis.readyRows, [
    { id: "s1", name: "Vidyalaya A", slug: "vidyalaya-a", udiseCode: " 241501 00101 " },
    { id: "s2", name: "School Without Code", slug: "no-code" },
  ]);
  assert.equal(match.matched.length, 1);
  assert.equal(match.matched[0]?.school.id, "s1");
  assert.equal(match.unmatched.length, 1);
  assert.equal(match.unmatched[0]?.udiseCode, "24150199999");
  assert.equal(match.schoolsWithoutUdiseCount, 1);
}

// 4. Preview capped at 10 rows even with more data rows
{
  const rows = ["udise_code,academic_year,classrooms"];
  for (let i = 1; i <= 14; i++) {
    rows.push(`241501001${String(i).padStart(2, "0")},2025-26,${10 + i}`);
  }
  const parsed = parseUdiseCsvText(rows.join("\n"), "batch.csv");
  assert.equal(parsed.ok, true);
  if (!parsed.ok) throw new Error("Expected parse ok");

  const analysis = analyzeUdiseImport({
    parsed,
    columnMappings: parsed.initialMappings,
    fallbackAcademicYear: null,
  });
  assert.equal(analysis.totalRows, 14);
  assert.equal(analysis.readyRows.length, 14);
  assert.equal(analysis.previewRows.length, UDISE_PREVIEW_ROW_LIMIT);
  assert.equal(UDISE_PREVIEW_ROW_LIMIT, 10);
}

console.log("udise-csv-import.test.ts passed");
