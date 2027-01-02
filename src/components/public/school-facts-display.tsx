import { ArrowUpRight, ChevronDown, Info } from "lucide-react";
import {
  FACT_SOURCE_LABELS,
  KNOWN_ACTIVITY_LABELS,
  partitionActivities,
  type GroupedYearFacts,
} from "@/lib/schemas/school-facts";
import {
  FACT_FIELD_META_MAP,
  formatFactValue,
} from "@/lib/schemas/school-facts-editor";
import { DISPLAY_FACT_SOURCE_LABELS } from "@/lib/schools/freshness";
import { FactFreshnessMeta } from "@/components/public/fact-freshness-meta";
import { SchoolFeedbackTrigger } from "@/components/public/school-feedback-trigger";
import type {
  FactSource,
  NotApplicableFieldKey,
  PreservedAlternateValue,
  SchoolFactFieldKey,
  SchoolFactsRecord,
} from "@/types";

function getFieldSource(
  record: SchoolFactsRecord,
  key: SchoolFactFieldKey
): FactSource {
  return record.fieldSources?.[key] ?? record.source;
}

function formatBool(val: boolean | undefined): string {
  return val ? "Yes" : "No";
}

function formatCoed(val: "coed" | "boys" | "girls"): string {
  if (val === "boys") return "Boys only";
  if (val === "girls") return "Girls only";
  return "Co-ed";
}

function FieldCell({
  fieldKey,
  label,
  value,
  source,
  sourceUrl,
  preservedAlternates,
}: {
  fieldKey: SchoolFactFieldKey;
  label: string;
  value: string;
  source: FactSource;
  sourceUrl?: string;
  preservedAlternates?: PreservedAlternateValue[];
}) {
  return (
    <div className="border-t border-border pt-3">
      <dt className="flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-muted-foreground">
        <span className="font-mono uppercase tracking-wider">{label}</span>
        {sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-0.5 text-[10px] underline underline-offset-2 hover:text-foreground"
          >
            {DISPLAY_FACT_SOURCE_LABELS[source]}
            <ArrowUpRight className="h-2.5 w-2.5" aria-hidden="true" />
          </a>
        ) : (
          <span className="text-[10px]">
            {DISPLAY_FACT_SOURCE_LABELS[source]}
          </span>
        )}
      </dt>
      <dd className="mt-1 font-mono text-sm font-medium text-foreground tabular-nums">
        {value}
      </dd>
      {preservedAlternates && preservedAlternates.length > 0 && (
        <p className="mt-1 text-[10px] leading-snug text-muted-foreground">
          Also reported:{" "}
          {preservedAlternates
            .map(
              (alt) =>
                `${formatFactValue(fieldKey, alt.value)} (${DISPLAY_FACT_SOURCE_LABELS[alt.source]})`
            )
            .join(" · ")}
        </p>
      )}
    </div>
  );
}

