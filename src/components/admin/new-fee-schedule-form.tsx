"use client";

import { useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  ArrowRight,
  CalendarRange,
  FileSpreadsheet,
  Loader2,
  Table2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { createFeeScheduleIdentity } from "@/app/admin/actions/school-actions";
import {
  FEE_BOARD_OPTIONS,
  FEE_MEDIUM_OPTIONS,
  FEE_SOURCE_TYPE_LABELS,
  FEE_SOURCE_TYPE_OPTIONS,
  MAX_ACADEMIC_YEAR,
  MAX_SCHEDULE_STANDARDS,
  MAX_SCHEDULE_YEARS,
  MIN_ACADEMIC_YEAR,
  STREAM_PRESET_OPTIONS,
  buildContiguousYears,
  buildScheduleIdentityKey,
  createScheduleStep1Schema,
  formatCanonicalYear,
  formatScheduleLabel,
  getDuplicateScheduleMessage,
  normalizeStreamValue,
} from "@/lib/schemas/fee-schedule";
import type { FeeSchedule, School } from "@/types";

interface NewFeeScheduleFormProps {
  school: School;
  existingSchedules: FeeSchedule[];
  dbConfigured: boolean;
  defaultSourceType?: FeeSchedule["source"]["type"];
}

const YEAR_OPTIONS = Array.from(
  { length: MAX_ACADEMIC_YEAR - MIN_ACADEMIC_YEAR + 1 },
  (_, idx) => MIN_ACADEMIC_YEAR + idx
);

const selectClass =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground";

const inputClass =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:cursor-not-allowed disabled:bg-muted/50 disabled:text-muted-foreground";

type NextDestination = "csv" | "matrix";

export function NewFeeScheduleForm({
  school,
  existingSchedules,
  dbConfigured,
  defaultSourceType = "FRC",
}: NewFeeScheduleFormProps) {
  const router = useRouter();

  const [board, setBoard] = useState<FeeSchedule["board"]>(
    FEE_BOARD_OPTIONS.includes(school.board) ? school.board : "CBSE"
  );
  const [medium, setMedium] = useState<FeeSchedule["medium"]>(
    FEE_MEDIUM_OPTIONS.includes(school.medium) ? school.medium : "English"
  );
  const [streamChoice, setStreamChoice] =
    useState<(typeof STREAM_PRESET_OPTIONS)[number]>("None");
  const [customStream, setCustomStream] = useState("");
  const [letCsvDefineYears, setLetCsvDefineYears] = useState(false);
  const [startYear, setStartYear] = useState(2017);
  const [endYear, setEndYear] = useState(2027);
  const [sourceType, setSourceType] =
    useState<FeeSchedule["source"]["type"]>(defaultSourceType);
  const [sourceUrl, setSourceUrl] = useState("");

  const [submittingTarget, setSubmittingTarget] =
    useState<NextDestination | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [serverDuplicateId, setServerDuplicateId] = useState<string | null>(
    null
  );

  const normalizedStream = useMemo(
    () => normalizeStreamValue(streamChoice, customStream),
    [streamChoice, customStream]
  );

  const identityKey = useMemo(
    () => buildScheduleIdentityKey(board, medium, normalizedStream),
    [board, medium, normalizedStream]
  );

  const duplicateSchedule = useMemo(
    () =>
      existingSchedules.find(
        (schedule) =>
          schedule.source.type === sourceType &&
          buildScheduleIdentityKey(
            schedule.board,
            schedule.medium,
            schedule.stream
          ) === identityKey
      ) ?? null,
    [existingSchedules, identityKey, sourceType]
  );

  const yearSpan = endYear - startYear + 1;
  const generatedYears = useMemo(
    () => (letCsvDefineYears ? [] : buildContiguousYears(startYear, endYear)),
    [letCsvDefineYears, startYear, endYear]
  );

  const validation = useMemo(
    () =>
      createScheduleStep1Schema.safeParse({
        board,
        medium,
        streamChoice,
        customStream,
        letCsvDefineYears,
        startYear,
        endYear,
        sourceType,
        sourceUrl,
      }),
    [
      board,
      medium,
      streamChoice,
      customStream,
      letCsvDefineYears,
      startYear,
      endYear,
      sourceType,
      sourceUrl,
    ]
  );

  const fieldErrors = useMemo(() => {
    if (validation.success) return {};
    return validation.error.flatten().fieldErrors;
  }, [validation]);

  const yearRangeError = !letCsvDefineYears ? fieldErrors.endYear?.[0] : undefined;
  const customStreamError =
    streamChoice === "Custom" ? fieldErrors.customStream?.[0] : undefined;
  const sourceUrlError = fieldErrors.sourceUrl?.[0];

  const canSubmit =
    dbConfigured &&
    validation.success &&
    !duplicateSchedule &&
    submittingTarget === null;

  async function submitWithDestination(destination: NextDestination) {
    setServerError(null);
    setServerDuplicateId(null);

    if (!validation.success) {
      setServerError(
        validation.error.issues[0]?.message ??
          "Please fix the highlighted fields before continuing."
      );
      return;
    }

    if (duplicateSchedule) {
      setServerError(
        getDuplicateScheduleMessage(board, medium, normalizedStream)
      );
      setServerDuplicateId(duplicateSchedule.id);
      return;
    }

    setSubmittingTarget(destination);
    try {
      const res = await createFeeScheduleIdentity(school.id, validation.data);
      if (!res.ok || !res.data) {
        setServerError(res.error ?? "Could not create fee schedule.");
        if (res.code === "DUPLICATE_IDENTITY" && res.data?.existingScheduleId) {
          setServerDuplicateId(res.data.existingScheduleId);
        }
        return;
      }

      const scheduleId = res.data.id;
      const targetUrl =
        destination === "csv"
          ? `/admin/schools/${school.id}/fees/${scheduleId}/import`
          : `/admin/schools/${school.id}/fees/${scheduleId}`;

      router.replace(targetUrl);
      router.refresh();
    } finally {
      setSubmittingTarget(null);
    }
  }

  function handleFormSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    void submitWithDestination(letCsvDefineYears ? "csv" : "matrix");
  }

  const effectiveDuplicateId = duplicateSchedule?.id ?? serverDuplicateId;
  const identityLabel = formatScheduleLabel(board, medium, normalizedStream);

  return (
    <form onSubmit={handleFormSubmit} className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]" noValidate>
      {/* Left column: Step-1 Identity Inputs */}
      <div className="space-y-6">
        {!dbConfigured && (
          <div
            role="status"
            className="rounded-lg border border-border bg-muted/60 px-4 py-3 text-sm text-foreground"
          >
            <p className="font-medium">Firestore not connected</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Configure the Firebase Admin environment variables from{" "}
              <code className="font-mono">.env.example</code> before creating
              fee schedules.
            </p>
          </div>
        )}

        {(duplicateSchedule || serverError) && (
          <div
            role="alert"
            className="flex flex-col gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
              <span>
                {duplicateSchedule
                  ? getDuplicateScheduleMessage(board, medium, normalizedStream)
                  : serverError}
              </span>
            </div>
            {effectiveDuplicateId && (
              <div className="pl-6">
                <Link
                  href={`/admin/schools/${school.id}/fees/${effectiveDuplicateId}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-destructive underline underline-offset-4 hover:opacity-80"
                >
                  <span>Edit existing {identityLabel} schedule</span>
                  <ArrowRight className="size-3.5" aria-hidden="true" />
                </Link>
              </div>
            )}
          </div>
        )}

        {/* Section 1: Composite Identity */}
        <section className="rounded-lg border border-border bg-card">
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">
              1. Schedule Identity
            </h2>
            <p className="text-xs text-muted-foreground">
              Each (board, medium, stream) combination creates one independent
              fee matrix. Two streams under the same board &amp; medium (for
              example General and Science) are allowed.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="schedule-board"
                className="text-sm font-medium text-foreground"
              >
                Board
              </label>
              <select
                id="schedule-board"
                value={board}
                onChange={(e) => {
                  setBoard(e.target.value as FeeSchedule["board"]);
                  setServerError(null);
                  setServerDuplicateId(null);
                }}
                disabled={submittingTarget !== null}
                className={selectClass}
              >
                {FEE_BOARD_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="schedule-medium"
                className="text-sm font-medium text-foreground"
              >
                Medium
              </label>
              <select
                id="schedule-medium"
                value={medium}
                onChange={(e) => {
                  setMedium(e.target.value as FeeSchedule["medium"]);
                  setServerError(null);
                  setServerDuplicateId(null);
                }}
                disabled={submittingTarget !== null}
                className={selectClass}
              >
                {FEE_MEDIUM_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 sm:col-span-2">
              <label
                htmlFor="schedule-stream"
                className="text-sm font-medium text-foreground"
              >
                Stream <span className="text-xs font-normal text-muted-foreground">(optional)</span>
              </label>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <select
                  id="schedule-stream"
                  value={streamChoice}
                  onChange={(e) => {
                    setStreamChoice(
                      e.target.value as (typeof STREAM_PRESET_OPTIONS)[number]
                    );
                    setServerError(null);
                    setServerDuplicateId(null);
                  }}
                  disabled={submittingTarget !== null}
                  className={selectClass}
                >
                  {STREAM_PRESET_OPTIONS.map((option) => (
                    <option key={option} value={option}>
                      {option === "None"
                        ? "None (no stream split)"
                        : option === "Custom"
                          ? "Custom stream..."
                          : option}
                    </option>
                  ))}
                </select>

                {streamChoice === "Custom" && (
                  <input
                    id="schedule-custom-stream"
                    type="text"
                    value={customStream}
                    onChange={(e) => {
                      setCustomStream(e.target.value);
                      setServerError(null);
                      setServerDuplicateId(null);
                    }}
                    placeholder="e.g. Humanities or IB Diploma"
                    aria-label="Custom stream name"
                    disabled={submittingTarget !== null}
                    className={inputClass}
                  />
                )}
              </div>
              {customStreamError ? (
                <p role="alert" className="text-xs text-destructive">
                  {customStreamError}
                </p>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Most primary and middle schools should leave this as{" "}
                  <strong className="text-foreground">None</strong>. Use streams
                  for Class 11–12 splits (e.g., Science, Commerce, Arts).
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Section 2: Academic Year Range */}
        <section className="rounded-lg border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                2. Academic Year Range
              </h2>
              <p className="text-xs text-muted-foreground">
                Generates contiguous canonical years (max {MAX_SCHEDULE_YEARS}{" "}
                years, max {MAX_SCHEDULE_STANDARDS} standards). Skipping a year
                in the middle is not allowed.
              </p>
            </div>
          </div>

          <div className="space-y-5 p-5">
            <label className="flex items-start gap-2.5 text-sm cursor-pointer">
              <input
                type="checkbox"
                checked={letCsvDefineYears}
                onChange={(e) => {
                  setLetCsvDefineYears(e.target.checked);
                  setServerError(null);
                }}
                disabled={submittingTarget !== null}
                className="mt-0.5 size-4 rounded border-input accent-primary"
              />
              <span>
                <span className="font-medium text-foreground">
                  Let CSV define years
                </span>
                <span className="block text-xs text-muted-foreground">
                  Disables the range picker below. Academic years will be read
                  from your CSV column headers during import.
                </span>
              </span>
            </label>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="schedule-start-year"
                  className="text-sm font-medium text-foreground"
                >
                  Start academic year
                </label>
                <select
                  id="schedule-start-year"
                  value={startYear}
                  onChange={(e) => {
                    setStartYear(Number(e.target.value));
                    setServerError(null);
                  }}
                  disabled={letCsvDefineYears || submittingTarget !== null}
                  className={selectClass}
                >
                  {YEAR_OPTIONS.map((year) => (
                    <option key={year} value={year}>
                      {formatCanonicalYear(year)}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="schedule-end-year"
                  className="text-sm font-medium text-foreground"
                >
                  End academic year
                </label>
                <select
                  id="schedule-end-year"
                  value={endYear}
                  onChange={(e) => {
                    setEndYear(Number(e.target.value));
                    setServerError(null);
                  }}
                  disabled={letCsvDefineYears || submittingTarget !== null}
                  className={selectClass}
                >
                  {YEAR_OPTIONS.map((year) => (
                    <option key={year} value={year}>
                      {formatCanonicalYear(year)}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {yearRangeError && (
              <p
                role="alert"
                className="flex items-center gap-1.5 text-xs font-medium text-destructive"
              >
                <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{yearRangeError}</span>
              </p>
            )}

            {/* Contiguous year preview */}
            <div className="rounded-lg border border-border bg-muted/25 p-4">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <CalendarRange className="size-3.5 text-muted-foreground" aria-hidden="true" />
                  <span>
                    {letCsvDefineYears
                      ? "Years will come from CSV headers"
                      : `Generated contiguous years`}
                  </span>
                </span>
                {!letCsvDefineYears && generatedYears.length > 0 && (
                  <span className="font-mono text-muted-foreground tabular-nums">
                    {generatedYears.length} / {MAX_SCHEDULE_YEARS}
                  </span>
                )}
              </div>

              {letCsvDefineYears ? (
                <p className="mt-2 text-xs text-muted-foreground">
                  Saving now initializes an empty years list so Step 2 (CSV
                  import) can populate canonical <code className="font-mono">YYYY-YY</code>{" "}
                  columns automatically.
                </p>
              ) : generatedYears.length > 0 ? (
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {generatedYears.map((year) => (
                    <span
                      key={year}
                      className="rounded border border-border bg-background px-2 py-0.5 font-mono text-xs text-foreground tabular-nums"
                    >
                      {year}
                    </span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-xs text-destructive">
                  {startYear >= endYear
                    ? "Start year must be earlier than end year."
                    : `Selected span is ${yearSpan} years — choose at most ${MAX_SCHEDULE_YEARS} contiguous years.`}
                </p>
              )}
            </div>
          </div>
        </section>

        {/* Section 3: Source Attribution */}
        <section className="rounded-lg border border-border bg-card">
          <div className="border-b border-border px-5 py-3.5">
            <h2 className="text-sm font-semibold text-foreground">
              3. Source Metadata
            </h2>
            <p className="text-xs text-muted-foreground">
              Record where this fee schedule originates so parents see accurate
              attribution.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="schedule-source-type"
                className="text-sm font-medium text-foreground"
              >
                Source type
              </label>
              <select
                id="schedule-source-type"
                value={sourceType}
                onChange={(e) =>
                  setSourceType(e.target.value as FeeSchedule["source"]["type"])
                }
                disabled={submittingTarget !== null}
                className={selectClass}
              >
                {FEE_SOURCE_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {FEE_SOURCE_TYPE_LABELS[option]}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="schedule-source-url"
                className="text-sm font-medium text-foreground"
              >
                Source URL <span className="text-xs font-normal text-muted-foreground">(optional)</span>
              </label>
              <input
                id="schedule-source-url"
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://..."
                disabled={submittingTarget !== null}
                className={inputClass}
              />
              {sourceUrlError && (
                <p role="alert" className="text-xs text-destructive">
                  {sourceUrlError}
                </p>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Right column: Summary & Next-Step Actions */}
      <aside className="space-y-4">
        <div className="rounded-lg border border-border bg-card p-5 xl:sticky xl:top-6 space-y-5">
          <div>
            <p className="text-xs font-medium text-muted-foreground">
              Schedule Summary
            </p>
            <h2 className="mt-1 text-base font-semibold tracking-tight text-foreground">
              {identityLabel}
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {school.name}
            </p>
          </div>

          <dl className="divide-y divide-border border-y border-border text-xs">
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-muted-foreground">Board</dt>
              <dd className="font-medium text-foreground">{board}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-muted-foreground">Medium</dt>
              <dd className="font-medium text-foreground">{medium}</dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-muted-foreground">Stream</dt>
              <dd className="font-medium text-foreground">
                {normalizedStream ?? "None"}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-muted-foreground">Years</dt>
              <dd className="font-medium text-foreground tabular-nums">
                {letCsvDefineYears
                  ? "From CSV"
                  : generatedYears.length > 0
                    ? `${generatedYears[0]} → ${generatedYears[generatedYears.length - 1]}`
                    : "Invalid range"}
              </dd>
            </div>
            <div className="flex items-center justify-between py-2.5">
              <dt className="text-muted-foreground">Limits</dt>
              <dd className="font-medium text-foreground tabular-nums">
                Max {MAX_SCHEDULE_YEARS} yrs · {MAX_SCHEDULE_STANDARDS} stds
              </dd>
            </div>
          </dl>

          <div className="space-y-2.5">
            <Button
              type="button"
              disabled={!canSubmit}
              onClick={() => void submitWithDestination("csv")}
              className="w-full cursor-pointer"
            >
              {submittingTarget === "csv" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <FileSpreadsheet className="size-4" aria-hidden="true" />
              )}
              <span>Continue to CSV import</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              disabled={!canSubmit || letCsvDefineYears}
              onClick={() => void submitWithDestination("matrix")}
              className="w-full cursor-pointer"
            >
              {submittingTarget === "matrix" ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Table2 className="size-4" aria-hidden="true" />
              )}
              <span>Open empty matrix editor</span>
            </Button>

            {letCsvDefineYears && (
              <p className="text-[11px] leading-relaxed text-muted-foreground">
                Matrix editor requires defined years — continue to CSV import so
                headers set the columns first.
              </p>
            )}
          </div>

          {existingSchedules.length > 0 && (
            <div className="border-t border-border pt-4">
              <p className="text-xs font-medium text-muted-foreground">
                Existing schedules ({existingSchedules.length})
              </p>
              <ul className="mt-2 space-y-1.5">
                {existingSchedules.map((existing) => (
                  <li key={existing.id}>
                    <Link
                      href={`/admin/schools/${school.id}/fees/${existing.id}`}
                      className="flex items-center justify-between text-xs text-foreground hover:underline underline-offset-4"
                    >
                      <span>
                        {formatScheduleLabel(
                          existing.board,
                          existing.medium,
                          existing.stream
                        )}
                      </span>
                      <span className="font-mono text-[11px] text-muted-foreground tabular-nums">
                        {existing.years.length > 0
                          ? `${existing.years.length}y`
                          : "CSV"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="border-t border-border pt-3">
            <Link
              href={`/admin/schools/${school.id}/edit`}
              className="text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
            >
              Cancel &amp; return to school
            </Link>
          </div>
        </div>
      </aside>
    </form>
  );
}
