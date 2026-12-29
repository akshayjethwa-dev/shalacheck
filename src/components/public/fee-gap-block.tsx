// src/components/public/fee-gap-block.tsx
import Link from "next/link";
import { Scale } from "lucide-react";
import { formatInrFee } from "@/lib/fees/grouping";
import {
  MIN_PARENT_REPORTS_FOR_GAP,
  type FeeGapResult,
} from "@/lib/fees/fee-gap";

interface FeeGapBlockProps {
  result: FeeGapResult;
  scheduleLabel?: string | null;
}

export function FeeGapBlock({ result, scheduleLabel }: FeeGapBlockProps) {
  return (
    <section
      id="fee-gap"
      aria-labelledby="fee-gap-heading"
      className="border border-border bg-card p-6 sm:p-7 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2 text-muted-foreground">
            <Scale className="h-4 w-4" aria-hidden="true" />
            <span className="font-mono text-[11px] uppercase tracking-wider">
              Actual vs. official ceiling
            </span>
          </div>
          <h2
            id="fee-gap-heading"
            className="font-display text-2xl font-medium tracking-tight text-foreground"
          >
            The Fee Gap
          </h2>
        </div>
        <p className="font-mono text-[11px] text-muted-foreground">
          Source: Receipt-verified parent reports
          {scheduleLabel ? ` · vs. ${scheduleLabel}` : ""}
        </p>
      </div>

      {result.status === "insufficient" ? (
        <div className="space-y-2 py-2">
          <p className="text-sm font-medium text-foreground">
            Insufficient parent data to compute the gap. We need at least{" "}
            {MIN_PARENT_REPORTS_FOR_GAP} receipt-verified reports.
          </p>
          <p className="text-xs text-muted-foreground">
            Currently verified reports: {result.sampleSize} of{" "}
            {MIN_PARENT_REPORTS_FOR_GAP} required. Ranges and medians stay
            hidden until the minimum sample size is met.
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          <p className="text-base leading-relaxed text-foreground sm:text-lg">
            Parents reported paying between{" "}
            <span className="font-mono font-medium tabular-nums">
              {formatInrFee(result.min)}
            </span>{" "}
            and{" "}
            <span className="font-mono font-medium tabular-nums">
              {formatInrFee(result.max)}
            </span>{" "}
            (median{" "}
            <span className="font-mono font-medium tabular-nums">
              {formatInrFee(result.median)}
            </span>
            ) — that&apos;s{" "}
            {result.gapAmount > 0 ? (
              <>
                <span className="font-mono font-medium tabular-nums">
                  {formatInrFee(result.gapAmount)}
                </span>
                {result.gapPercent !== null
                  ? ` (${result.gapPercent.toFixed(1)}%)`
                  : ""}{" "}
                above the FRC ceiling.
              </>
            ) : result.gapAmount < 0 ? (
              <>
                <span className="font-mono font-medium tabular-nums">
                  {formatInrFee(Math.abs(result.gapAmount))}
                </span>
                {result.gapPercent !== null
                  ? ` (${Math.abs(result.gapPercent).toFixed(1)}%)`
                  : ""}{" "}
                below the FRC ceiling.
              </>
            ) : (
              "matching the FRC ceiling."
            )}
          </p>

          <dl className="grid grid-cols-2 gap-4 border-t border-border pt-4 sm:grid-cols-4">
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                FRC ceiling ({result.frcYear})
              </dt>
              <dd className="mt-1 font-mono text-base font-medium tabular-nums text-foreground">
                {formatInrFee(result.frcAmount)}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Parent median
              </dt>
              <dd className="mt-1 font-mono text-base font-medium tabular-nums text-foreground">
                {formatInrFee(result.median)}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Computed gap
              </dt>
              <dd className="mt-1 font-mono text-base font-medium tabular-nums text-foreground">
                {result.gapAmount > 0 ? "+" : ""}
                {formatInrFee(result.gapAmount)}
              </dd>
            </div>
            <div>
              <dt className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
                Verified sample
              </dt>
              <dd className="mt-1 font-mono text-base font-medium tabular-nums text-foreground">
                {result.sampleSize} receipts
              </dd>
            </div>
          </dl>
        </div>
      )}

      <p className="border-t border-border pt-3 text-xs text-muted-foreground">
        Parent-submitted receipts never overwrite official FRC orders.{" "}
        <Link
          href="/#how-we-verify"
          className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
        >
          Learn how we verify data layers
        </Link>
        .
      </p>
    </section>
  );
}
