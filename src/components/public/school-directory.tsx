"use client";

import { useMemo } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowUpRight,
  RotateCcw,
  SearchX,
  ShieldCheck,
  Users,
} from "lucide-react";
import { BOARD_OPTIONS } from "@/lib/schemas/school";
import {
  computeParentScoreSummary,
  getClaimStatusBadge,
  getRatioOrTeacherMetric,
} from "@/lib/schools/scores";
import type { PublicSchoolCardData } from "@/lib/fees/school-card-summary";
import { AddToCompareButton } from "@/components/public/add-to-compare-button";
import { NoPaidEditsLink } from "@/components/public/no-paid-edits-link";

const inrFormatter = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function formatCompactInr(amount: number): string {
  return inrFormatter.format(amount).replace(/\.00$/, "");
}

function parsePositiveNumber(raw: string | null): number | null {
  if (!raw || !raw.trim()) return null;
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num < 0) return null;
  return num;
}

const FEE_MAX_PRESETS = [
  { label: "Any", value: "" },
  { label: "Up to ₹50,000", value: "50000" },
  { label: "Up to ₹80,000", value: "80000" },
  { label: "Up to ₹1,20,000", value: "120000" },
] as const;

interface SchoolDirectoryProps {
  schools: PublicSchoolCardData[];
}

