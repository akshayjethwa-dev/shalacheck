// src/components/public/how-we-verify-section.tsx
import Link from "next/link";
import { FileCheck2, Building2, Users, ShieldCheck } from "lucide-react";

const DATA_LAYERS = [
  {
    index: "01",
    title: "Official FRC Orders",
    icon: FileCheck2,
    description:
      "Primary tuition figures transcribed directly from Fee Regulatory Committee orders and published academic-year schedules. Every order records the source type and retrieval date.",
    note: "Shown as the baseline approved fee range when published.",
  },
  {
    index: "02",
    title: "School Disclosures & Campus Facts",
    icon: Building2,
    description:
      "Mandatory public disclosures, campus area, teacher counts, facilities, and official school records filed under board affiliation norms such as CBSE and UDISE+.",
    note: "Presented alongside official orders so parents can evaluate the whole school.",
  },
  {
    index: "03",
    title: "Parent-Reported Data & Experience",
    icon: Users,
    description:
      "Actual fee receipts, charge breakdowns, and verified parent experience records where available. Submissions remain clearly labelled and never overwrite official records.",
    note: "Shown neutrally as not yet available when a school has zero reports.",
  },
] as const;

export function HowWeVerifySection() {
  return (
    <section
      id="how-we-verify"
      aria-labelledby="how-we-verify-heading"
      className="scroll-mt-20 border-t border-border py-16 sm:py-20"
    >
      <div className="mx-auto max-w-6xl px-6">
        <div className="max-w-2xl space-y-3">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Methodology
          </p>
          <h2
            id="how-we-verify-heading"
            className="font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl text-balance"
          >
            How we verify school data
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            ShalaCheck separates evidence into three distinct layers so families
            can tell official regulatory orders apart from campus disclosures,
            infrastructure facts, and parent-submitted records.
          </p>
        </div>

        <div className="mt-12 grid grid-cols-1 gap-8 md:grid-cols-3 md:gap-10">
          {DATA_LAYERS.map((layer) => {
            const Icon = layer.icon;
            return (
              <div
                key={layer.index}
                className="flex flex-col border-t border-border pt-6"
              >
                <div className="flex items-center justify-between text-muted-foreground">
                  <span className="font-mono text-xs tabular-nums">
                    Layer {layer.index}
                  </span>
                  <Icon className="h-4 w-4" aria-hidden="true" />
                </div>
                <h3 className="mt-4 font-display text-xl font-medium text-foreground">
                  {layer.title}
                </h3>
                <p className="mt-2.5 text-sm leading-relaxed text-muted-foreground">
                  {layer.description}
                </p>
                <p className="mt-auto pt-4 text-xs text-foreground/80">
                  {layer.note}
                </p>
              </div>
            );
          })}
        </div>

        <div className="mt-12 flex flex-col gap-4 border border-border bg-card p-6 sm:flex-row sm:items-start sm:gap-5 sm:p-7">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center border border-border text-foreground">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="space-y-2">
            <h3 className="font-display text-lg font-medium text-foreground">
              The no-pay-to-delete rule
            </h3>
            <p className="text-sm leading-relaxed text-muted-foreground">
              No school, trust, or sponsor can pay to remove, suppress, or alter
              a published FRC order, historical fee year, or verified parent
              report. Factual errors are corrected openly when supported by an
              official order or verifiable documentary proof — and every edit is
              logged for review.
            </p>
            <div className="flex flex-wrap items-center gap-5 pt-1 text-xs">
              <Link
                href="/how-we-verify"
                className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
              >
                Read full verification guide
              </Link>
              <Link
                href="/how-we-score"
                className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
              >
                How we score schools
              </Link>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