function FactsSectionBody({ record }: { record: SchoolFactsRecord }) {
  const { fields } = record;
  const activityParts = partitionActivities(fields.activities);

  const items: Array<{ key: SchoolFactFieldKey; label: string; value: string }> =
    [];

  if (fields.enrolmentTotal !== undefined) {
    items.push({
      key: "enrolmentTotal",
      label: "Total enrolment",
      value: fields.enrolmentTotal.toLocaleString("en-IN"),
    });
  }
  if (fields.teachersTotal !== undefined) {
    items.push({
      key: "teachersTotal",
      label: "Total teachers",
      value: fields.teachersTotal.toLocaleString("en-IN"),
    });
  }
  if (fields.ptr !== undefined) {
    items.push({
      key: "ptr",
      label: "PTR (student–teacher)",
      value: `${fields.ptr}:1`,
    });
  }
  if (fields.teachersTrainedPct !== undefined) {
    items.push({
      key: "teachersTrainedPct",
      label: "Trained teachers",
      value: `${fields.teachersTrainedPct}%`,
    });
  }
  if (fields.teachersPostGradPct !== undefined) {
    items.push({
      key: "teachersPostGradPct",
      label: "Post-grad teachers",
      value: `${fields.teachersPostGradPct}%`,
    });
  }
  if (fields.campusAreaSqm !== undefined) {
    items.push({
      key: "campusAreaSqm",
      label: "Campus area",
      value: `${fields.campusAreaSqm.toLocaleString("en-IN")} sq m`,
    });
  }
  if (fields.classrooms !== undefined) {
    items.push({
      key: "classrooms",
      label: "Classrooms",
      value: fields.classrooms.toLocaleString("en-IN"),
    });
  }
  if (fields.labs !== undefined) {
    items.push({
      key: "labs",
      label: "Labs",
      value: fields.labs.toLocaleString("en-IN"),
    });
  }
  if (fields.computers !== undefined) {
    items.push({
      key: "computers",
      label: "Computers",
      value: fields.computers.toLocaleString("en-IN"),
    });
  }
  if (fields.toiletsBoys !== undefined) {
    items.push({
      key: "toiletsBoys",
      label: "Boys toilets",
      value: String(fields.toiletsBoys),
    });
  }
  if (fields.toiletsGirls !== undefined) {
    items.push({
      key: "toiletsGirls",
      label: "Girls toilets",
      value: String(fields.toiletsGirls),
    });
  }
  if (fields.toiletsCWSN !== undefined) {
    items.push({
      key: "toiletsCWSN",
      label: "CWSN toilets",
      value: String(fields.toiletsCWSN),
    });
  }
  if (fields.class10PassPct !== undefined) {
    items.push({
      key: "class10PassPct",
      label: "Class 10 pass %",
      value: `${fields.class10PassPct}%`,
    });
  }
  if (fields.class12PassPct !== undefined) {
    items.push({
      key: "class12PassPct",
      label: "Class 12 pass %",
      value: `${fields.class12PassPct}%`,
    });
  }
  if (fields.establishedYear !== undefined) {
    items.push({
      key: "establishedYear",
      label: "Established",
      value: String(fields.establishedYear),
    });
  }
  if (fields.coed !== undefined) {
    items.push({
      key: "coed",
      label: "Co-ed status",
      value: formatCoed(fields.coed),
    });
  }

  const boolEntries: Array<{ key: SchoolFactFieldKey; label: string; value: boolean }> =
    [];
  const boolDefs: Array<{ key: SchoolFactFieldKey; label: string; val?: boolean }> = [
    { key: "library", label: "Library", val: fields.library },
    { key: "playground", label: "Playground", val: fields.playground },
    { key: "internet", label: "Internet", val: fields.internet },
    { key: "drinkingWater", label: "Drinking water", val: fields.drinkingWater },
    { key: "electricity", label: "Electricity", val: fields.electricity },
    { key: "boundaryWall", label: "Boundary wall", val: fields.boundaryWall },
    { key: "ramps", label: "Ramps", val: fields.ramps },
    { key: "cctv", label: "CCTV", val: fields.cctv },
    { key: "fireSafety", label: "Fire safety", val: fields.fireSafety },
    { key: "cwsnFacilities", label: "CWSN facilities", val: fields.cwsnFacilities },
  ];
  for (const b of boolDefs) {
    if (typeof b.val === "boolean") {
      boolEntries.push({ key: b.key, label: b.label, value: b.val });
    }
  }

  const naEntries = Object.entries(record.notApplicable ?? {})
    .filter(([, isNa]) => isNa === true)
    .map(([key]) => ({
      key,
      label: FACT_FIELD_META_MAP[key as NotApplicableFieldKey]?.label ?? key,
    }));

  return (
    <div className="space-y-6">
      {items.length > 0 && (
        <dl className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => (
            <FieldCell
              key={item.key}
              fieldKey={item.key}
              label={item.label}
              value={item.value}
              source={getFieldSource(record, item.key)}
              sourceUrl={record.fieldSourceUrls?.[item.key]}
              preservedAlternates={record.preservedAlternates?.[item.key]}
            />
          ))}
        </dl>
      )}

      {boolEntries.length > 0 && (
        <div className="space-y-2 border-t border-border pt-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Infrastructure &amp; safety checks
          </p>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5 text-xs">
            {boolEntries.map((entry) => {
              const entrySource = getFieldSource(record, entry.key);
              const entryUrl = record.fieldSourceUrls?.[entry.key];
              return (
                <div
                  key={entry.key}
                  className="border border-border bg-muted/20 px-3 py-2 space-y-0.5"
                >
                  <p className="text-muted-foreground">{entry.label}</p>
                  <p className="font-medium text-foreground">
                    {formatBool(entry.value)}{" "}
                    {entryUrl ? (
                      <a
                        href={entryUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-0.5 font-normal text-[10px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
                      >
                        · {DISPLAY_FACT_SOURCE_LABELS[entrySource]}
                        <ArrowUpRight className="h-2.5 w-2.5" aria-hidden="true" />
                      </a>
                    ) : (
                      <span className="font-normal text-[10px] text-muted-foreground">
                        · {DISPLAY_FACT_SOURCE_LABELS[entrySource]}
                      </span>
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {(activityParts.known.length > 0 || activityParts.other.length > 0) && (
        <div className="space-y-3 border-t border-border pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
              Activities
            </p>
            {record.fieldSourceUrls?.activities ? (
              <a
                href={record.fieldSourceUrls.activities}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-0.5 text-[10px] text-muted-foreground underline underline-offset-2 hover:text-foreground"
              >
                Source:{" "}
                {DISPLAY_FACT_SOURCE_LABELS[
                  getFieldSource(record, "activities")
                ]}
                <ArrowUpRight className="h-2.5 w-2.5" aria-hidden="true" />
              </a>
            ) : (
              <span className="text-[10px] text-muted-foreground">
                Source:{" "}
                {DISPLAY_FACT_SOURCE_LABELS[
                  getFieldSource(record, "activities")
                ]}
              </span>
            )}
          </div>

          {activityParts.known.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {activityParts.known.map((act) => (
                <span
                  key={act}
                  className="inline-flex items-center border border-border bg-muted/30 px-2.5 py-1 text-xs text-foreground"
                >
                  {KNOWN_ACTIVITY_LABELS[act]}
                </span>
              ))}
            </div>
          )}

          {activityParts.other.length > 0 && (
            <div className="space-y-1.5">
              <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                Other
              </p>
              <div className="flex flex-wrap gap-2">
                {activityParts.other.map((act) => (
                  <span
                    key={act}
                    className="inline-flex items-center border border-dashed border-border bg-background px-2.5 py-1 text-xs text-foreground"
                  >
                    {act}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {naEntries.length > 0 && (
        <div className="space-y-1.5 border-t border-border pt-4 text-xs text-muted-foreground">
          <p className="font-mono text-[11px] uppercase tracking-wider">
            Not applicable
          </p>
          <p>{naEntries.map((e) => e.label).join(" · ")}</p>
        </div>
      )}

      {record.cbseDisclosure && (
        <div className="space-y-4 border-t border-border pt-4">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            CBSE mandatory disclosure details
          </p>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3 lg:grid-cols-5 text-xs">
            {record.cbseDisclosure.teacherCountsByCategory?.pgt !== undefined && (
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  PGT teachers
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums text-foreground">
                  {record.cbseDisclosure.teacherCountsByCategory.pgt}
                </dd>
              </div>
            )}
            {record.cbseDisclosure.teacherCountsByCategory?.tgt !== undefined && (
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  TGT teachers
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums text-foreground">
                  {record.cbseDisclosure.teacherCountsByCategory.tgt}
                </dd>
              </div>
            )}
            {record.cbseDisclosure.teacherCountsByCategory?.prt !== undefined && (
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  PRT teachers
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums text-foreground">
                  {record.cbseDisclosure.teacherCountsByCategory.prt}
                </dd>
              </div>
            )}
            {record.cbseDisclosure.teacherCountsByCategory?.ntt !== undefined && (
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  NTT teachers
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums text-foreground">
                  {record.cbseDisclosure.teacherCountsByCategory.ntt}
                </dd>
              </div>
            )}
            {record.cbseDisclosure.teacherSectionRatio !== undefined && (
              <div>
                <dt className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                  Teacher–section ratio
                </dt>
                <dd className="mt-0.5 font-mono text-sm font-medium tabular-nums text-foreground">
                  {record.cbseDisclosure.teacherSectionRatio}:1
                </dd>
              </div>
            )}
          </dl>

          {record.cbseDisclosure.boardResultsHistory &&
            record.cbseDisclosure.boardResultsHistory.length > 0 && (
              <div className="overflow-x-auto border border-border">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-border bg-muted/20 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                    <tr>
                      <th className="px-3 py-2">Board year</th>
                      <th className="px-3 py-2 text-right">Class 10 pass %</th>
                      <th className="px-3 py-2 text-right">Class 12 pass %</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border font-mono tabular-nums">
                    {record.cbseDisclosure.boardResultsHistory.map((row) => (
                      <tr key={row.year}>
                        <td className="px-3 py-2 text-foreground">{row.year}</td>
                        <td className="px-3 py-2 text-right text-foreground">
                          {row.class10PassPct !== undefined
                            ? `${row.class10PassPct}%`
                            : "—"}
                        </td>
                        <td className="px-3 py-2 text-right text-foreground">
                          {row.class12PassPct !== undefined
                            ? `${row.class12PassPct}%`
                            : "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

          {record.cbseDisclosure.feeStructureNote && (
            <p className="text-xs leading-relaxed text-muted-foreground">
              <span className="font-medium text-foreground">
                Fee disclosure note:
              </span>{" "}
              {record.cbseDisclosure.feeStructureNote}
            </p>
          )}

          {record.cbseDisclosure.inspectionVideoUrl && (
            <p className="text-xs">
              <a
                href={record.cbseDisclosure.inspectionVideoUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
              >
                Watch school inspection video
                <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
              </a>
            </p>
          )}
        </div>
      )}

      {record.sourceUrl && (
        <div className="border-t border-border pt-4 text-xs">
          <a
            href={record.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
          >
            View {FACT_SOURCE_LABELS[record.source]} source document
            <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      )}
    </div>
  );
}

export function SchoolFactsDisplay({
  groupedYears,
  nowIso,
  schoolSlug,
  schoolName,
}: {
  groupedYears: GroupedYearFacts[];
  nowIso?: string;
  schoolSlug?: string;
  schoolName?: string;
}) {
  return (
    <div className="space-y-6">
      {groupedYears.map((group) => (
        <article
          key={group.academicYear}
          className="border border-border bg-card p-6 space-y-6"
        >
          <header className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
            <div className="space-y-3">
              <h2 className="font-display text-2xl font-medium tracking-tight text-foreground">
                Official facts · {group.academicYear}
              </h2>
              <FactFreshnessMeta
                source={group.primary.source}
                academicYear={group.primary.academicYear}
                retrievedAt={group.primary.retrievedAt}
                lastVerifiedAt={group.primary.lastVerifiedAt}
                sourceUrl={group.primary.sourceUrl}
                nowIso={nowIso}
              />
            </div>
            {schoolSlug && schoolName && (
              <SchoolFeedbackTrigger
                schoolSlug={schoolSlug}
                schoolName={schoolName}
                section="facts"
                mode="flag"
                variant="link"
                blockRef={`${group.academicYear} · ${FACT_SOURCE_LABELS[group.primary.source]}`}
                label="Flag incorrect data"
              />
            )}
          </header>

          <FactsSectionBody record={group.primary} />

          {/* Never silently merge alternate sources — disclose explicitly */}
          {group.alternates.map((alt) => (
            <details
              key={alt.id}
              className="group border border-border bg-muted/15"
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-xs font-medium text-foreground">
                <span className="inline-flex items-center gap-2">
                  <Info className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
                  {alt.source === "SCHOOL_SUBMITTED"
                    ? "School-submitted figure also available (verified by admin)"
                    : `${FACT_SOURCE_LABELS[alt.source]} figure also available`}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
              </summary>
              <div className="border-t border-border bg-background p-5 space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <FactFreshnessMeta
                    source={alt.source}
                    academicYear={alt.academicYear}
                    retrievedAt={alt.retrievedAt}
                    lastVerifiedAt={alt.lastVerifiedAt}
                    sourceUrl={alt.sourceUrl}
                    nowIso={nowIso}
                  />
                  {schoolSlug && schoolName && (
                    <SchoolFeedbackTrigger
                      schoolSlug={schoolSlug}
                      schoolName={schoolName}
                      section="facts"
                      mode="flag"
                      variant="link"
                      blockRef={`${alt.academicYear} · ${FACT_SOURCE_LABELS[alt.source]}`}
                      label="Flag incorrect data"
                    />
                  )}
                </div>
                <FactsSectionBody record={alt} />
              </div>
            </details>
          ))}
        </article>
      ))}
    </div>
  );
}
