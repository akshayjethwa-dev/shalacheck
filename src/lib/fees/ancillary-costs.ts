import { formatInrFee } from "./grouping";

export const MIN_PARENT_REPORTS_FOR_ANCILLARY = 3;

export type AncillaryCostKey = "transport" | "booksAndUniform" | "activities";

export interface ParentReportAncillaryCosts {
  transport?: number;
  booksAndUniform?: number;
  activities?: number;
}

export interface AncillaryCostLineSummary {
  key: AncillaryCostKey;
  label: string;
  sourceLabel: "Parent-reported";
  sampleSize: number;
  status: "sufficient" | "insufficient";
  median: number | null;
  min: number | null;
  max: number | null;
}

export interface AncillaryCostsSummary {
  totalVerifiedReports: number;
  anySufficient: boolean;
  headlineSentence: string | null;
  lines: [
    AncillaryCostLineSummary,
    AncillaryCostLineSummary,
    AncillaryCostLineSummary,
  ];
}

function parsePositiveAmount(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value;
  }
  if (typeof value === "string") {
    const cleaned = value.replace(/[₹,\s]/g, "");
    const num = Number(cleaned);
    if (Number.isFinite(num) && num > 0) return num;
  }
  return null;
}

function pickFirstPositive(
  obj: Record<string, unknown>,
  keys: readonly string[]
): number | undefined {
  for (const key of keys) {
    const parsed = parsePositiveAmount(obj[key]);
    if (parsed !== null) return parsed;
  }
  return undefined;
}

function computeMedian(sortedValues: number[]): number {
  const len = sortedValues.length;
  if (len === 0) return 0;
  const mid = Math.floor(len / 2);
  return len % 2 === 1
    ? sortedValues[mid]!
    : Math.round((sortedValues[mid - 1]! + sortedValues[mid]!) / 2);
}

/**
 * Extracts annual ancillary line-item costs from a parent report document.
 * Supports flat fields, nested breakdown objects, and lineItems arrays.
 * Returns undefined when no valid positive ancillary amount is present.
 */
export function extractAncillaryLineItems(
  data: Record<string, unknown>
): ParentReportAncillaryCosts | undefined {
  const out: ParentReportAncillaryCosts = {};

  const applyFromObject = (obj: Record<string, unknown>) => {
    if (out.transport === undefined) {
      const transport = pickFirstPositive(obj, [
        "transportFee",
        "transport",
        "busFee",
        "bus",
      ]);
      if (transport !== undefined) out.transport = transport;
    }

    if (out.booksAndUniform === undefined) {
      const combined = pickFirstPositive(obj, [
        "booksAndUniformFee",
        "booksAndUniform",
        "booksUniformFee",
        "booksUniform",
        "books_and_uniform",
      ]);
      if (combined !== undefined) {
        out.booksAndUniform = combined;
      } else {
        const books = pickFirstPositive(obj, ["booksFee", "books"]);
        const uniform = pickFirstPositive(obj, ["uniformFee", "uniform"]);
        if (books !== undefined || uniform !== undefined) {
          out.booksAndUniform = (books ?? 0) + (uniform ?? 0);
        }
      }
    }

    if (out.activities === undefined) {
      const activities = pickFirstPositive(obj, [
        "activitiesFee",
        "activityFee",
        "activities",
        "coCurricularFee",
        "extracurricularFee",
      ]);
      if (activities !== undefined) out.activities = activities;
    }
  };

  // 1. Top-level fields
  applyFromObject(data);

  // 2. Nested breakdown objects
  for (const containerKey of [
    "lineItems",
    "ancillaryFees",
    "ancillary",
    "breakdown",
  ] as const) {
    const val = data[containerKey];
    if (val && typeof val === "object" && !Array.isArray(val)) {
      applyFromObject(val as Record<string, unknown>);
    }
  }

  // 3. Array form: lineItems: [{ label/name/category, amount/value }]
  if (Array.isArray(data.lineItems)) {
    let arrayBooksUniform = 0;
    let sawArrayBooksUniform = false;
    let arrayTransport = 0;
    let sawArrayTransport = false;
    let arrayActivities = 0;
    let sawArrayActivities = false;

    for (const entry of data.lineItems) {
      if (!entry || typeof entry !== "object") continue;
      const item = entry as Record<string, unknown>;
      const rawLabel = String(
        item.category ?? item.key ?? item.label ?? item.name ?? ""
      ).toLowerCase();
      const amount =
        parsePositiveAmount(item.amount) ?? parsePositiveAmount(item.value);
      if (amount === null) continue;

      if (rawLabel.includes("transport") || rawLabel.includes("bus")) {
        arrayTransport += amount;
        sawArrayTransport = true;
      } else if (
        rawLabel.includes("book") ||
        rawLabel.includes("uniform") ||
        rawLabel.includes("stationery")
      ) {
        arrayBooksUniform += amount;
        sawArrayBooksUniform = true;
      } else if (
        rawLabel.includes("activit") ||
        rawLabel.includes("sport") ||
        rawLabel.includes("club") ||
        rawLabel.includes("co-curricular")
      ) {
        arrayActivities += amount;
        sawArrayActivities = true;
      }
    }

    if (out.transport === undefined && sawArrayTransport) {
      out.transport = arrayTransport;
    }
    if (out.booksAndUniform === undefined && sawArrayBooksUniform) {
      out.booksAndUniform = arrayBooksUniform;
    }
    if (out.activities === undefined && sawArrayActivities) {
      out.activities = arrayActivities;
    }
  }

  return Object.keys(out).length > 0 ? out : undefined;
}

