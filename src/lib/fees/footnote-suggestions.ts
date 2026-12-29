import type { StandardFee } from "@/types";

export type FootnoteSuggestionKind =
  | "fee_reduction_rebound"
  | "latest_year_unapproved"
  | "drop_without_rebound";

export interface FootnoteSuggestion {
  /** Stable pattern fingerprint used to keep dismissed suggestions hidden until data changes. */
  id: string;
  kind: FootnoteSuggestionKind;
  title: string;
  /** Exact footnote text appended to schedule.notes[] when accepted. */
  text: string;
  /** Human-readable evidence summary for admin verification. */
  detail: string;
  affectedYears: string[];
}

interface DropEvent {
  year: string;
  prevYear: string;
  nextYear: string | null;
  prevMedian: number;
  currMedian: number;
  nextMedian: number | null;
  dropPercent: number;
}

const DROP_THRESHOLD = 0.2; // Strictly greater than 20% drop

function formatInrCompact(value: number): string {
  const isWhole = Number.isInteger(value);
  return `₹${new Intl.NumberFormat("en-IN", {
    minimumFractionDigits: 0,
    maximumFractionDigits: isWhole ? 0 : 2,
  }).format(value)}`;
}

export function computeMedian(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return sorted[mid]!;
  }
  return (sorted[mid - 1]! + sorted[mid]!) / 2;
}

function getColumnMedian(
  standards: StandardFee[],
  colIndex: number
): number | null {
  const vals: number[] = [];
  for (const std of standards) {
    const fee = std.fees[colIndex];
    if (typeof fee === "number" && Number.isFinite(fee)) {
      vals.push(fee);
    }
  }
  return computeMedian(vals);
}

/**
 * Computes ALL currently triggered footnote suggestions for a single schedule,
 * consolidated to at most one suggestion per pattern per schedule.
 *
 * Does NOT filter out dismissed or already-accepted suggestions — callers can
 * inspect active IDs for dismissal pruning on save.
 */
