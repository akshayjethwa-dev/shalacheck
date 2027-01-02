import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import {
  normalizeSchoolFactsPayload,
  schoolFactsInputSchema,
} from "../src/lib/schemas/school-facts";
import {
  FLAG_DAILY_RATE_LIMIT,
  FLAG_DAILY_WINDOW_MS,
  MAX_FLAG_EVIDENCE_BYTES,
  dataFlagSubmissionSchema,
  normalizeFlagStatus,
} from "../src/lib/flags/data-flag";
import { evaluateFactFreshness } from "../src/lib/schools/freshness";

// 1. CBSE_DISCLOSURE schema accepts mandatory aggregate fields & 3-year board results
{
  const parsed = schoolFactsInputSchema.safeParse({
    schoolId: "school-1",
    academicYear: "2025-26",
    source: "CBSE_DISCLOSURE",
    sourceUrl: "https://example.edu.in/mandatory-disclosure",
    retrievedAt: "2026-01-15T00:00:00.000Z",
    fields: {
      campusAreaSqm: 5000,
      classrooms: 30,
      labs: 4,
      library: true,
      internet: true,
      toiletsBoys: 10,
      toiletsGirls: 12,
      toiletsCWSN: 2,
      teachersTotal: 40,
      teachersTrainedPct: 95,
      teachersPostGradPct: 45,
    },
    cbseDisclosure: {
      inspectionVideoUrl: "https://youtube.com/watch?v=abc123",
      teacherSectionRatio: 1.5,
      teacherCountsByCategory: { pgt: 12, tgt: 14, prt: 10, ntt: 4 },
      boardResultsHistory: [
        { year: "2024-25", class10PassPct: 99.2, class12PassPct: 96.4 },
        { year: "2023-24", class10PassPct: 98.5, class12PassPct: 95.1 },
        { year: "2022-23", class10PassPct: 97.9, class12PassPct: 94.0 },
      ],
      feeStructureNote: "Published in Appendix IX PDF.",
    },
  });
  assert.equal(parsed.success, true);
  if (!parsed.success) throw new Error("Expected CBSE input to parse");

  const { facts } = normalizeSchoolFactsPayload(parsed.data);
  assert.equal(facts.source, "CBSE_DISCLOSURE");
  assert.equal(facts.sourceUrl, "https://example.edu.in/mandatory-disclosure");
  assert.equal(facts.cbseDisclosure?.teacherCountsByCategory?.pgt, 12);
  assert.equal(facts.cbseDisclosure?.boardResultsHistory?.length, 3);
  assert.equal(facts.cbseDisclosure?.teacherSectionRatio, 1.5);
}

// 2. Rejects unsafe inspection video URL scheme and > 3 board result rows
{
  const badUrl = schoolFactsInputSchema.safeParse({
    schoolId: "school-1",
    academicYear: "2025-26",
    source: "CBSE_DISCLOSURE",
    sourceUrl: "https://example.edu.in/disclosure",
    retrievedAt: "2026-01-15T00:00:00.000Z",
    fields: {},
    cbseDisclosure: {
      inspectionVideoUrl: "javascript:alert(1)",
    },
  });
  assert.equal(badUrl.success, false);

  const tooManyYears = schoolFactsInputSchema.safeParse({
    schoolId: "school-1",
    academicYear: "2025-26",
    source: "CBSE_DISCLOSURE",
    sourceUrl: "https://example.edu.in/disclosure",
    retrievedAt: "2026-01-15T00:00:00.000Z",
    fields: {},
    cbseDisclosure: {
      boardResultsHistory: [
        { year: "2025-26", class10PassPct: 99 },
        { year: "2024-25", class10PassPct: 98 },
        { year: "2023-24", class10PassPct: 97 },
        { year: "2022-23", class10PassPct: 96 },
      ],
    },
  });
  assert.equal(tooManyYears.success, false);
}

// 3. Data flag constants, status normalization, and validation
{
  assert.equal(FLAG_DAILY_RATE_LIMIT, 5);
  assert.equal(FLAG_DAILY_WINDOW_MS, 24 * 60 * 60 * 1000);
  assert.ok(MAX_FLAG_EVIDENCE_BYTES <= 500 * 1024);
  assert.equal(normalizeFlagStatus("pending"), "open");
  assert.equal(normalizeFlagStatus("open"), "open");
  assert.equal(normalizeFlagStatus("resolved"), "resolved");
  assert.equal(normalizeFlagStatus("dismissed"), "dismissed");

  const validFlag = dataFlagSubmissionSchema.safeParse({
    section: "facts",
    blockRef: "2025-26 · UDISE+",
    message: "The number of classrooms listed is outdated compared to the latest disclosure.",
    contact: "parent@example.com",
  });
  assert.equal(validFlag.success, true);

  const tooShort = dataFlagSubmissionSchema.safeParse({
    section: "fees",
    message: "wrong",
  });
  assert.equal(tooShort.success, false);
}

// 4. Staleness thresholds: <=12m fresh, >12m stale, >18m outdated ("May be outdated")
{
  const now = new Date("2027-01-01T00:00:00.000Z");

  const fresh = evaluateFactFreshness({
    retrievedAt: "2026-06-01T00:00:00.000Z",
    now,
  });
  assert.equal(fresh.status, "fresh");
  assert.equal(fresh.badgeLabel, null);

  const stale = evaluateFactFreshness({
    retrievedAt: "2025-10-01T00:00:00.000Z", // 15 months old
    now,
  });
  assert.equal(stale.status, "stale");
  assert.equal(stale.badgeLabel, "Stale");

  const outdated = evaluateFactFreshness({
    retrievedAt: "2025-04-01T00:00:00.000Z", // 21 months old
    now,
  });
  assert.equal(outdated.status, "outdated");
  assert.equal(outdated.badgeLabel, "May be outdated");
}

// 5. Public flag endpoint must never mutate schools, schoolFacts, or feeSchedules directly
{
  const routeSrc = fs.readFileSync(
    path.join(process.cwd(), "src/app/api/schools/[slug]/feedback/route.ts"),
    "utf8"
  );
  assert.equal(
    /collection\(["'](?:schools|schoolFacts|feeSchedules|schoolScores)["']\)[^;]*\.(?:set|update|delete)\(/.test(
      routeSrc
    ),
    false,
    "Flag submission route must never directly mutate public school records"
  );
  assert.ok(routeSrc.includes("FLAG_DAILY_RATE_LIMIT"));
}

console.log("cbse-flags-staleness.test.ts passed");
