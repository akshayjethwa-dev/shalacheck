"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  ArrowUpRight,
  Check,
  Copy,
  Info,
  MapPin,
  RotateCcw,
  SlidersHorizontal,
} from "lucide-react";
import { BOARD_OPTIONS } from "@/lib/schemas/school";
import {
  DEFAULT_FIT_PROFILE,
  FIT_FACTOR_META,
  FIT_STORAGE_KEY,
  buildFitSearchParams,
  computeFitRanking,
  parseFitProfileFromParams,
  type FitFactorKey,
  type FitFilters,
  type FitProfile,
} from "@/lib/fit/fit-score";
import { AddToCompareButton } from "@/components/public/add-to-compare-button";
import { NoPaidEditsLink } from "@/components/public/no-paid-edits-link";
import type { PublicSchoolCardData } from "@/lib/fees/school-card-summary";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

const MEDIUM_OPTIONS = ["English", "Gujarati", "Hindi"] as const;

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 0,
});

function formatFeeShort(school: PublicSchoolCardData): string {
  if (school.frcNotApplicable) return "FRC not applicable";
  if (!school.feeSummary) return "Fee not available";
  const { minFee, maxFee } = school.feeSummary;
  if (minFee === maxFee) return inrFormatter.format(minFee);
  return `${inrFormatter.format(minFee)} – ${inrFormatter.format(maxFee)}`;
}

interface SchoolFitFinderProps {
  schools: PublicSchoolCardData[];
  initialProfile: FitProfile;
  hasExplicitParams: boolean;
}