function summarizeCategory(
  key: AncillaryCostKey,
  label: string,
  values: number[]
): AncillaryCostLineSummary {
  const sampleSize = values.length;
  if (sampleSize < MIN_PARENT_REPORTS_FOR_ANCILLARY) {
    return {
      key,
      label,
      sourceLabel: "Parent-reported",
      sampleSize,
      status: "insufficient",
      median: null,
      min: null,
      max: null,
    };
  }

  const sorted = values.slice().sort((a, b) => a - b);
  return {
    key,
    label,
    sourceLabel: "Parent-reported",
    sampleSize,
    status: "sufficient",
    median: Math.round(computeMedian(sorted)),
    min: Math.round(sorted[0]!),
    max: Math.round(sorted[sorted.length - 1]!),
  };
}

/**
 * Computes typical ancillary costs beyond tuition from verified parent reports.
 * Strictly requires >= 3 verified reports for a category before exposing median/range.
 */
export function computeAncillaryCostsSummary(
  reports: ReadonlyArray<{
    receiptVerified?: boolean;
    ancillary?: ParentReportAncillaryCosts;
  }>
): AncillaryCostsSummary {
  const verified = reports.filter((r) => r.receiptVerified === true);

  const transportVals: number[] = [];
  const booksUniformVals: number[] = [];
  const activitiesVals: number[] = [];

  for (const r of verified) {
    const line = r.ancillary;
    if (!line) continue;
    if (
      typeof line.transport === "number" &&
      Number.isFinite(line.transport) &&
      line.transport > 0
    ) {
      transportVals.push(line.transport);
    }
    if (
      typeof line.booksAndUniform === "number" &&
      Number.isFinite(line.booksAndUniform) &&
      line.booksAndUniform > 0
    ) {
      booksUniformVals.push(line.booksAndUniform);
    }
    if (
      typeof line.activities === "number" &&
      Number.isFinite(line.activities) &&
      line.activities > 0
    ) {
      activitiesVals.push(line.activities);
    }
  }

  const transportLine = summarizeCategory(
    "transport",
    "Transport",
    transportVals
  );
  const booksUniformLine = summarizeCategory(
    "booksAndUniform",
    "Books and uniform",
    booksUniformVals
  );
  const activitiesLine = summarizeCategory(
    "activities",
    "Activities",
    activitiesVals
  );

  const parts: string[] = [];
  if (transportLine.status === "sufficient" && transportLine.median !== null) {
    parts.push(`transport ${formatInrFee(transportLine.median)}`);
  }
  if (
    booksUniformLine.status === "sufficient" &&
    booksUniformLine.median !== null
  ) {
    parts.push(`books and uniform ${formatInrFee(booksUniformLine.median)}`);
  }
  if (activitiesLine.status === "sufficient" && activitiesLine.median !== null) {
    parts.push(`activities ${formatInrFee(activitiesLine.median)}`);
  }

  return {
    totalVerifiedReports: verified.length,
    anySufficient: parts.length > 0,
    headlineSentence:
      parts.length > 0
        ? `Parents at this school typically also pay: ${parts.join(", ")}.`
        : null,
    lines: [transportLine, booksUniformLine, activitiesLine],
  };
}
