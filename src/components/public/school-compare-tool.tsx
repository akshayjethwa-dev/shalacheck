"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Copy,
  MapPin,
  Plus,
  X,
} from "lucide-react";
import {
  MAX_COMPARE_SCHOOLS,
  MIN_COMPARE_SCHOOLS,
  buildCompareUrl,
  computeDistanceKm,
  formatDistanceKm,
  parseCompareSlugsParam,
  resolveCompareSchools,
} from "@/lib/compare/compare-selection";
import { useCompareSelection } from "@/hooks/use-compare-selection";
import type { PublicSchoolCardData } from "@/lib/fees/school-card-summary";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function formatCompactInr(amount: number): string {
  return inrFormatter.format(amount).replace(/\.00$/, "");
}

function formatFeeCell(school: PublicSchoolCardData): string {
  if (school.frcNotApplicable) return "FRC not applicable";
  if (!school.feeSummary) return "Data not available";
  const { minFee, maxFee, year } = school.feeSummary;
  const range =
    minFee === maxFee
      ? formatCompactInr(minFee)
      : `${formatCompactInr(minFee)} – ${formatCompactInr(maxFee)}`;
  return `${range} (${year})`;
}

function formatFacilityCell(value: boolean | undefined): string {
  if (value === true) return "Yes";
  if (value === false) return "No";
  return "Data not available";
}

function formatOfficialScoreCell(school: PublicSchoolCardData): string {
  const s = school.officialScore;
  if (!s) return "Data not available";
  if (s.status === "scored" && s.score !== null) {
    return `${s.score}/100 (Official)`;
  }
  if (s.status === "insufficient_data") {
    return "Insufficient official data";
  }
  return "Data not available";
}

function formatParentScoreCell(school: PublicSchoolCardData): string {
  const p = school.parentScore;
  if (!p || p.kind === "none") return "Data not available";
  if (p.kind === "count_only") return p.label;
  return `${p.label} (n = ${p.reviewCount})`;
}

interface SchoolCompareToolProps {
  schools: PublicSchoolCardData[];
  initialSelectedSlugs?: string[];
  /** When true, reads and syncs selection with URL `?schools=...` and localStorage. */
  syncUrl?: boolean;
  /** Optional invalid slugs parsed on the server from `?schools=...`. */
  initialInvalidSlugs?: string[];
}