export function SchoolFitFinder({
  schools,
  initialProfile,
  hasExplicitParams,
}: SchoolFitFinderProps) {
  const [profile, setProfile] = useState<FitProfile>(initialProfile);
  const [userCoords, setUserCoords] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [geoStatus, setGeoStatus] = useState<
    "idle" | "loading" | "ready" | "error"
  >("idle");
  const [copied, setCopied] = useState(false);
  const hydratedRef = useRef(false);

  // One-time hydration sync between URL query and localStorage
  useEffect(() => {
    if (hydratedRef.current) return;
    hydratedRef.current = true;

    if (hasExplicitParams) {
      try {
        window.localStorage.setItem(
          FIT_STORAGE_KEY,
          buildFitSearchParams(initialProfile).toString()
        );
      } catch {
        // Ignore storage errors
      }
      return;
    }

    try {
      const saved = window.localStorage.getItem(FIT_STORAGE_KEY);
      if (saved) {
        const parsed = parseFitProfileFromParams(new URLSearchParams(saved));
        const qs = buildFitSearchParams(parsed.profile).toString();
        window.history.replaceState(
          window.history.state,
          "",
          `${window.location.pathname}?${qs}`
        );
        queueMicrotask(() => setProfile(parsed.profile));
      }
    } catch {
      // Ignore storage errors
    }
  }, [hasExplicitParams, initialProfile]);

  const commitProfile = (next: FitProfile) => {
    setProfile(next);
    const qs = buildFitSearchParams(next).toString();
    if (typeof window !== "undefined") {
      try {
        window.localStorage.setItem(FIT_STORAGE_KEY, qs);
      } catch {
        // Ignore storage errors
      }
      window.history.replaceState(
        window.history.state,
        "",
        `${window.location.pathname}?${qs}`
      );
    }
  };

  const countActiveWeights = (p: FitProfile) =>
    Object.values(p.weights).filter((v) => v > 0).length;

  const hasAnyFilter = (p: FitProfile) =>
    Boolean(
      p.filters.board ||
        p.filters.medium ||
        p.filters.maxFee !== null ||
        p.filters.maxDistanceKm !== null
    );

  const updateWeight = (key: FitFactorKey, value: number) => {
    const next: FitProfile = {
      ...profile,
      weights: { ...profile.weights, [key]: value },
    };
    commitProfile(next);
    trackAnalyticsEvent(
      "fit_used",
      {
        action: "weight_change",
        activeWeights: countActiveWeights(next),
        hasFilters: hasAnyFilter(next),
      },
      { dedupeKey: "fit_used:weight_change" }
    );
  };

  const updateFilter = <K extends keyof FitFilters>(
    key: K,
    value: FitFilters[K]
  ) => {
    const next: FitProfile = {
      ...profile,
      filters: { ...profile.filters, [key]: value },
    };
    commitProfile(next);
    trackAnalyticsEvent(
      "fit_used",
      {
        action: "filter_change",
        activeWeights: countActiveWeights(next),
        hasFilters: hasAnyFilter(next),
      },
      { dedupeKey: "fit_used:filter_change" }
    );
  };

  const handleReset = () => {
    setProfile(DEFAULT_FIT_PROFILE);
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(FIT_STORAGE_KEY);
      } catch {
        // Ignore storage errors
      }
      window.history.replaceState(
        window.history.state,
        "",
        window.location.pathname
      );
    }
  };

  const handleCopyLink = async () => {
    if (typeof window === "undefined") return;
    const qs = buildFitSearchParams(profile).toString();
    const url = `${window.location.origin}/fit?${qs}`;
    try {
      await navigator.clipboard.writeText(url);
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

  const result = useMemo(
    () =>
      computeFitRanking({
        schools,
        profile,
        userCoords,
      }),
    [schools, profile, userCoords]
  );

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[340px_1fr]">
      {/* Controls panel */}
      <aside
        aria-label="Priority weights and filters"
        className="space-y-6 border border-border bg-card p-6 h-fit lg:sticky lg:top-20"
      >
        <div className="flex items-center justify-between gap-2 border-b border-border pb-3">
          <div className="inline-flex items-center gap-2 font-mono text-xs uppercase tracking-wider text-foreground">
            <SlidersHorizontal className="size-3.5" aria-hidden="true" />
            <span>Your priorities</span>
          </div>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="size-3" aria-hidden="true" />
            Reset
          </button>
        </div>

        {/* 6 Priority sliders (0–5) */}
        <div className="space-y-4">
          {FIT_FACTOR_META.map((factor) => {
            const val = profile.weights[factor.key];
            const inputId = `fit-weight-${factor.key}`;
            return (
              <div key={factor.key} className="space-y-1">
                <div className="flex items-baseline justify-between gap-2">
                  <label
                    htmlFor={inputId}
                    className="text-sm font-medium text-foreground"
                  >
                    {factor.label}
                  </label>
                  <span className="font-mono text-xs font-semibold text-foreground tabular-nums">
                    {val} / 5
                  </span>
                </div>
                <input
                  id={inputId}
                  type="range"
                  min={0}
                  max={5}
                  step={1}
                  value={val}
                  onChange={(e) =>
                    updateWeight(factor.key, Number.parseInt(e.target.value, 10))
                  }
                  className="w-full accent-foreground cursor-pointer"
                />
                <p className="text-[11px] leading-snug text-muted-foreground">
                  {factor.hint}
                </p>
              </div>
            );
          })}
        </div>

        {/* Optional filters */}
        <div className="space-y-3 border-t border-border pt-5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Optional filters
          </p>

          <label htmlFor="fit-filter-board" className="block space-y-1">
            <span className="text-xs font-medium text-foreground">Board</span>
            <select
              id="fit-filter-board"
              value={profile.filters.board}
              onChange={(e) => updateFilter("board", e.target.value)}
              className="h-9 w-full border border-input bg-background px-2.5 text-xs text-foreground"
            >
              <option value="">All boards</option>
              {BOARD_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor="fit-filter-medium" className="block space-y-1">
            <span className="text-xs font-medium text-foreground">Medium</span>
            <select
              id="fit-filter-medium"
              value={profile.filters.medium}
              onChange={(e) => updateFilter("medium", e.target.value)}
              className="h-9 w-full border border-input bg-background px-2.5 text-xs text-foreground"
            >
              <option value="">All mediums</option>
              {MEDIUM_OPTIONS.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </label>

          <label htmlFor="fit-filter-max-fee" className="block space-y-1">
            <span className="text-xs font-medium text-foreground">
              Max annual fee (₹)
            </span>
            <input
              id="fit-filter-max-fee"
              type="number"
              inputMode="numeric"
              min={0}
              step={5000}
              placeholder="e.g. 80000"
              value={profile.filters.maxFee ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                updateFilter(
                  "maxFee",
                  parsed !== null && Number.isFinite(parsed) && parsed > 0
                    ? parsed
                    : null
                );
              }}
              className="h-9 w-full border border-input bg-background px-2.5 font-mono text-xs text-foreground tabular-nums placeholder:text-muted-foreground"
            />
          </label>

          <label htmlFor="fit-filter-max-dist" className="block space-y-1">
            <span className="text-xs font-medium text-foreground">
              Max distance (km)
            </span>
            <input
              id="fit-filter-max-dist"
              type="number"
              inputMode="numeric"
              min={0}
              step={1}
              placeholder="e.g. 5"
              value={profile.filters.maxDistanceKm ?? ""}
              onChange={(e) => {
                const raw = e.target.value.trim();
                const parsed = raw ? Number(raw) : null;
                updateFilter(
                  "maxDistanceKm",
                  parsed !== null && Number.isFinite(parsed) && parsed > 0
                    ? parsed
                    : null
                );
              }}
              className="h-9 w-full border border-input bg-background px-2.5 font-mono text-xs text-foreground tabular-nums placeholder:text-muted-foreground"
            />
          </label>

          <button
            type="button"
            onClick={handleRequestLocation}
            disabled={geoStatus === "loading"}
            className="inline-flex h-9 w-full items-center justify-center gap-1.5 border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
          >
            <MapPin className="size-3.5" aria-hidden="true" />
            {geoStatus === "loading"
              ? "Detecting location…"
              : geoStatus === "ready"
                ? "Location active (commute enabled)"
                : "Use my location for commute"}
          </button>

          {geoStatus === "error" && (
            <p className="text-[11px] text-muted-foreground">
              Location unavailable — commute factor is excluded automatically.
            </p>
          )}
        </div>

        <button
          type="button"
          onClick={() => void handleCopyLink()}
          className="inline-flex h-9 w-full items-center justify-center gap-1.5 border border-foreground bg-foreground px-3 text-xs font-medium text-background hover:bg-foreground/90"
        >
          {copied ? (
            <>
              <Check className="size-3.5" aria-hidden="true" />
              Profile link copied
            </>
          ) : (
            <>
              <Copy className="size-3.5" aria-hidden="true" />
              Copy shareable profile link
            </>
          )}
        </button>
      </aside>

      {/* Ranked results panel */}
      <div className="space-y-5">
        {!result.valid ? (
          <div
            role="alert"
            className="flex items-start gap-3 border border-destructive/40 bg-destructive/5 p-6 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
            <div className="space-y-1">
              <p className="font-semibold">All priority weights are zero</p>
              <p className="text-xs">{result.error}</p>
            </div>
          </div>
        ) : schools.length === 0 ? (
          <div className="border border-dashed border-border bg-card p-10 text-center space-y-3">
            <h2 className="font-display text-xl font-medium text-foreground">
              No published schools yet
            </h2>
            <p className="text-sm text-muted-foreground">
              Once schools are published with official disclosures, fees, or
              verified reviews, your ranked fit shortlist will appear here.
            </p>
          </div>
        ) : result.filteredCount === 0 ? (
          <div className="border border-dashed border-border bg-card p-8 sm:p-10 space-y-5">
            <div className="space-y-1.5">
              <h2 className="font-display text-2xl font-medium text-foreground">
                No schools match all selected filters
              </h2>
              <p className="text-sm text-muted-foreground">
                Try relaxing one filter below to see matching schools immediately.
              </p>
            </div>

            {result.relaxSuggestions.length > 0 && (
              <div className="space-y-2">
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  Relax one filter
                </p>
                <div className="flex flex-wrap gap-2.5">
                  {result.relaxSuggestions.map((sug) => (
                    <button
                      key={sug.filterKey}
                      type="button"
                      onClick={() =>
                        updateFilter(
                          sug.filterKey,
                          sug.filterKey === "board" || sug.filterKey === "medium"
                            ? ""
                            : null
                        )
                      }
                      className="inline-flex h-9 items-center gap-2 border border-border bg-background px-3.5 text-xs font-medium text-foreground hover:border-foreground hover:bg-muted"
                    >
                      <span>{sug.label}</span>
                      <span className="font-mono text-muted-foreground tabular-nums">
                        ({sug.resultingCount}{" "}
                        {sug.resultingCount === 1 ? "school" : "schools"})
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleReset}
              className="inline-flex h-9 items-center gap-1.5 border border-foreground bg-foreground px-4 text-xs font-medium text-background hover:bg-foreground/90"
            >
              <RotateCcw className="size-3.5" aria-hidden="true" />
              Reset all filters &amp; weights
            </button>
          </div>
        ) : (
          <>
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-3">
              <p className="font-mono text-xs uppercase tracking-wider text-muted-foreground tabular-nums">
                {result.ranked.length}{" "}
                {result.ranked.length === 1 ? "school" : "schools"} ranked by
                your priorities
              </p>
              <p className="text-xs text-muted-foreground">
                Missing factors are excluded (never scored as 0)
              </p>
            </div>

            <div className="space-y-4">
              {result.ranked.map((entry) => {
                const { school } = entry;
                const activeFactors = entry.factors.filter((f) => f.weight > 0);
                const whyText =
                  entry.highlights.length > 0
                    ? entry.highlights.join(" · ")
                    : "Matched using available weighted factors";

                return (
                  <article
                    key={school.id}
                    className="border border-border bg-card p-5 sm:p-6 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span className="border border-border bg-muted/40 px-2 py-0.5 font-mono font-semibold text-foreground tabular-nums">
                            #{entry.rank}
                          </span>
                          <span>
                            {school.board} · {school.medium} ·{" "}
                            {school.city || "Location pending"}
                          </span>
                          <span>· {formatFeeShort(school)}</span>
                        </div>
                        <h2 className="font-display text-2xl font-medium text-foreground">
                          <Link
                            href={`/schools/${school.slug}`}
                            className="inline-flex items-baseline gap-1 hover:underline underline-offset-4"
                          >
                            <span>{school.name}</span>
                            <ArrowUpRight
                              className="size-4 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </Link>
                        </h2>
                        <p className="text-sm text-foreground/90">
                          <span className="font-medium">Why this matches:</span>{" "}
                          {whyText}
                        </p>
                      </div>

                      <div className="text-left sm:text-right shrink-0 space-y-2">
                        {entry.fitScore !== null ? (
                          <div>
                            <p className="font-mono text-3xl font-medium tracking-tight text-foreground tabular-nums">
                              {entry.fitScore}
                              <span className="text-base text-muted-foreground">
                                /100
                              </span>
                            </p>
                            <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                              Fit match
                            </p>
                          </div>
                        ) : (
                          <p className="text-xs font-medium text-muted-foreground max-w-[160px]">
                            Insufficient data for selected weights
                          </p>
                        )}
                        <AddToCompareButton
                          schoolSlug={school.slug}
                          schoolName={school.name}
                          variant="card"
                        />
                      </div>
                    </div>

                    {/* Active factor bars */}
                    <div className="grid grid-cols-1 gap-2.5 border-t border-border pt-3 sm:grid-cols-2 lg:grid-cols-3">
                      {activeFactors.map((factor) => {
                        const pct =
                          factor.normalized !== null
                            ? Math.round(factor.normalized * 100)
                            : null;
                        return (
                          <div key={factor.key} className="space-y-1 text-xs">
                            <div className="flex items-baseline justify-between gap-2">
                              <span className="text-muted-foreground">
                                {factor.label} (w={factor.weight})
                              </span>
                              <span className="font-mono font-medium text-foreground tabular-nums">
                                {pct !== null ? `${pct}%` : "Excluded"}
                              </span>
                            </div>
                            <div className="h-1.5 w-full bg-muted overflow-hidden">
                              {pct !== null && (
                                <div
                                  className="h-full bg-foreground"
                                  style={{ width: `${pct}%` }}
                                />
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Fallback / excluded transparency notes */}
                    {entry.excludedNotes.length > 0 && (
                      <div className="flex items-start gap-2 bg-muted/20 border border-border px-3.5 py-2.5 text-[11px] text-muted-foreground">
                        <Info
                          className="mt-0.5 size-3.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>{entry.excludedNotes.join(" · ")}</span>
                      </div>
                    )}
                    <div className="border-t border-border pt-2.5">
                      <NoPaidEditsLink />
                    </div>
                  </article>
                );
              })}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
