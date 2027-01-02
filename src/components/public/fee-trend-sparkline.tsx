// src/components/public/fee-trend-sparkline.tsx
import Link from "next/link";
import { computeStandardTrend } from "@/lib/fees/trend";
import { formatInrFee } from "@/lib/fees/grouping";
import type { FeeSchedule, StandardFee } from "@/types";

interface FeeTrendSparklineProps {
  schedule: FeeSchedule;
  scheduleSlug: string;
  selectedStandardId?: string | null;
  sourceLabel: string;
}

function pickDefaultStandard(
  years: string[],
  standards: StandardFee[]
): StandardFee | null {
  if (standards.length === 0) return null;
  const withEnoughHistory = standards.find((std) => {
    const count = years.reduce(
      (acc, _y, idx) =>
        acc + (std.fees[idx] !== null && std.fees[idx] !== undefined ? 1 : 0),
      0
    );
    return count >= 3;
  });
  return withEnoughHistory ?? standards[0] ?? null;
}

export function FeeTrendSparkline({
  schedule,
  scheduleSlug,
  selectedStandardId,
  sourceLabel,
}: FeeTrendSparklineProps) {
  const orderedStandards = [...schedule.standards].sort(
    (a, b) => a.order - b.order
  );

  const selectedStandard =
    (selectedStandardId
      ? orderedStandards.find((s) => s.id === selectedStandardId)
      : null) ?? pickDefaultStandard(schedule.years, orderedStandards);

  if (!selectedStandard) {
    return (
      <div className="border border-dashed border-border bg-card p-6 text-sm text-muted-foreground">
        No standards available to compute a fee trend.
      </div>
    );
  }

  const trend = computeStandardTrend(schedule.years, selectedStandard);

  // SVG chart geometry (server-rendered, zero client JS)
  const width = 680;
  const height = 210;
  const padLeft = 64;
  const padRight = 24;
  const padTop = 22;
  const padBottom = 38;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  let pathD = "";
  let areaD = "";
  let minVal = 0;
  let maxVal = 0;
  let midVal = 0;
  let plottedPoints: Array<{
    x: number;
    y: number;
    year: string;
    value: number;
    isCovidDrop: boolean;
  }> = [];

  if (trend.hasEnoughData && trend.points.length >= 3) {
    const rawValues = trend.points.map((p) => p.value);
    const dataMin = Math.min(...rawValues);
    const dataMax = Math.max(...rawValues);
    const span = dataMax - dataMin;
    const buffer = span === 0 ? Math.max(dataMax * 0.1, 1000) : span * 0.14;

    minVal = Math.max(0, dataMin - buffer);
    maxVal = dataMax + buffer;
    midVal = (minVal + maxVal) / 2;

    const firstYearNum = trend.points[0]!.startYear;
    const lastYearNum = trend.points[trend.points.length - 1]!.startYear;
    const yearSpan = Math.max(lastYearNum - firstYearNum, 1);

    plottedPoints = trend.points.map((pt) => {
      const x = padLeft + ((pt.startYear - firstYearNum) / yearSpan) * plotW;
      const ratio = (pt.value - minVal) / Math.max(maxVal - minVal, 1);
      const y = padTop + plotH - ratio * plotH;
      return {
        x,
        y,
        year: pt.year,
        value: pt.value,
        isCovidDrop:
          pt.year === "2020-21" && trend.covidCheck.status === "drop",
      };
    });

    pathD = plottedPoints
      .map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x.toFixed(1)},${pt.y.toFixed(1)}`)
      .join(" ");

    const baselineY = (padTop + plotH).toFixed(1);
    const firstPt = plottedPoints[0]!;
    const lastPt = plottedPoints[plottedPoints.length - 1]!;
    areaD = `${pathD} L${lastPt.x.toFixed(1)},${baselineY} L${firstPt.x.toFixed(
      1
    )},${baselineY} Z`;
  }

  const gradId = `spark-fill-${schedule.id}-${selectedStandard.id}`;

  return (
    <div
      id={`trend-${schedule.id}`}
      className="scroll-mt-24 border border-border bg-card p-5 sm:p-6 space-y-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
        <div>
          <h4 className="font-display text-lg font-medium text-foreground">
            Fee trend — {selectedStandard.name}
          </h4>
          <p className="text-xs text-muted-foreground">
            Select a standard to inspect its multi-year fee trajectory.
          </p>
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          Source: {sourceLabel} (derived series)
        </p>
      </div>

      {/* Zero-JS standard selector */}
      <nav
        aria-label={`Select standard for ${schedule.board} ${schedule.medium} trend`}
        className="flex flex-wrap gap-x-4 gap-y-2 text-xs"
      >
        {orderedStandards.map((std) => {
          const isSelected = std.id === selectedStandard.id;
          return (
            <Link
              key={std.id}
              href={`/schools/${scheduleSlug}?tab=fees&std=${encodeURIComponent(
                std.id
              )}&schedule=${encodeURIComponent(schedule.id)}#trend-${schedule.id}`}
              scroll={false}
              aria-current={isSelected ? "true" : undefined}
              className={`border-b pb-0.5 transition-colors whitespace-nowrap shrink-0 ${
                isSelected
                  ? "border-foreground font-semibold text-foreground"
                  : "border-transparent text-muted-foreground hover:border-border hover:text-foreground"
              }`}
            >
              {std.name}
            </Link>
          );
        })}
      </nav>

      {!trend.hasEnoughData ? (
        <div className="border border-dashed border-border bg-muted/20 px-5 py-8 text-center">
          <p className="text-sm font-medium text-foreground">
            Insufficient history for trend
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {selectedStandard.name} has {trend.points.length} non-null academic{" "}
            {trend.points.length === 1 ? "year" : "years"} recorded. At least 3
            approved years are required to draw a sparkline.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <svg
            viewBox={`0 0 ${width} ${height}`}
            role="img"
            aria-label={`Fee trend chart for ${selectedStandard.name} from ${trend.firstPoint?.year} to ${trend.lastPoint?.year}`}
            className="h-auto w-full min-w-[420px] max-w-[680px] text-foreground"
          >
            <title>
              {selectedStandard.name} fee history ({trend.firstPoint?.year} to{" "}
              {trend.lastPoint?.year})
            </title>
            <desc>{trend.cagrSentence}</desc>
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.12" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
              </linearGradient>
            </defs>

            {/* Horizontal gridlines */}
            {[
              { y: padTop, val: maxVal },
              { y: padTop + plotH / 2, val: midVal },
              { y: padTop + plotH, val: minVal },
            ].map((tick, idx) => (
              <g key={idx}>
                <line
                  x1={padLeft}
                  y1={tick.y}
                  x2={width - padRight}
                  y2={tick.y}
                  stroke="currentColor"
                  strokeOpacity={idx === 2 ? "0.24" : "0.1"}
                  strokeDasharray={idx === 2 ? undefined : "3 3"}
                  strokeWidth="1"
                />
                <text
                  x={padLeft - 8}
                  y={tick.y + 4}
                  textAnchor="end"
                  fill="currentColor"
                  fillOpacity="0.6"
                  fontSize="10"
                  className="font-mono tabular-nums"
                >
                  {formatInrFee(Math.round(tick.val))}
                </text>
              </g>
            ))}

            {/* Area wash & trend line */}
            <path d={areaD} fill={`url(#${gradId})`} />
            <path
              d={pathD}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
            />

            {/* Data points */}
            {plottedPoints.map((pt) => (
              <g key={pt.year}>
                {pt.isCovidDrop && (
                  <circle
                    cx={pt.x}
                    cy={pt.y}
                    r="8"
                    fill="none"
                    stroke="currentColor"
                    strokeOpacity="0.4"
                    strokeWidth="1.5"
                    strokeDasharray="2 2"
                  />
                )}
                <circle
                  cx={pt.x}
                  cy={pt.y}
                  r="3.5"
                  fill="var(--card)"
                  stroke="currentColor"
                  strokeWidth="2"
                >
                  <title>
                    {pt.year}: {formatInrFee(pt.value)}
                    {pt.isCovidDrop ? " (COVID-era reduction)" : ""}
                  </title>
                </circle>
              </g>
            ))}

            {/* X-axis labels: first, optional COVID drop point, and last */}
            {plottedPoints.map((pt, idx) => {
              const isFirst = idx === 0;
              const isLast = idx === plottedPoints.length - 1;
              const showLabel = isFirst || isLast || pt.isCovidDrop;
              if (!showLabel) return null;

              return (
                <text
                  key={`label-${pt.year}`}
                  x={pt.x}
                  y={height - 12}
                  textAnchor={isFirst ? "start" : isLast ? "end" : "middle"}
                  fill="currentColor"
                  fillOpacity={pt.isCovidDrop ? "0.9" : "0.65"}
                  fontSize="10"
                  fontWeight={pt.isCovidDrop ? "600" : "400"}
                  className="font-mono tabular-nums"
                >
                  {pt.year}
                </text>
              );
            })}
          </svg>
        </div>
      )}

      {/* Two computed sentences */}
      <div className="space-y-1.5 border-t border-border pt-4 text-sm leading-relaxed text-foreground">
        <p>{trend.cagrSentence}</p>
        <p className="text-muted-foreground">{trend.covidCheck.sentence}</p>
      </div>
    </div>
  );
}
