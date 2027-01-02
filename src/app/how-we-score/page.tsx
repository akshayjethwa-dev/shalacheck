import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { buildStaticPageMetadata } from "@/lib/seo";
import {
  METHODOLOGY_VERSION,
  OFFICIAL_SCORE_DISPLAY_LABEL,
  SCORE_METHODOLOGY_COMPONENTS,
} from "@/lib/schools/scores";
import {
  BAYESIAN_PRIOR_MEAN,
  BAYESIAN_PRIOR_WEIGHT_M,
  MIN_REVIEWS_FOR_BAYESIAN_SCORE,
  OLDER_REVIEW_YEARS,
  computeBayesianAverage,
} from "@/lib/reviews/bayesian-aggregate";

export const metadata: Metadata = buildStaticPageMetadata({
  path: "/how-we-score",
  title: `How We Score Schools (v${METHODOLOGY_VERSION}) | ShalaCheck`,
  description:
    "Published, versioned scoring methodology for the 0–100 official school score covering teachers & staffing, infrastructure & safety, learning resources, and accessibility.",
});

export default function HowWeScorePage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="flex-1">
        <section className="border-b border-border py-14 sm:py-18">
          <div className="mx-auto max-w-4xl px-6 space-y-5">
            <div className="flex flex-wrap items-center gap-3 font-mono text-xs uppercase tracking-widest text-muted-foreground">
              <span>Scoring methodology</span>
              <span aria-hidden="true">·</span>
              <span className="border border-border bg-muted/40 px-2 py-0.5 text-foreground">
                Version {METHODOLOGY_VERSION}
              </span>
            </div>
            <h1 className="font-display text-4xl font-medium tracking-tight text-foreground sm:text-5xl text-balance leading-[1.12]">
              Official school score methodology (0–100)
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
              Every official score is labelled{" "}
              <strong className="font-medium text-foreground">
                “{OFFICIAL_SCORE_DISPLAY_LABEL}”
              </strong>{" "}
              and is computed strictly from disclosed{" "}
              <strong className="font-medium text-foreground">UDISE+</strong>{" "}
              and{" "}
              <strong className="font-medium text-foreground">
                CBSE disclosure
              </strong>{" "}
              facts. Parent reviews and school-submitted claims are never mixed
              into this number.
            </p>
          </div>
        </section>

        {/* Weights summary bar */}
        <section className="border-b border-border bg-muted/20 py-10">
          <div className="mx-auto max-w-5xl px-6 space-y-4">
            <h2 className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              Fixed component weights (total = 100)
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {SCORE_METHODOLOGY_COMPONENTS.map((comp) => (
                <div
                  key={comp.id}
                  className="border border-border bg-card p-5 space-y-1.5"
                >
                  <p className="font-mono text-2xl font-medium text-foreground tabular-nums">
                    {comp.weight}
                    <span className="text-sm text-muted-foreground"> pts</span>
                  </p>
                  <p className="text-sm font-medium text-foreground">
                    {comp.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {comp.metrics.length} required metrics
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Detailed normalization tables per component */}
        <section className="mx-auto max-w-5xl px-6 py-14 space-y-10">
          <div className="space-y-2">
            <h2 className="font-display text-3xl font-medium tracking-tight text-foreground">
              Normalisation rules
            </h2>
            <p className="text-sm text-muted-foreground">
              Each present metric is normalised between 0% and 100%, averaged
              within its component, and scaled by the component weight. Missing
              metrics are never imputed as zero.
            </p>
          </div>

          <div className="space-y-8">
            {SCORE_METHODOLOGY_COMPONENTS.map((comp, idx) => (
              <article
                key={comp.id}
                className="border border-border bg-card overflow-hidden"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border bg-muted/20 px-6 py-4">
                  <div>
                    <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                      Component 0{idx + 1}
                    </p>
                    <h3 className="mt-0.5 font-display text-xl font-medium text-foreground">
                      {comp.title}
                    </h3>
                  </div>
                  <span className="font-mono text-sm font-medium text-foreground tabular-nums">
                    Weight: {comp.weight} / 100
                  </span>
                </div>

                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead className="border-b border-border bg-muted/10 text-xs text-muted-foreground">
                      <tr>
                        <th
                          scope="col"
                          className="px-6 py-3 font-medium whitespace-nowrap"
                        >
                          Metric
                        </th>
                        <th scope="col" className="px-6 py-3 font-medium">
                          Normalisation rule
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {comp.metrics.map((metric) => (
                        <tr key={metric.key}>
                          <th
                            scope="row"
                            className="px-6 py-3.5 font-medium text-foreground align-top whitespace-nowrap"
                          >
                            {metric.label}
                          </th>
                          <td className="px-6 py-3.5 text-muted-foreground leading-relaxed">
                            {metric.rule}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </article>
            ))}
          </div>

          {/* Missing data & edge-case guarantees */}
          <div className="border border-border bg-muted/15 p-6 sm:p-7 space-y-4">
            <div className="flex items-center gap-2 text-foreground">
              <ShieldCheck className="h-5 w-5 shrink-0" aria-hidden="true" />
              <h2 className="font-display text-xl font-medium">
                Missing data &amp; eligibility rules
              </h2>
            </div>
            <ul className="space-y-2.5 text-sm leading-relaxed text-muted-foreground list-disc pl-5">
              <li>
                <strong className="font-medium text-foreground">
                  More than 50% missing in any component:
                </strong>{" "}
                the entire official score is withheld and displayed as{" "}
                <strong className="font-medium text-foreground">
                  “Insufficient official data”
                </strong>{" "}
                instead of guessing or imputing values.
              </li>
              <li>
                <strong className="font-medium text-foreground">
                  No UDISE+ or CBSE disclosure facts:
                </strong>{" "}
                no score badge or number is displayed — never a zero.
              </li>
              <li>
                <strong className="font-medium text-foreground">
                  Strict separation from parent experience:
                </strong>{" "}
                parent ratings and school-submitted claims are displayed
                separately with clear labels and never alter the official score.
              </li>
              <li>
                <strong className="font-medium text-foreground">
                  Versioned transparency:
                </strong>{" "}
                every computed score stores methodology version{" "}
                <code className="font-mono text-xs text-foreground">
                  v{METHODOLOGY_VERSION}
                </code>
                . Any future change to weights or thresholds bumps this version
                number.
              </li>
            </ul>
          </div>

          {/* Parent & Community Score Bayesian methodology */}
          <section
            id="parent-score"
            aria-labelledby="parent-score-methodology-heading"
            className="border border-border bg-card overflow-hidden"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border bg-muted/20 px-6 py-4">
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                  Separate from Official Score
                </p>
                <h2
                  id="parent-score-methodology-heading"
                  className="mt-0.5 font-display text-2xl font-medium text-foreground"
                >
                  Parent Score &amp; Community Score (Bayesian average)
                </h2>
              </div>
              <span className="font-mono text-xs text-muted-foreground tabular-nums">
                m = {BAYESIAN_PRIOR_WEIGHT_M} · prior = {BAYESIAN_PRIOR_MEAN}
              </span>
            </div>

            <div className="p-6 space-y-5 text-sm leading-relaxed text-muted-foreground">
              <p>
                A raw average can swing sharply when a school only has two or
                three extreme reviews. To keep averages fair, every review
                dimension uses a{" "}
                <strong className="font-medium text-foreground">
                  Bayesian shrinkage formula
                </strong>{" "}
                that pulls small sample sizes toward a neutral-positive baseline
                until enough real ratings accumulate:
              </p>

              <div className="border border-border bg-muted/20 px-4 py-3 font-mono text-sm text-foreground tabular-nums">
                score = (sum of ratings + {BAYESIAN_PRIOR_WEIGHT_M} ×{" "}
                {BAYESIAN_PRIOR_MEAN}) ÷ (n + {BAYESIAN_PRIOR_WEIGHT_M})
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 text-xs">
                <div className="border border-border bg-background p-4 space-y-1">
                  <p className="font-mono text-muted-foreground">
                    2 five-star reviews (raw 5.00)
                  </p>
                  <p className="font-mono text-lg font-medium text-foreground tabular-nums">
                    {computeBayesianAverage(10, 2).toFixed(2)} / 5
                  </p>
                  <p className="text-muted-foreground">
                    (10 + 17.5) ÷ 7 — dampened until more parents weigh in.
                  </p>
                </div>
                <div className="border border-border bg-background p-4 space-y-1">
                  <p className="font-mono text-muted-foreground">
                    5 five-star reviews (raw 5.00)
                  </p>
                  <p className="font-mono text-lg font-medium text-foreground tabular-nums">
                    {computeBayesianAverage(25, 5).toFixed(2)} / 5
                  </p>
                  <p className="text-muted-foreground">
                    (25 + 17.5) ÷ 10 — eligible to display numerically.
                  </p>
                </div>
                <div className="border border-border bg-background p-4 space-y-1">
                  <p className="font-mono text-muted-foreground">
                    20 five-star reviews (raw 5.00)
                  </p>
                  <p className="font-mono text-lg font-medium text-foreground tabular-nums">
                    {computeBayesianAverage(100, 20).toFixed(2)} / 5
                  </p>
                  <p className="text-muted-foreground">
                    (100 + 17.5) ÷ 25 — approaches raw mean as n grows.
                  </p>
                </div>
              </div>

              <ul className="space-y-2.5 list-disc pl-5">
                <li>
                  <strong className="font-medium text-foreground">
                    Minimum sample gate (n &lt; {MIN_REVIEWS_FOR_BAYESIAN_SCORE}):
                  </strong>{" "}
                  if a school has fewer than {MIN_REVIEWS_FOR_BAYESIAN_SCORE}{" "}
                  verified reviews in a group, no numeric score or dimension
                  average is shown. Parents see{" "}
                  <strong className="font-medium text-foreground">
                    “Not enough reviews yet (n of {MIN_REVIEWS_FOR_BAYESIAN_SCORE})”
                  </strong>{" "}
                  instead.
                </li>
                <li>
                  <strong className="font-medium text-foreground">
                    Full transparency per dimension:
                  </strong>{" "}
                  every published dimension stores its Bayesian average, raw
                  average, sample size (<code className="font-mono text-xs text-foreground">n</code>),
                  and exact 1–5 star count distribution.{" "}
                  <code className="font-mono text-xs text-foreground">n</code> is
                  always displayed next to every average.
                </li>
                <li>
                  <strong className="font-medium text-foreground">
                    Parent Score vs Community Score:
                  </strong>{" "}
                  only verified reviews submitted by{" "}
                  <strong className="font-medium text-foreground">parents</strong>{" "}
                  count toward the Parent Score. Reviews from{" "}
                  <strong className="font-medium text-foreground">
                    students, alumni, and teachers
                  </strong>{" "}
                  appear in the list and feed a separate{" "}
                  <strong className="font-medium text-foreground">
                    Community Score
                  </strong>{" "}
                  with its own label and sample size.
                </li>
                <li>
                  <strong className="font-medium text-foreground">
                    Older reviews (&gt; {OLDER_REVIEW_YEARS} years):
                  </strong>{" "}
                  ShalaCheck chooses to{" "}
                  <strong className="font-medium text-foreground">
                    mark reviews older than {OLDER_REVIEW_YEARS} years as “Older
                    review”
                  </strong>{" "}
                  rather than down-weighting them. Every review retains weight 1
                  so integer 1–5 counts, <code className="font-mono text-xs text-foreground">n</code>,
                  and the Bayesian calculation stay exact and auditable by
                  parents.
                </li>
                <li>
                  <strong className="font-medium text-foreground">
                    Automatic recomputation on edits and deletes:
                  </strong>{" "}
                  publishing, editing, rejecting, or soft-deleting a review
                  immediately recomputes both the Parent Score and Community
                  Score aggregates.
                </li>
                <li>
                  <strong className="font-medium text-foreground">
                    Academic pressure excluded:
                  </strong>{" "}
                  collected strictly as a family preference and never included
                  in any score.
                </li>
              </ul>
            </div>
          </section>

          {/* Version log & CTAs */}
          <div className="flex flex-col gap-5 border-t border-border pt-8 sm:flex-row sm:items-end sm:justify-between">
            <div className="space-y-1.5 text-xs text-muted-foreground">
              <p className="font-mono uppercase tracking-wider text-foreground">
                Version history
              </p>
              <p className="font-mono">
                v{METHODOLOGY_VERSION} — Initial published 4-component weighted
                official score (30 / 30 / 25 / 15) with strict &gt;50%
                missing-data gate.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-4 shrink-0">
              <Link
                href="/how-we-verify"
                className="text-sm font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground whitespace-nowrap"
              >
                How we verify
              </Link>
              <Link
                href="/compare"
                className="inline-flex h-10 items-center justify-center border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap"
              >
                Compare schools
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
