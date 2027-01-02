import { AlertTriangle, ArrowUpRight, Clock } from "lucide-react";
import {
  evaluateFactFreshness,
  formatFactSourceAttribution,
} from "@/lib/schools/freshness";
import type { FactSource } from "@/types";

interface FactFreshnessMetaProps {
  source: FactSource;
  academicYear?: string;
  retrievedAt: string;
  lastVerifiedAt?: string;
  sourceUrl?: string;
  nowIso?: string;
  compact?: boolean;
}

export function FactFreshnessMeta({
  source,
  academicYear,
  retrievedAt,
  lastVerifiedAt,
  sourceUrl,
  nowIso,
  compact = false,
}: FactFreshnessMetaProps) {
  const attribution = formatFactSourceAttribution({
    source,
    academicYear,
    retrievedAt,
    lastVerifiedAt,
  });
  const freshness = evaluateFactFreshness({
    retrievedAt,
    lastVerifiedAt,
    now: nowIso,
  });

  if (compact) {
    return (
      <div className="space-y-1.5 text-xs">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground">
          {sourceUrl ? (
            <a
              href={sourceUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 underline underline-offset-2 hover:text-foreground"
            >
              <span>{attribution}</span>
              <ArrowUpRight className="h-3 w-3 shrink-0" aria-hidden="true" />
            </a>
          ) : (
            <span>{attribution}</span>
          )}
          {freshness.status === "stale" && (
            <span className="inline-flex items-center gap-1 border border-amber-300 bg-amber-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-amber-900">
              <Clock className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              Stale
            </span>
          )}
          {freshness.status === "outdated" && (
            <span className="inline-flex items-center gap-1 border border-red-300 bg-red-50 px-1.5 py-0.5 font-mono text-[10px] font-medium text-red-900">
              <AlertTriangle className="h-2.5 w-2.5 shrink-0" aria-hidden="true" />
              May be outdated
            </span>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 font-mono text-xs text-muted-foreground">
        {sourceUrl ? (
          <a
            href={sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 text-foreground underline underline-offset-4 hover:text-muted-foreground"
          >
            <span>{attribution}</span>
            <ArrowUpRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </a>
        ) : (
          <span>{attribution}</span>
        )}

        {freshness.status === "stale" && (
          <span
            role="status"
            className="inline-flex items-center gap-1 border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900"
          >
            <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
            Stale · retrieved {freshness.retrievedLabel}
          </span>
        )}

        {freshness.status === "outdated" && (
          <span
            role="alert"
            className="inline-flex items-center gap-1 border border-red-300 bg-red-50 px-2 py-0.5 text-[11px] font-medium text-red-900"
          >
            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
            May be outdated
          </span>
        )}
      </div>

      {freshness.status === "outdated" && (
        <div
          role="alert"
          className="flex items-start gap-2.5 border border-red-200 bg-red-50/70 px-3.5 py-2.5 text-xs text-red-950"
        >
          <AlertTriangle
            className="mt-0.5 h-3.5 w-3.5 shrink-0 text-red-700"
            aria-hidden="true"
          />
          <p className="leading-relaxed">
            <span className="font-semibold">May be outdated:</span> this record
            was retrieved {freshness.retrievedLabel} (over 18 months ago). Check
            the official source link or flag incorrect data if newer figures are
            available.
          </p>
        </div>
      )}
    </div>
  );
}