export function detectFootnoteSuggestions(
  years: string[],
  standards: StandardFee[]
): FootnoteSuggestion[] {
  if (years.length === 0 || standards.length === 0) {
    return [];
  }

  const suggestions: FootnoteSuggestion[] = [];
  const medians = years.map((_, colIdx) => getColumnMedian(standards, colIdx));

  // Patterns (a) and (c) require at least 2 years (a prior year Y-1 to compare against)
  if (years.length >= 2) {
    const reboundEvents: DropEvent[] = [];
    const noReboundEvents: DropEvent[] = [];

    for (let i = 1; i < years.length; i++) {
      const prevMedian = medians[i - 1] ?? null;
      const currMedian = medians[i] ?? null;

      if (prevMedian === null || currMedian === null || prevMedian <= 0) {
        continue;
      }

      const dropFraction = (prevMedian - currMedian) / prevMedian;
      if (dropFraction <= DROP_THRESHOLD) {
        continue;
      }

      const nextMedian = i + 1 < years.length ? (medians[i + 1] ?? null) : null;
      const event: DropEvent = {
        year: years[i]!,
        prevYear: years[i - 1]!,
        nextYear: i + 1 < years.length ? years[i + 1]! : null,
        prevMedian,
        currMedian,
        nextMedian,
        dropPercent: dropFraction * 100,
      };

      // (a) Rebounds if Y+1 exists and is >= Y-1
      if (nextMedian !== null && nextMedian >= prevMedian) {
        reboundEvents.push(event);
      } else {
        // (c) Drops >20% without rebounding to Y-1 in Y+1 (or is the final year)
        noReboundEvents.push(event);
      }
    }

    if (reboundEvents.length > 0) {
      const droppedYears = reboundEvents.map((e) => e.year);
      const reboundYears = reboundEvents.map((e) => e.nextYear!);
      const text =
        reboundEvents.length === 1
          ? `${droppedYears[0]} reflects a fee reduction; ${reboundYears[0]} returned to the previous trajectory.`
          : `${droppedYears.join(", ")} reflect fee reductions; ${reboundYears.join(", ")} returned to the previous trajectory.`;

      const detailParts = reboundEvents.map(
        (e) =>
          `${e.year} median ${formatInrCompact(e.currMedian)} (-${e.dropPercent.toFixed(1)}% vs ${e.prevYear} ${formatInrCompact(e.prevMedian)}), rebounded to ${formatInrCompact(e.nextMedian!)} in ${e.nextYear}`
      );

      suggestions.push({
        id: `rebound:${droppedYears.join(",")}`,
        kind: "fee_reduction_rebound",
        title: "Fee reduction with rebound",
        text,
        detail: detailParts.join(" · "),
        affectedYears: droppedYears,
      });
    }

    if (noReboundEvents.length > 0) {
      const droppedYears = noReboundEvents.map((e) => e.year);
      const text =
        noReboundEvents.length === 1
          ? `${droppedYears[0]} shows a drop from the previous year — verify against the FRC source.`
          : `${droppedYears.join(", ")} show a drop from the previous year — verify against the FRC source.`;

      const detailParts = noReboundEvents.map((e) =>
        e.nextYear && e.nextMedian !== null
          ? `${e.year} median ${formatInrCompact(e.currMedian)} (-${e.dropPercent.toFixed(1)}% vs ${e.prevYear} ${formatInrCompact(e.prevMedian)}); ${e.nextYear} remained at ${formatInrCompact(e.nextMedian)}`
          : `${e.year} median ${formatInrCompact(e.currMedian)} (-${e.dropPercent.toFixed(1)}% vs ${e.prevYear} ${formatInrCompact(e.prevMedian)})`
      );

      suggestions.push({
        id: `drop_no_rebound:${droppedYears.join(",")}`,
        kind: "drop_without_rebound",
        title: "Drop without rebound",
        text,
        detail: detailParts.join(" · "),
        affectedYears: droppedYears,
      });
    }
  }

  // (b) Latest year not approved (fires even when years.length === 1)
  const latestIndex = years.length - 1;
  const latestYear = years[latestIndex]!;
  const missingStandards = standards.filter(
    (std) => std.fees[latestIndex] === null || std.fees[latestIndex] === undefined
  );

  if (missingStandards.length > 0) {
    const count = missingStandards.length;
    const isAllMissing = count === standards.length;
    suggestions.push({
      id: `unapproved:${latestYear}`,
      kind: "latest_year_unapproved",
      title: "Latest year not approved",
      text: `${latestYear} not yet approved by FRC.`,
      detail: isAllMissing
        ? `All ${count} standard${count === 1 ? "" : "s"} are blank for ${latestYear}.`
        : `${count} of ${standards.length} standards are blank for ${latestYear}.`,
      affectedYears: [latestYear],
    });
  }

  return suggestions;
}

/**
 * Returns visible suggestions after removing dismissed IDs and footnotes
 * that already exist verbatim (case-insensitive) in schedule.notes[].
 */
export function getVisibleFootnoteSuggestions(
  years: string[],
  standards: StandardFee[],
  existingNotes: string[],
  dismissedIds: string[]
): FootnoteSuggestion[] {
  const normalizedNotes = new Set(
    existingNotes.map((n) => n.trim().toLowerCase()).filter(Boolean)
  );
  const dismissedSet = new Set(dismissedIds);

  return detectFootnoteSuggestions(years, standards).filter(
    (s) =>
      !dismissedSet.has(s.id) &&
      !normalizedNotes.has(s.text.trim().toLowerCase())
  );
}

/**
 * Keeps only dismissed suggestion IDs that are still actively triggered by the
 * latest data. When data changes so a pattern resolves, its dismissal is cleared
 * so it will re-appear if triggered again on a future save.
 */
export function pruneDismissedSuggestions(
  previousDismissedIds: string[],
  years: string[],
  standards: StandardFee[]
): string[] {
  if (previousDismissedIds.length === 0) return [];
  const activeIds = new Set(
    detectFootnoteSuggestions(years, standards).map((s) => s.id)
  );
  return Array.from(
    new Set(previousDismissedIds.filter((id) => activeIds.has(id)))
  );
}
