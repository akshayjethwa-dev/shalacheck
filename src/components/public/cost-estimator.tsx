"use client";

import { useMemo, useState } from "react";
import { Calculator } from "lucide-react";
import {
  computeScheduleObservedCagr,
  parseAcademicStartYear,
} from "@/lib/fees/trend";
import { formatInrFee } from "@/lib/fees/grouping";
import {
  FEE_SOURCE_TYPE_LABELS,
  formatCanonicalYear,
  formatScheduleLabel,
} from "@/lib/schemas/fee-schedule";
import type { FeeSchedule, StandardFee } from "@/types";

interface CostEstimatorProps {
  schedules: FeeSchedule[];
  /** Current academic start year (e.g. 2026 for 2026-27), supplied from the server. */
  currentAcademicStartYear: number;
}

const STANDARD_ORDER_RANK: Array<{ match: RegExp; rank: number }> = [
  { match: /nursery|play/i, rank: -3 },
  { match: /jr\.?\s*kg|lkg/i, rank: -2 },
  { match: /sr\.?\s*kg|ukg/i, rank: -1 },
];

function getStandardGradeRank(std: StandardFee): number {
  const classMatch = std.baseStandard.match(/(\d+)/);
  if (classMatch) return Number(classMatch[1]);
  for (const entry of STANDARD_ORDER_RANK) {
    if (entry.match.test(std.baseStandard)) return entry.rank;
  }
  return std.order + 1;
}

function getLatestNonNullFee(
  years: string[],
  std: StandardFee
): { value: number; startYear: number; yearLabel: string } | null {
  for (let i = years.length - 1; i >= 0; i--) {
    const val = std.fees[i];
    if (val !== null && val !== undefined && Number.isFinite(val) && val > 0) {
      const startYear = parseAcademicStartYear(years[i]!);
      if (startYear !== -1) {
        return { value: val, startYear, yearLabel: years[i]! };
      }
    }
  }
  return null;
}

