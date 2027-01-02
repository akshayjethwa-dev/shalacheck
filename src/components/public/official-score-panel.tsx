import Link from "next/link";
import { AlertTriangle, ChevronDown, Info, ShieldCheck } from "lucide-react";
import {
  SCORE_METHODOLOGY_COMPONENTS,
  type OfficialScoreResult,
} from "@/lib/schools/scores";
import { FactFreshnessMeta } from "@/components/public/fact-freshness-meta";

interface OfficialScorePanelProps {
  score: OfficialScoreResult;
  retrievedAt?: string;
  lastVerifiedAt?: string;
  sourceUrl?: string;
  nowIso?: string;
}

const COMPONENT_DESCRIPTION_MAP: Record<string, string> = Object.fromEntries(
  SCORE_METHODOLOGY_COMPONENTS.map((comp) => [
    comp.id,
    comp.metrics.map((m) => m.label).join(", "),
  ])
);

export function OfficialScorePanel({
  score,
  retrievedAt,
  lastVerifiedAt,
  sourceUrl,
  nowIso,
}: OfficialScorePanelProps) {
  // Never render a score panel when a school has zero official UDISE+/CBSE facts.
  if (score.status === "no_official_facts") {
    return null;
  }

  return (
    <section
      aria-label="Official school score breakdown"
      className="border border-border bg-card p-6 space-y-5"
    >
      {/* Header: score + Official label + version */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{score.displayLabel}</span>
          </div>

          {score.status === "scored" && score.score !== null ? (
            <div className="flex flex-wrap items-baseline gap-2.5">
              <p className="font-mono text-3xl font-medium tracking-tight text-foreground tabular-nums">
                {score.score}
                <span className="text-base text-muted-foreground">/100</span>
              </p>
              <span className="font-mono text-[11px] text-muted-foreground">
                Methodology v{score.methodologyVersion}
              </span>
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <AlertTriangle
                className="h-4 w-4 shrink-0 text-amber-700"
                aria-hidden="true"
              />
              <p className="font-display text-xl font-medium text-foreground">
                Insufficient official data
              </p>
              <span className="font-mono text-[11px] text-muted-foreground">
                (v{score.methodologyVersion})
              </span>
            </div>
          )}
        </div>

        <Link
          href="/how-we-score"
          className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground whitespace-nowrap shrink-0"
        >
          How we score
        </Link>
      </div>

      {/* Source & freshness line */}
      {score.source && retrievedAt && (
        <FactFreshnessMeta
          source={score.source}
          academicYear={score.academicYear}
          retrievedAt={retrievedAt}
          lastVerifiedAt={lastVerifiedAt}
          sourceUrl={sourceUrl}
          nowIso={nowIso}
        />
      )}

      {/* Four component bars */}
      {score.components.length > 0 && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          {score.components.map((comp) => {
            const pct = comp.insufficient ? 0 : (comp.normalizedPct ?? 0);
            const missingCount = comp.missingFields.length;

            return (
              <div
                key={comp.id}
                className={`border p-4 space-y-2 ${
                  comp.insufficient
                    ? "border-amber-300/80 bg-amber-50/40"
                    : "border-border bg-muted/15"
                }`}
              >
                <div className="flex items-baseline justify-between gap-2 text-xs">
                  <span className="font-medium text-foreground">
                    {comp.title}
                  </span>
                  <span className="font-mono font-medium text-foreground tabular-nums whitespace-nowrap">
                    {comp.insufficient || comp.points === null
                      ? `— / ${comp.weight}`
                      : `${comp.points.toFixed(1)} / ${comp.weight}`}
                  </span>
                </div>

                <div
                  className="h-2 w-full overflow-hidden bg-muted"
                  role="progressbar"
                  aria-valuenow={comp.insufficient ? undefined : pct}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${comp.title} score`}
                >
                  {!comp.insufficient && (
                    <div
                      className="h-full bg-foreground transition-all"
                      style={{ width: `${pct}%` }}
                    />
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
                  <span>
                    {comp.presentCount}/{comp.requiredCount} metrics reported
                  </span>
                  {comp.insufficient ? (
                    <span className="font-medium text-amber-900">
                      &gt;50% missing
                    </span>
                  ) : missingCount > 0 ? (
                    <span>{missingCount} missing</span>
                  ) : (
                    <span>Complete</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Expandable explanation of components & missing fields */}
      <details className="group border border-border bg-muted/10">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-xs font-medium text-foreground">
          <span className="inline-flex items-center gap-2">
            <Info
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span>What each component means &amp; missing fields</span>
          </span>
          <ChevronDown
            className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180"
            aria-hidden="true"
          />
        </summary>
        <div className="divide-y divide-border border-t border-border bg-background px-4 text-xs">
          {score.components.map((comp) => (
            <div key={comp.id} className="py-3 space-y-1">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="font-medium text-foreground">
                  {comp.title} (weight {comp.weight})
                </p>
                {comp.insufficient && (
                  <span className="font-mono text-[10px] font-medium text-amber-800">
                    Insufficient data
                  </span>
                )}
              </div>
              <p className="text-muted-foreground leading-relaxed">
                Measures: {COMPONENT_DESCRIPTION_MAP[comp.id] ?? "Official disclosed metrics"}.
              </p>
              <p className="leading-relaxed">
                {comp.missingFields.length > 0 ? (
                  <>
                    <span className="font-medium text-foreground">
                      Missing fields:
                    </span>{" "}
                    <span className="text-muted-foreground">
                      {comp.missingFields.join(", ")}
                    </span>
                  </>
                ) : (
                  <span className="text-emerald-700">
                    All required fields reported.
                  </span>
                )}
              </p>
            </div>
          ))}
        </div>
      </details>
    </section>
  );
}