export function SchoolDirectory({ schools }: SchoolDirectoryProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const boardFilter = searchParams.get("board")?.trim() ?? "";
  const cityFilter = searchParams.get("city")?.trim() ?? "";
  const feeMinRaw = searchParams.get("feeMin")?.trim() ?? "";
  const feeMaxRaw = searchParams.get("feeMax")?.trim() ?? "";

  const feeMin = parsePositiveNumber(feeMinRaw);
  const feeMax = parsePositiveNumber(feeMaxRaw);

  const cityOptions = useMemo(() => {
    const cities = new Set<string>();
    for (const s of schools) {
      if (s.city.trim()) cities.add(s.city.trim());
    }
    return Array.from(cities).sort((a, b) => a.localeCompare(b));
  }, [schools]);

  const updateParams = (updates: Record<string, string>) => {
    const next = new URLSearchParams(searchParams.toString());
    for (const [key, value] of Object.entries(updates)) {
      if (value.trim()) {
        next.set(key, value.trim());
      } else {
        next.delete(key);
      }
    }
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const filteredSchools = useMemo(() => {
    return schools.filter((school) => {
      if (
        boardFilter &&
        school.board.toLowerCase() !== boardFilter.toLowerCase()
      ) {
        return false;
      }
      if (
        cityFilter &&
        school.city.trim().toLowerCase() !== cityFilter.toLowerCase()
      ) {
        return false;
      }
      if (feeMin !== null || feeMax !== null) {
        // Schools without published FRC fee data do not match an active fee range filter.
        if (!school.feeSummary) return false;
        if (feeMin !== null && school.feeSummary.maxFee < feeMin) return false;
        if (feeMax !== null && school.feeSummary.minFee > feeMax) return false;
      }
      return true;
    });
  }, [schools, boardFilter, cityFilter, feeMin, feeMax]);

  const hasActiveFilters = Boolean(
    boardFilter || cityFilter || feeMinRaw || feeMaxRaw
  );

  const activeFilterSummary = [
    boardFilter ? `board: ${boardFilter}` : null,
    cityFilter ? `city: ${cityFilter}` : null,
    feeMin !== null ? `min fee: ${formatCompactInr(feeMin)}` : null,
    feeMax !== null ? `max fee: ${formatCompactInr(feeMax)}` : null,
  ]
    .filter((item): item is string => Boolean(item))
    .join(" · ");

  return (
    <section
      id="directory"
      aria-labelledby="directory-heading"
      className="mx-auto max-w-6xl px-6 py-12 sm:py-16"
    >
      <div className="flex flex-col gap-6 border-b border-border pb-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1">
            <h2
              id="directory-heading"
              className="font-display text-2xl font-medium tracking-tight text-foreground sm:text-3xl"
            >
              Schools directory
            </h2>
            <p className="text-sm text-muted-foreground">
              {schools.length === 0
                ? "No published schools yet."
                : `${filteredSchools.length} of ${schools.length} published ${
                    schools.length === 1 ? "school" : "schools"
                  }${hasActiveFilters ? " matching your filters" : ""}`}
            </p>
          </div>
          {hasActiveFilters && (
            <Link
              href="/"
              scroll={false}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              Reset filters
            </Link>
          )}
        </div>

        <form
          aria-label="Filter schools"
          onSubmit={(e) => e.preventDefault()}
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4"
        >
          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="filter-board"
              className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
            >
              Board
            </label>
            <select
              id="filter-board"
              value={boardFilter}
              onChange={(e) => updateParams({ board: e.target.value })}
              className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              <option value="">All boards</option>
              {BOARD_OPTIONS.map((b) => (
                <option key={b} value={b}>
                  {b}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="filter-city"
              className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
            >
              City
            </label>
            <select
              id="filter-city"
              value={cityFilter}
              onChange={(e) => updateParams({ city: e.target.value })}
              className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              <option value="">All cities</option>
              {cityFilter && !cityOptions.includes(cityFilter) && (
                <option value={cityFilter}>{cityFilter}</option>
              )}
              {cityOptions.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="filter-fee-min"
              className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
            >
              Min annual fee (₹)
            </label>
            <input
              id="filter-fee-min"
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              placeholder="e.g. 25000"
              value={feeMinRaw}
              onChange={(e) => updateParams({ feeMin: e.target.value })}
              className="h-10 w-full border border-input bg-background px-3 font-mono text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30 tabular-nums"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <label
              htmlFor="filter-fee-max"
              className="font-mono text-xs uppercase tracking-wider text-muted-foreground"
            >
              Max annual fee (₹)
            </label>
            <input
              id="filter-fee-max"
              type="number"
              inputMode="numeric"
              min={0}
              step={1000}
              placeholder="e.g. 80000"
              value={feeMaxRaw}
              onChange={(e) => updateParams({ feeMax: e.target.value })}
              className="h-10 w-full border border-input bg-background px-3 font-mono text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30 tabular-nums"
            />
          </div>
        </form>

        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
          <span className="font-mono uppercase tracking-wider">
            Quick ceiling:
          </span>
          {FEE_MAX_PRESETS.map((preset) => {
            const isActive = feeMaxRaw === preset.value;
            return (
              <button
                key={preset.label}
                type="button"
                onClick={() => updateParams({ feeMax: preset.value })}
                aria-pressed={isActive}
                className={`transition-colors underline-offset-4 ${
                  isActive
                    ? "font-medium text-foreground underline"
                    : "hover:text-foreground hover:underline"
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {schools.length === 0 ? (
        <div className="mt-10 border border-dashed border-border bg-card px-6 py-14 text-center">
          <h3 className="font-display text-xl font-medium text-foreground">
            No schools published yet
          </h3>
          <p className="mx-auto mt-2 max-w-md text-sm text-muted-foreground">
            Once school profiles, disclosures, and available fee records are
            published in the admin console, they will appear here for parents to
            explore and compare.
          </p>
          <div className="mt-6 flex items-center justify-center gap-6 text-sm">
            <Link
              href="/how-we-verify"
              className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
            >
              How we verify
            </Link>
            <Link
              href="/how-we-score"
              className="text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
            >
              How we score
            </Link>
            <Link
              href="/claim"
              className="text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground"
            >
              Claim your school
            </Link>
          </div>
        </div>
      ) : filteredSchools.length === 0 ? (
        <div className="mt-10 border border-dashed border-border bg-card px-6 py-14 text-center">
          <SearchX
            className="mx-auto h-6 w-6 text-muted-foreground"
            aria-hidden="true"
          />
          <h3 className="mt-4 font-display text-xl font-medium text-foreground">
            No schools match these filters
          </h3>
          <p className="mx-auto mt-2 max-w-lg text-sm text-muted-foreground">
            {activeFilterSummary
              ? `No published school matched ${activeFilterSummary}. Try widening the fee range or resetting your filters.`
              : "Try adjusting your board, city, or fee range filters."}
          </p>
          <div className="mt-6">
            <Link
              href="/"
              scroll={false}
              className="inline-flex h-10 items-center justify-center border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-foreground/90"
            >
              Reset all filters
            </Link>
          </div>
        </div>
      ) : (
        <div className="mt-10 grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredSchools.map((school) => {
            const feeSummary = school.feeSummary;
            const feeText = feeSummary
              ? feeSummary.minFee === feeSummary.maxFee
                ? formatCompactInr(feeSummary.minFee)
                : `${formatCompactInr(feeSummary.minFee)} – ${formatCompactInr(
                    feeSummary.maxFee
                  )}`
              : null;

            const ratioMetric = getRatioOrTeacherMetric({
              ptr: school.ptr,
              totalTeachers: school.totalTeachers,
            });

            const officialScore = school.officialScore;

            const parentScore =
              school.parentScore ??
              computeParentScoreSummary({
                reviewCount: school.parentReportCount ?? 0,
              });

            const claimBadge = getClaimStatusBadge(school.claimStatus);

            const secondaryFacts: string[] = [];
            if (
              typeof school.campusAreaSqm === "number" &&
              school.campusAreaSqm > 0
            ) {
              secondaryFacts.push(
                `${school.campusAreaSqm.toLocaleString("en-IN")} sq m campus`
              );
            }
            if (
              Array.isArray(school.facilities) &&
              school.facilities.length > 0
            ) {
              secondaryFacts.push(
                `${school.facilities.length} ${
                  school.facilities.length === 1 ? "facility" : "facilities"
                }`
              );
            }

            const hasOfficialScoreBadge = Boolean(
              officialScore &&
                officialScore.status === "scored" &&
                officialScore.eligible &&
                officialScore.label
            );

            const hasCommunityScoreBadge = Boolean(
              school.communityScore &&
                school.communityScore.reviewCount >= 5 &&
                school.communityScore.averageRating !== null
            );

            const hasAnyScoreOrReviewBadge =
              hasOfficialScoreBadge ||
              parentScore.kind !== "none" ||
              hasCommunityScoreBadge;

            return (
              <article
                key={school.id}
                className="group flex flex-col border border-border bg-card p-6 transition-colors hover:border-foreground/40"
              >
                {/* Top metadata + Claim status badge */}
                <div className="flex items-start justify-between gap-3">
                  <p className="text-xs font-medium text-muted-foreground">
                    {school.board} · {school.medium} ·{" "}
                    {school.city || "Location pending"}
                  </p>
                  <span
                    className={`inline-flex shrink-0 items-center gap-1 border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${
                      school.claimStatus === "verified" ||
                      school.claimStatus === "claimed"
                        ? "border-foreground/30 bg-foreground/5 text-foreground"
                        : "border-border bg-background text-muted-foreground"
                    }`}
                  >
                    {(school.claimStatus === "verified" ||
                      school.claimStatus === "claimed") && (
                      <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>{claimBadge.label}</span>
                    <span className="text-muted-foreground font-normal">
                      · {claimBadge.sourceLabel}
                    </span>
                  </span>
                </div>

                {/* School name */}
                <h3 className="mt-3 font-display text-xl font-medium leading-snug text-foreground">
                  <Link
                    href={`/schools/${school.slug}`}
                    className="focus:outline-none focus-visible:underline group-hover:underline underline-offset-4"
                  >
                    {school.name}
                  </Link>
                </h3>

                {/* Secondary campus facts */}
                {secondaryFacts.length > 0 && (
                  <p className="mt-2 text-xs leading-relaxed text-muted-foreground">
                    {secondaryFacts.join(" · ")}
                  </p>
                )}

                {/* Primary metrics row: Fee headline + PTR/Teachers (omitted if missing) */}
                <div className="mt-5 grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
                  <div>
                    <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                      {feeSummary
                        ? `Fee · ${feeSummary.year}`
                        : "Tuition fee"}{" "}
                      · Official
                    </p>
                    {feeText ? (
                      <p className="mt-1 font-mono text-base font-medium text-foreground tabular-nums">
                        {feeText}
                      </p>
                    ) : (
                      <p className="mt-1 text-xs text-muted-foreground">
                        {school.frcNotApplicable
                          ? "FRC not applicable"
                          : "Fee data not available"}
                      </p>
                    )}
                  </div>

                  {ratioMetric && (
                    <div className="sm:border-l sm:border-border sm:pl-4">
                      <p className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
                        {ratioMetric.label} · {ratioMetric.sourceLabel}
                      </p>
                      <p className="mt-1 font-mono text-base font-medium text-foreground tabular-nums">
                        {ratioMetric.value}
                      </p>
                    </div>
                  )}
                </div>

                {/* Score & review badges (each with explicit source label; omitted if missing) */}
                {hasAnyScoreOrReviewBadge ? (
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {hasOfficialScoreBadge && officialScore?.label && (
                      <span
                        title={`${officialScore.displayLabel} (v${officialScore.methodologyVersion})`}
                        className="inline-flex items-center gap-1.5 border border-border bg-muted/40 px-2.5 py-1 text-[11px] text-foreground whitespace-nowrap"
                      >
                        <ShieldCheck
                          className="h-3 w-3 text-foreground"
                          aria-hidden="true"
                        />
                        <span className="font-mono font-medium tabular-nums">
                          Score {officialScore.label}
                        </span>
                        <span className="text-muted-foreground">
                          · {officialScore.sourceLabel}
                        </span>
                      </span>
                    )}

                    {parentScore.kind === "score" && (
                      <span className="inline-flex items-center gap-1.5 border border-border bg-muted/40 px-2.5 py-1 text-[11px] text-foreground whitespace-nowrap">
                        <Users
                          className="h-3 w-3 text-foreground"
                          aria-hidden="true"
                        />
                        <span className="font-mono font-medium tabular-nums">
                          {parentScore.label} (n={parentScore.reviewCount})
                        </span>
                        <span className="text-muted-foreground">
                          · {parentScore.sourceLabel}
                        </span>
                      </span>
                    )}

                    {parentScore.kind === "count_only" && (
                      <span className="inline-flex items-center gap-1.5 border border-border bg-background px-2.5 py-1 text-[11px] text-foreground whitespace-nowrap">
                        <Users
                          className="h-3 w-3 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="font-medium tabular-nums">
                          {parentScore.label}
                        </span>
                        <span className="text-muted-foreground">
                          · {parentScore.sourceLabel}
                        </span>
                      </span>
                    )}

                    {hasCommunityScoreBadge && school.communityScore && (
                      <span className="inline-flex items-center gap-1.5 border border-border bg-background px-2.5 py-1 text-[11px] text-foreground whitespace-nowrap">
                        <Users
                          className="h-3 w-3 text-muted-foreground"
                          aria-hidden="true"
                        />
                        <span className="font-mono font-medium tabular-nums">
                          {school.communityScore.averageRating!.toFixed(2)}/5
                          (n={school.communityScore.reviewCount})
                        </span>
                        <span className="text-muted-foreground">
                          · Community
                        </span>
                      </span>
                    )}
                  </div>
                ) : (
                  <p className="mt-4 text-xs text-muted-foreground">
                    Parent experience — not yet available
                  </p>
                )}

                <div className="mt-auto pt-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                    <Link
                      href={`/schools/${school.slug}`}
                      className="inline-flex items-center gap-1 font-medium text-foreground underline-offset-4 transition-colors hover:underline"
                    >
                      View school profile
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Link>
                    <AddToCompareButton
                      schoolSlug={school.slug}
                      schoolName={school.name}
                      variant="card"
                    />
                  </div>
                  <div className="border-t border-border pt-2.5">
                    <NoPaidEditsLink />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