export function CostEstimator({
  schedules,
  currentAcademicStartYear,
}: CostEstimatorProps) {
  const eligibleSchedules = useMemo(
    () =>
      schedules.filter(
        (s) =>
          s.status !== "draft" &&
          s.years.length > 0 &&
          s.standards.some((std) => getLatestNonNullFee(s.years, std) !== null)
      ),
    [schedules]
  );

  const [selectedScheduleId, setSelectedScheduleId] = useState<string>(
    eligibleSchedules[0]?.id ?? ""
  );

  const activeSchedule =
    eligibleSchedules.find((s) => s.id === selectedScheduleId) ??
    eligibleSchedules[0] ??
    null;

  const orderedStandards = useMemo(() => {
    if (!activeSchedule) return [];
    return [...activeSchedule.standards]
      .filter((std) => getLatestNonNullFee(activeSchedule.years, std) !== null)
      .sort((a, b) => a.order - b.order);
  }, [activeSchedule]);

  const [selectedStandardId, setSelectedStandardId] = useState<string>(
    orderedStandards[0]?.id ?? ""
  );

  const activeStandard =
    orderedStandards.find((s) => s.id === selectedStandardId) ??
    orderedStandards[0] ??
    null;

  // Include 2 past years so users can test/observe the past-entry validation explicitly
  const entryYearOptions = useMemo(() => {
    const years: Array<{ startYear: number; label: string; isPast: boolean }> = [];
    for (
      let y = currentAcademicStartYear - 2;
      y <= currentAcademicStartYear + 5;
      y++
    ) {
      years.push({
        startYear: y,
        label: formatCanonicalYear(y),
        isPast: y < currentAcademicStartYear,
      });
    }
    return years;
  }, [currentAcademicStartYear]);

  const [entryStartYear, setEntryStartYear] = useState<number>(
    currentAcademicStartYear + 1
  );

  const isPastEntryYear = entryStartYear < currentAcademicStartYear;

  const cagrSummary = useMemo(() => {
    if (!activeSchedule) {
      return { rate: 0.04, usedFallback: true, sampleStandards: 0 };
    }
    const computed = computeScheduleObservedCagr(
      activeSchedule.years,
      activeSchedule.standards,
      0.04
    );
    // Keep extreme negative/noisy historical outliers from creating nonsense projections
    const boundedRate = Math.max(0, Math.min(0.18, computed.rate));
    return {
      ...computed,
      rate: computed.usedFallback ? 0.04 : boundedRate,
    };
  }, [activeSchedule]);

  const projection = useMemo(() => {
    if (!activeSchedule || !activeStandard || isPastEntryYear) return null;

    const entryIdx = orderedStandards.findIndex(
      (s) => s.id === activeStandard.id
    );
    if (entryIdx === -1) return null;

    // Progress through the schedule's standards from entry standard up to Class 12 (or highest available standard)
    const entryRank = getStandardGradeRank(activeStandard);
    const pathway: StandardFee[] = [];
    for (let i = entryIdx; i < orderedStandards.length; i++) {
      const candidate = orderedStandards[i]!;
      const rank = getStandardGradeRank(candidate);
      if (rank >= entryRank && rank <= 12) {
        pathway.push(candidate);
      }
    }

    if (pathway.length === 0) return null;

    const rows = pathway.map((std, step) => {
      const targetStartYear = entryStartYear + step;
      const latest = getLatestNonNullFee(activeSchedule.years, std)!;
      const yearsAhead = Math.max(0, targetStartYear - latest.startYear);
      const projectedFee = Math.round(
        latest.value * Math.pow(1 + cagrSummary.rate, yearsAhead)
      );
      return {
        standardId: std.id,
        standardName: std.name,
        academicYear: formatCanonicalYear(targetStartYear),
        baseFee: latest.value,
        baseYear: latest.yearLabel,
        projectedFee,
      };
    });

    const total = rows.reduce((sum, r) => sum + r.projectedFee, 0);
    return {
      rows,
      total,
      endStandardName: rows[rows.length - 1]!.standardName,
      endYear: rows[rows.length - 1]!.academicYear,
    };
  }, [
    activeSchedule,
    activeStandard,
    orderedStandards,
    entryStartYear,
    isPastEntryYear,
    cagrSummary.rate,
  ]);

  if (!activeSchedule || !activeStandard) {
    return null;
  }

  const rateLabel = `${(cagrSummary.rate * 100).toFixed(1)}%`;

  return (
    <section
      id="cost-estimator"
      aria-labelledby="cost-estimator-heading"
      className="border border-border bg-card p-6 sm:p-7 space-y-6"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Calculator className="h-4 w-4" aria-hidden="true" />
            <span className="font-mono text-[11px] uppercase tracking-wider">
              Client-side estimator
            </span>
          </div>
          <h2
            id="cost-estimator-heading"
            className="font-display text-2xl font-medium tracking-tight text-foreground"
          >
            Total tuition cost estimator
          </h2>
          <p className="text-sm text-muted-foreground">
            Estimate cumulative tuition from your child&apos;s entry standard
            through Class 12 using historical fee growth.
          </p>
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          Source: {FEE_SOURCE_TYPE_LABELS[activeSchedule.source.type]} (derived
          projection)
        </p>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        {eligibleSchedules.length > 1 && (
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="est-schedule"
              className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
            >
              Schedule
            </label>
            <select
              id="est-schedule"
              value={activeSchedule.id}
              onChange={(e) => {
                setSelectedScheduleId(e.target.value);
                setSelectedStandardId("");
              }}
              className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              {eligibleSchedules.map((sched) => (
                <option key={sched.id} value={sched.id}>
                  {formatScheduleLabel(sched.board, sched.medium, sched.stream)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="est-standard"
            className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
          >
            Entry standard
          </label>
          <select
            id="est-standard"
            value={activeStandard.id}
            onChange={(e) => setSelectedStandardId(e.target.value)}
            className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          >
            {orderedStandards.map((std) => (
              <option key={std.id} value={std.id}>
                {std.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="est-year"
            className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
          >
            Entry academic year
          </label>
          <select
            id="est-year"
            value={entryStartYear}
            onChange={(e) => setEntryStartYear(Number(e.target.value))}
            className="h-10 w-full border border-input bg-background px-3 font-mono text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30 tabular-nums"
          >
            {entryYearOptions.map((opt) => (
              <option key={opt.startYear} value={opt.startYear}>
                {opt.label}
                {opt.isPast ? " (past)" : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isPastEntryYear ? (
        <div
          role="alert"
          className="border border-border bg-muted/30 px-4 py-4 text-sm font-medium text-foreground"
        >
          Choose a future entry year.
        </div>
      ) : projection ? (
        <div className="space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-4 border border-border bg-muted/20 px-5 py-4">
            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Projected total ({activeStandard.name} →{" "}
                {projection.endStandardName}, {projection.rows.length}{" "}
                {projection.rows.length === 1 ? "year" : "years"})
              </p>
              <p className="mt-1 font-mono text-3xl font-medium text-foreground tabular-nums">
                {formatInrFee(projection.total)}
              </p>
            </div>
            <p className="font-mono text-xs text-muted-foreground">
              {formatCanonicalYear(entryStartYear)} – {projection.endYear}
            </p>
          </div>

          <details className="group border border-border">
            <summary className="cursor-pointer list-none px-4 py-3 text-xs font-medium text-foreground hover:bg-muted/30 flex items-center justify-between">
              <span>View year-by-year projection breakdown</span>
              <span className="font-mono text-muted-foreground group-open:hidden">
                +
              </span>
              <span className="font-mono text-muted-foreground hidden group-open:inline">
                −
              </span>
            </summary>
            <div className="overflow-x-auto border-t border-border">
              <table className="w-full border-collapse text-left text-xs">
                <thead className="bg-muted/30 text-muted-foreground">
                  <tr>
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Academic year
                    </th>
                    <th scope="col" className="px-4 py-2.5 font-medium">
                      Standard
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right font-medium"
                    >
                      Latest recorded
                    </th>
                    <th
                      scope="col"
                      className="px-4 py-2.5 text-right font-medium"
                    >
                      Projected tuition
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {projection.rows.map((row) => (
                    <tr key={`${row.standardId}-${row.academicYear}`}>
                      <td className="px-4 py-2 font-mono tabular-nums text-muted-foreground">
                        {row.academicYear}
                      </td>
                      <th
                        scope="row"
                        className="px-4 py-2 font-medium text-foreground"
                      >
                        {row.standardName}
                      </th>
                      <td className="px-4 py-2 text-right font-mono tabular-nums text-muted-foreground">
                        {formatInrFee(row.baseFee)}{" "}
                        <span className="text-[11px]">({row.baseYear})</span>
                      </td>
                      <td className="px-4 py-2 text-right font-mono tabular-nums font-medium text-foreground">
                        {formatInrFee(row.projectedFee)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </div>
      ) : null}

      <div className="space-y-1 border-t border-border pt-4 text-xs text-muted-foreground">
        <p>
          <span className="font-medium text-foreground">Assumptions:</span>{" "}
          Assumes {rateLabel} annual growth, no stream change
          {cagrSummary.usedFallback
            ? " (default rate used due to insufficient multi-year history)."
            : ` (median observed CAGR across ${cagrSummary.sampleStandards} ${
                cagrSummary.sampleStandards === 1 ? "standard" : "standards"
              }).`}
        </p>
        <p className="font-medium text-foreground">
          Projection, not a quote. Excludes transport, uniform, books, activity,
          and exam fees.
        </p>
      </div>
    </section>
  );
}