export function SchoolCompareTool({
  schools,
  initialSelectedSlugs,
  syncUrl = false,
  initialInvalidSlugs = [],
}: SchoolCompareToolProps) {
  const { slugs: storedSlugs, replaceAll } = useCompareSelection();
  const initializedRef = useRef(false);
  const [hasSynced, setHasSynced] = useState(false);

  const [localSlugs, setLocalSlugs] = useState<string[]>(() => {
    if (initialSelectedSlugs && initialSelectedSlugs.length > 0) {
      return resolveCompareSchools(initialSelectedSlugs, schools).validSchools.map(
        (s) => s.slug
      );
    }
    return [];
  });
  const ignoredSlugs = initialInvalidSlugs;
  const [addSlug, setAddSlug] = useState("");
  const [limitError, setLimitError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [geoStatus, setGeoStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");

  // External-system-only sync between URL `?schools=...` and localStorage
  useEffect(() => {
    if (!syncUrl || initializedRef.current) return;
    initializedRef.current = true;

    const urlParams = new URLSearchParams(window.location.search);
    const hasSchoolsParam = urlParams.has("schools");

    if (hasSchoolsParam) {
      const parsed = parseCompareSlugsParam(urlParams.get("schools"));
      const { validSchools } = resolveCompareSchools(parsed, schools);
      const validSlugs = validSchools.map((s) => s.slug);
      replaceAll(validSlugs);
    } else if (storedSlugs.length > 0) {
      const { validSchools } = resolveCompareSchools(storedSlugs, schools);
      const validSlugs = validSchools.map((s) => s.slug);
      if (validSlugs.length > 0) {
        window.history.replaceState(
          window.history.state,
          "",
          buildCompareUrl(validSlugs)
        );
      }
    }
    queueMicrotask(() => setHasSynced(true));
  }, [syncUrl, schools, storedSlugs, replaceAll]);

  const selectedSlugs = syncUrl
    ? hasSynced
      ? storedSlugs
      : (initialSelectedSlugs ?? storedSlugs)
    : localSlugs;

  const commitSelection = (nextSlugs: string[]) => {
    const cleaned = resolveCompareSchools(nextSlugs, schools).validSchools.map(
      (s) => s.slug
    );
    setLimitError(null);
    if (syncUrl) {
      replaceAll(cleaned);
      if (typeof window !== "undefined") {
        window.history.replaceState(
          window.history.state,
          "",
          buildCompareUrl(cleaned)
        );
      }
    } else {
      setLocalSlugs(cleaned);
    }
  };

  const handleAddSchool = () => {
    if (!addSlug) return;
    if (selectedSlugs.includes(addSlug)) {
      setAddSlug("");
      return;
    }
    if (selectedSlugs.length >= MAX_COMPARE_SCHOOLS) {
      setLimitError(
        `You can compare up to ${MAX_COMPARE_SCHOOLS} schools at a time. Remove one school before adding another.`
      );
      return;
    }
    const nextSlugs = [...selectedSlugs, addSlug];
    commitSelection(nextSlugs);
    trackAnalyticsEvent(
      "compare_add",
      {
        schoolSlug: addSlug,
        source: "compare_tool",
        selectionCount: Math.min(nextSlugs.length, MAX_COMPARE_SCHOOLS),
      },
      { dedupeKey: `compare_add:tool:${addSlug}` }
    );
    setAddSlug("");
  };

  const handleRemoveSchool = (slug: string) => {
    commitSelection(selectedSlugs.filter((s) => s !== slug));
  };

  const handleCopyShareLink = async () => {
    if (typeof window === "undefined") return;
    const shareUrl = `${window.location.origin}${buildCompareUrl(selectedSlugs)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setCopied(false);
    }
  };

  const handleRequestLocation = () => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setGeoStatus("error");
      return;
    }
    setGeoStatus("loading");
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setUserCoords({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
        });
        setGeoStatus("ready");
      },
      () => {
        setGeoStatus("error");
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const selectedSchools = useMemo(
    () => resolveCompareSchools(selectedSlugs, schools).validSchools,
    [schools, selectedSlugs]
  );

  useEffect(() => {
    if (selectedSchools.length === 0) return;
    const sortedKey = [...selectedSchools.map((s) => s.slug)].sort().join(",");
    trackAnalyticsEvent(
      "compare_view",
      {
        compareType: "user",
        schoolCount: selectedSchools.length,
      },
      { dedupeKey: `compare_view:user:${sortedKey}` }
    );
  }, [selectedSchools]);

  const hasAnyFeeGap = selectedSchools.some((s) => Boolean(s.feeGapSummary));

  const availableToAdd = useMemo(
    () => schools.filter((s) => !selectedSlugs.includes(s.slug)),
    [schools, selectedSlugs]
  );

  if (schools.length === 0) {
    return (
      <section className="border border-dashed border-border bg-card px-6 py-14 text-center space-y-3">
        <h2 className="font-display text-xl font-medium text-foreground">
          No published schools to compare yet
        </h2>
        <p className="mx-auto max-w-md text-sm text-muted-foreground">
          Once schools are published with their facts, disclosures, or available
          fee records, you will be able to compare up to {MAX_COMPARE_SCHOOLS}{" "}
          schools side by side here.
        </p>
        <div className="pt-2 flex flex-wrap items-center justify-center gap-5 text-sm">
          <Link
            href="/#directory"
            className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
          >
            Back to schools
          </Link>
          <Link
            href="/how-we-verify"
            className="text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
          >
            How we verify
          </Link>
        </div>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Selector & share bar */}
      <section
        aria-label="Manage schools in comparison"
        className="border border-border bg-card p-5 space-y-4"
      >
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="flex flex-1 min-w-[240px] flex-col gap-1.5 sm:max-w-md">
            <label
              htmlFor="compare-add-school"
              className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
            >
              Add school ({selectedSchools.length}/{MAX_COMPARE_SCHOOLS} selected)
            </label>
            <div className="flex gap-2">
              <select
                id="compare-add-school"
                value={addSlug}
                onChange={(e) => {
                  setAddSlug(e.target.value);
                  setLimitError(null);
                }}
                className="h-10 min-w-0 flex-1 border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
              >
                <option value="">Choose a school…</option>
                {availableToAdd.map((s) => (
                  <option key={s.id} value={s.slug}>
                    {s.name} ({s.city || s.board})
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={!addSlug}
                onClick={handleAddSchool}
                className="inline-flex h-10 items-center gap-1.5 border border-foreground bg-foreground px-4 text-xs font-medium text-background hover:bg-foreground/90 disabled:opacity-40 whitespace-nowrap shrink-0"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                Add
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleRequestLocation}
              disabled={geoStatus === "loading"}
              className="inline-flex h-10 items-center gap-1.5 border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted whitespace-nowrap"
            >
              <MapPin className="size-3.5" aria-hidden="true" />
              {geoStatus === "loading"
                ? "Locating…"
                : geoStatus === "ready"
                  ? "Distance updated"
                  : "Use my location"}
            </button>

            {syncUrl && selectedSchools.length > 0 && (
              <button
                type="button"
                onClick={() => void handleCopyShareLink()}
                className="inline-flex h-10 items-center gap-1.5 border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:bg-muted whitespace-nowrap"
              >
                {copied ? (
                  <>
                    <Check className="size-3.5" aria-hidden="true" />
                    Link copied
                  </>
                ) : (
                  <>
                    <Copy className="size-3.5" aria-hidden="true" />
                    Copy share link
                  </>
                )}
              </button>
            )}

            {selectedSchools.length > 0 && (
              <button
                type="button"
                onClick={() => commitSelection([])}
                className="inline-flex h-10 items-center border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted whitespace-nowrap"
              >
                Clear all
              </button>
            )}
          </div>
        </div>

        {/* Selected school chips */}
        {selectedSchools.length > 0 && (
          <div className="flex flex-wrap gap-2 border-t border-border pt-3">
            {selectedSchools.map((s) => (
              <span
                key={s.id}
                className="inline-flex items-center gap-1.5 border border-border bg-muted/30 px-2.5 py-1 text-xs text-foreground"
              >
                <span>{s.name}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveSchool(s.slug)}
                  aria-label={`Remove ${s.name} from comparison`}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>
        )}

        {/* Limit reached warning */}
        {limitError && (
          <div
            role="alert"
            className="flex items-start gap-2 border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{limitError}</span>
          </div>
        )}

        {/* Ignored invalid slugs notice */}
        {ignoredSlugs.length > 0 && (
          <p className="text-xs text-muted-foreground">
            Ignored invalid or unpublished school link(s):{" "}
            <span className="font-mono text-foreground">
              {ignoredSlugs.join(", ")}
            </span>
            . Showing remaining valid schools.
          </p>
        )}

        {geoStatus === "error" && (
          <p className="text-xs text-muted-foreground">
            Could not access your location — distance shows as “Data not available”.
          </p>
        )}
      </section>

      {/* Edge prompt when fewer than 2 schools are selected */}
      {selectedSchools.length === 0 ? (
        <div className="border border-dashed border-border bg-card p-10 text-center space-y-3">
          <h2 className="font-display text-xl font-medium text-foreground">
            Select 2–{MAX_COMPARE_SCHOOLS} schools to compare
          </h2>
          <p className="text-sm text-muted-foreground">
            Choose schools above, or click “Add to compare” on any school card in
            the directory.
          </p>
          <Link
            href="/#directory"
            className="inline-flex h-9 items-center border border-foreground bg-foreground px-4 text-xs font-medium text-background hover:bg-foreground/90"
          >
            Browse schools
          </Link>
        </div>
      ) : (
        <>
          {selectedSchools.length < MIN_COMPARE_SCHOOLS && (
            <div
              role="status"
              className="flex flex-wrap items-center justify-between gap-3 border border-amber-300 bg-amber-50/80 px-5 py-3.5 text-sm text-amber-950 dark:border-amber-800 dark:bg-amber-950/30 dark:text-amber-200"
            >
              <span>
                <strong>Add at least one more school</strong> to compare side by
                side.
              </span>
              <Link
                href="/#directory"
                className="text-xs font-medium underline underline-offset-4"
              >
                Browse directory
              </Link>
            </div>
          )}

          {/* Comparison table with sticky first column and horizontal scroll */}
          <div className="overflow-x-auto border border-border bg-card">
            <table className="w-full min-w-[600px] border-collapse text-left text-sm">
              <caption className="sr-only">
                Side-by-side comparison of selected schools across board, fees,
                PTR, teachers, campus area, key facilities, official score, parent
                score, and distance.
              </caption>
              <thead className="border-b border-border bg-muted/25">
                <tr>
                  <th
                    scope="col"
                    className="sticky left-0 z-20 w-48 min-w-[168px] border-r border-border bg-muted px-4 py-4 font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
                  >
                    Factor
                  </th>
                  {selectedSchools.map((s) => (
                    <th
                      key={s.id}
                      scope="col"
                      className="min-w-[210px] px-5 py-4 align-top"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <Link
                          href={`/schools/${s.slug}`}
                          className="inline-flex items-start gap-1 font-display text-lg font-medium leading-snug text-foreground hover:underline underline-offset-4"
                        >
                          <span>{s.name}</span>
                          <ArrowUpRight
                            className="mt-1 h-3.5 w-3.5 shrink-0 text-muted-foreground"
                            aria-hidden="true"
                          />
                        </Link>
                        <button
                          type="button"
                          onClick={() => handleRemoveSchool(s.slug)}
                          aria-label={`Remove ${s.name}`}
                          className="shrink-0 p-1 text-muted-foreground hover:text-foreground"
                        >
                          <X className="size-3.5" aria-hidden="true" />
                        </button>
                      </div>
                      <p className="mt-0.5 text-xs font-normal text-muted-foreground">
                        {s.city || "Location pending"}
                      </p>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                <CompareRow label="Board / medium">
                  {selectedSchools.map((s) => (
                    <td key={s.id} className="px-5 py-3.5 text-foreground">
                      {s.board && s.medium
                        ? `${s.board} · ${s.medium}`
                        : "Data not available"}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Fee headline">
                  {selectedSchools.map((s) => (
                    <td
                      key={s.id}
                      className="px-5 py-3.5 font-mono text-sm text-foreground tabular-nums"
                    >
                      {formatFeeCell(s)}
                    </td>
                  ))}
                </CompareRow>

                {hasAnyFeeGap && (
                  <CompareRow label="Fee gap (parent-reported)">
                    {selectedSchools.map((s) => (
                      <td
                        key={s.id}
                        className="px-5 py-3.5 font-mono text-xs text-foreground tabular-nums"
                      >
                        {s.feeGapSummary ?? "Data not available"}
                      </td>
                    ))}
                  </CompareRow>
                )}

                <CompareRow label="PTR (student–teacher)">
                  {selectedSchools.map((s) => (
                    <td
                      key={s.id}
                      className="px-5 py-3.5 font-mono text-sm text-foreground tabular-nums"
                    >
                      {typeof s.ptr === "number" && s.ptr > 0
                        ? `${s.ptr}:1`
                        : "Data not available"}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Teacher count">
                  {selectedSchools.map((s) => (
                    <td
                      key={s.id}
                      className="px-5 py-3.5 font-mono text-sm text-foreground tabular-nums"
                    >
                      {typeof s.totalTeachers === "number" && s.totalTeachers > 0
                        ? s.totalTeachers.toLocaleString("en-IN")
                        : "Data not available"}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Campus area">
                  {selectedSchools.map((s) => (
                    <td
                      key={s.id}
                      className="px-5 py-3.5 font-mono text-sm text-foreground tabular-nums"
                    >
                      {typeof s.campusAreaSqm === "number" && s.campusAreaSqm > 0
                        ? `${s.campusAreaSqm.toLocaleString("en-IN")} sq m`
                        : "Data not available"}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Facility · Library">
                  {selectedSchools.map((s) => (
                    <td key={s.id} className="px-5 py-3 text-xs text-foreground">
                      {formatFacilityCell(s.keyFacilities?.library)}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Facility · Playground">
                  {selectedSchools.map((s) => (
                    <td key={s.id} className="px-5 py-3 text-xs text-foreground">
                      {formatFacilityCell(s.keyFacilities?.playground)}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Facility · Internet">
                  {selectedSchools.map((s) => (
                    <td key={s.id} className="px-5 py-3 text-xs text-foreground">
                      {formatFacilityCell(s.keyFacilities?.internet)}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Facility · Ramps">
                  {selectedSchools.map((s) => (
                    <td key={s.id} className="px-5 py-3 text-xs text-foreground">
                      {formatFacilityCell(s.keyFacilities?.ramps)}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Facility · CCTV">
                  {selectedSchools.map((s) => (
                    <td key={s.id} className="px-5 py-3 text-xs text-foreground">
                      {formatFacilityCell(s.keyFacilities?.cctv)}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Official score (UDISE+/CBSE)">
                  {selectedSchools.map((s) => (
                    <td
                      key={s.id}
                      className="px-5 py-3.5 font-mono text-sm text-foreground tabular-nums"
                    >
                      {formatOfficialScoreCell(s)}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Parent score (not official)">
                  {selectedSchools.map((s) => (
                    <td
                      key={s.id}
                      className="px-5 py-3.5 font-mono text-xs text-foreground tabular-nums"
                    >
                      {formatParentScoreCell(s)}
                    </td>
                  ))}
                </CompareRow>

                <CompareRow label="Distance from you">
                  {selectedSchools.map((s) => {
                    const hasCoords =
                      userCoords !== null &&
                      typeof s.lat === "number" &&
                      typeof s.lng === "number";
                    return (
                      <td
                        key={s.id}
                        className="px-5 py-3.5 font-mono text-sm text-foreground tabular-nums"
                      >
                        {hasCoords
                          ? formatDistanceKm(
                              computeDistanceKm(
                                userCoords.lat,
                                userCoords.lng,
                                s.lat!,
                                s.lng!
                              )
                            )
                          : "Data not available"}
                      </td>
                    );
                  })}
                </CompareRow>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">
            Official score and Parent score are kept separate and never blended.
            Missing fields are shown as “Data not available” — never zero or
            blank.
          </p>
        </>
      )}
    </div>
  );
}

function CompareRow({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <tr>
      <th
        scope="row"
        className="sticky left-0 z-10 border-r border-border bg-card px-4 py-3.5 text-xs font-medium text-muted-foreground align-top"
      >
        {label}
      </th>
      {children}
    </tr>
  );
}
