import Link from "next/link";
import { formatInrFee } from "@/lib/fees/grouping";
import {
  MIN_PARENT_REPORTS_FOR_ANCILLARY,
  type AncillaryCostsSummary,
} from "@/lib/fees/ancillary-costs";

interface BeyondTuitionBlockProps {
  summary: AncillaryCostsSummary;
}

export function BeyondTuitionBlock({ summary }: BeyondTuitionBlockProps) {
  return (
    <section
      id="beyond-tuition"
      aria-labelledby="beyond-tuition-heading"
      className="border border-border bg-card p-6 sm:p-7 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            More than the fee
          </p>
          <h2
            id="beyond-tuition-heading"
            className="font-display text-2xl font-medium tracking-tight text-foreground"
          >
            What parents pay beyond tuition
          </h2>
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          Parent-reported · Separate from FRC tuition ceiling
        </p>
      </div>

      {summary.anySufficient && summary.headlineSentence ? (
        <p className="text-base leading-relaxed text-foreground sm:text-lg">
          {summary.headlineSentence}
        </p>
      ) : (
        <div className="space-y-1 py-1">
          <p className="text-base font-medium text-foreground">
            Not enough data yet
          </p>
          <p className="text-xs text-muted-foreground">
            At least {MIN_PARENT_REPORTS_FOR_ANCILLARY} verified parent reports
            with itemized costs are required before typical amounts or ranges
            are shown.
          </p>
        </div>
      )}

      <div className="overflow-x-auto border-t border-border pt-2">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-border text-xs font-medium text-muted-foreground">
              <th scope="col" className="py-2.5 pr-4 font-medium">
                Cost item
              </th>
              <th scope="col" className="py-2.5 pr-4 font-medium">
                Source
              </th>
              <th scope="col" className="py-2.5 pr-4 text-right font-medium">
                Typical / year
              </th>
              <th scope="col" className="py-2.5 text-right font-medium">
                Range
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {summary.lines.map((line) => (
              <tr key={line.key}>
                <td className="py-3 pr-4 font-medium text-foreground whitespace-nowrap">
                  {line.label}
                </td>
                <td className="py-3 pr-4 text-xs text-muted-foreground whitespace-nowrap">
                  {line.sourceLabel}
                </td>
                {line.status === "sufficient" &&
                line.median !== null &&
                line.min !== null &&
                line.max !== null ? (
                  <>
                    <td className="py-3 pr-4 text-right font-mono font-medium text-foreground tabular-nums whitespace-nowrap">
                      {formatInrFee(line.median)}{" "}
                      <span className="text-xs font-normal text-muted-foreground">
                        (n = {line.sampleSize})
                      </span>
                    </td>
                    <td className="py-3 text-right font-mono text-xs text-muted-foreground tabular-nums whitespace-nowrap">
                      {line.min === line.max
                        ? formatInrFee(line.min)
                        : `${formatInrFee(line.min)}–${formatInrFee(line.max)}`}
                    </td>
                  </>
                ) : (
                  <td
                    colSpan={2}
                    className="py-3 text-right text-xs text-muted-foreground tabular-nums whitespace-nowrap"
                  >
                    Not enough data yet ({line.sampleSize} of{" "}
                    {MIN_PARENT_REPORTS_FOR_ANCILLARY})
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <p className="border-t border-border pt-3 text-xs text-muted-foreground">
        Every line is parent-reported from verified receipts and never modifies
        official FRC fee orders.{" "}
        <Link
          href="/#how-we-verify"
          className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
        >
          How we verify reports
        </Link>
        .
      </p>
    </section>
  );
}
