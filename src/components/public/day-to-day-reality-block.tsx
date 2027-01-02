import Link from "next/link";
import {
  HOMEWORK_LOAD_LABELS,
  MIN_OPERATIONAL_SAMPLE_SIZE,
  TEACHER_CHANGES_LABELS,
  TRANSPORT_MODE_LABELS,
  type CategorySummary,
  type OperationalExperienceAggregate,
  type OperationalRatingSummary,
} from "@/lib/reviews/operational-aggregate";
import {
  HOMEWORK_LOAD_OPTIONS,
  TEACHER_CHANGES_OPTIONS,
  TRANSPORT_MODE_OPTIONS,
} from "@/lib/schemas/review";

interface DayToDayRealityBlockProps {
  aggregate: OperationalExperienceAggregate;
  schoolSlug: string;
}

const STAR_LEVELS = [5, 4, 3, 2, 1] as const;

function CategoryCell<T extends string>({
  title,
  summary,
  options,
  labels,
}: {
  title: string;
  summary: CategorySummary<T>;
  options: ReadonlyArray<{ value: T; label: string }>;
  labels: Record<T, string>;
}) {
  const nonZero = options.filter((opt) => summary.counts[opt.value] > 0);

  return (
    <div className="border border-border bg-background p-4 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium text-foreground">{title}</h4>
        <span className="font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
          n = {summary.n}
        </span>
      </div>

      {summary.n === 0 ? (
        <p className="text-xs text-muted-foreground">No reports yet.</p>
      ) : summary.eligible ? (
        <div className="space-y-2">
          {options.map((opt) => {
            const count = summary.counts[opt.value];
            const pct = Math.round((count / summary.n) * 100);
            return (
              <div
                key={opt.value}
                className="grid grid-cols-[7.5rem_1fr_4.25rem] items-center gap-2 text-xs"
              >
                <span className="truncate text-foreground">{labels[opt.value]}</span>
                <div className="h-1.5 bg-muted overflow-hidden">
                  <div
                    className="h-full bg-foreground/80"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-right font-mono text-muted-foreground tabular-nums whitespace-nowrap">
                  {count} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground tabular-nums">
            Raw counts only ({summary.n} of {MIN_OPERATIONAL_SAMPLE_SIZE} needed
            for %)
          </p>
          <p className="font-mono text-xs text-foreground tabular-nums">
            {nonZero
              .map((opt) => `${labels[opt.value]}: ${summary.counts[opt.value]}`)
              .join(" · ")}
          </p>
        </div>
      )}
    </div>
  );
}

function RatingCell({
  title,
  summary,
}: {
  title: string;
  summary: OperationalRatingSummary;
}) {
  const nonZeroStars = STAR_LEVELS.filter((s) => summary.distribution[s] > 0);

  return (
    <div className="border border-border bg-background p-4 space-y-3">
      <div className="flex items-baseline justify-between gap-2">
        <h4 className="text-sm font-medium text-foreground">{title}</h4>
        {summary.eligible && summary.average !== null ? (
          <span className="font-mono text-sm font-semibold text-foreground tabular-nums whitespace-nowrap">
            {summary.average.toFixed(1)} / 5{" "}
            <span className="text-xs font-normal text-muted-foreground">
              (n = {summary.n})
            </span>
          </span>
        ) : (
          <span className="font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
            n = {summary.n}
          </span>
        )}
      </div>

      {summary.n === 0 ? (
        <p className="text-xs text-muted-foreground">No ratings yet.</p>
      ) : summary.eligible && summary.average !== null ? (
        <div className="space-y-1.5">
          {STAR_LEVELS.map((star) => {
            const count = summary.distribution[star];
            const pct = Math.round((count / summary.n) * 100);
            return (
              <div
                key={star}
                className="grid grid-cols-[2.25rem_1fr_4rem] items-center gap-2 text-[11px] font-mono tabular-nums"
              >
                <span className="text-muted-foreground">{star}★</span>
                <div className="h-1.5 bg-muted overflow-hidden">
                  <div
                    className="h-full bg-foreground/80"
                    style={{ width: `${pct}%` }}
                  />
                </div>
                <span className="text-right text-muted-foreground">
                  {count} ({pct}%)
                </span>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="space-y-1.5">
          <p className="text-xs text-muted-foreground tabular-nums">
            Numeric average hidden ({summary.n} of {MIN_OPERATIONAL_SAMPLE_SIZE}{" "}
            needed) — raw counts only
          </p>
          <p className="font-mono text-xs text-foreground tabular-nums">
            {nonZeroStars
              .map((star) => `${star}★: ${summary.distribution[star]}`)
              .join(" · ")}
          </p>
        </div>
      )}
    </div>
  );
}

export function DayToDayRealityBlock({
  aggregate,
  schoolSlug,
}: DayToDayRealityBlockProps) {
  const commute = aggregate.commuteMinutes;

  return (
    <section
      aria-labelledby="day-to-day-reality-heading"
      className="border border-border bg-card p-6 space-y-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1">
          <p className="text-xs font-medium text-muted-foreground">
            Parent-reported — not official · Separate from star ratings
          </p>
          <h3
            id="day-to-day-reality-heading"
            className="font-display text-2xl font-medium text-foreground"
          >
            Day-to-day reality
          </h3>
          <p className="max-w-2xl text-xs leading-relaxed text-muted-foreground">
            Practical commute, homework load, teacher stability, campus security,
            and washroom cleanliness reported by verified parents. These details
            are never mixed into the Parent Score or Official Score.
          </p>
        </div>
        <div className="text-left sm:text-right space-y-1">
          <p className="font-mono text-xs text-muted-foreground tabular-nums">
            {aggregate.totalResponses}{" "}
            {aggregate.totalResponses === 1 ? "parent report" : "parent reports"}
          </p>
          <Link
            href={`/write-review?school=${encodeURIComponent(schoolSlug)}`}
            className="inline-block text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground whitespace-nowrap"
          >
            Add day-to-day details
          </Link>
        </div>
      </div>

      {aggregate.totalResponses === 0 ? (
        <div className="border border-dashed border-border bg-background/60 p-6 text-center space-y-2">
          <p className="text-sm font-medium text-foreground">
            No day-to-day reality reports yet
          </p>
          <p className="text-xs text-muted-foreground">
            Share commute time, transport mode, homework load, teacher changes,
            campus security, or washroom cleanliness when submitting a review or
            fee report.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
          {/* Commute time */}
          <div className="border border-border bg-background p-4 space-y-3">
            <div className="flex items-baseline justify-between gap-2">
              <h4 className="text-sm font-medium text-foreground">Commute time</h4>
              <span className="font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                n = {commute.n}
              </span>
            </div>

            {commute.n === 0 ? (
              <p className="text-xs text-muted-foreground">No reports yet.</p>
            ) : commute.eligible &&
              commute.averageMinutes !== null &&
              commute.medianMinutes !== null ? (
              <div className="grid grid-cols-3 gap-3 text-xs">
                <div>
                  <p className="text-muted-foreground">Average</p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-foreground tabular-nums">
                    {commute.averageMinutes} min
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Median</p>
                  <p className="mt-0.5 font-mono text-base font-semibold text-foreground tabular-nums">
                    {commute.medianMinutes} min
                  </p>
                </div>
                <div>
                  <p className="text-muted-foreground">Range</p>
                  <p className="mt-0.5 font-mono text-sm font-medium text-foreground tabular-nums">
                    {commute.minMinutes}–{commute.maxMinutes} min
                  </p>
                </div>
              </div>
            ) : (
              <div className="space-y-1">
                <p className="text-xs text-muted-foreground tabular-nums">
                  Numeric summary hidden ({commute.n} of{" "}
                  {MIN_OPERATIONAL_SAMPLE_SIZE} needed)
                </p>
                <p className="font-mono text-xs text-foreground tabular-nums">
                  {commute.n} raw commute{" "}
                  {commute.n === 1 ? "report" : "reports"} submitted
                </p>
              </div>
            )}
          </div>

          <CategoryCell
            title="Transport mode"
            summary={aggregate.transportMode}
            options={TRANSPORT_MODE_OPTIONS}
            labels={TRANSPORT_MODE_LABELS}
          />

          <CategoryCell
            title="Homework load"
            summary={aggregate.homeworkLoad}
            options={HOMEWORK_LOAD_OPTIONS}
            labels={HOMEWORK_LOAD_LABELS}
          />

          <CategoryCell
            title="Teacher changes"
            summary={aggregate.teacherChanges}
            options={TEACHER_CHANGES_OPTIONS}
            labels={TEACHER_CHANGES_LABELS}
          />

          <RatingCell
            title="Campus security"
            summary={aggregate.campusSecurity}
          />

          <RatingCell
            title="Washroom cleanliness"
            summary={aggregate.washroomCleanliness}
          />
        </div>
      )}

      <p className="border-t border-border pt-3 text-[11px] text-muted-foreground">
        Threshold: numeric averages, medians, and percentages appear only when at
        least {MIN_OPERATIONAL_SAMPLE_SIZE} verified parent reports exist for a
        field; below {MIN_OPERATIONAL_SAMPLE_SIZE}, raw counts only are displayed.
      </p>
    </section>
  );
}
