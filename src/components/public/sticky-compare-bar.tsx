"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AlertCircle, ArrowRight, Scale, X } from "lucide-react";
import {
  COMPARE_LIMIT_EVENT,
  MAX_COMPARE_SCHOOLS,
  buildCompareUrl,
} from "@/lib/compare/compare-selection";
import { useCompareSelection } from "@/hooks/use-compare-selection";

function formatSlugLabel(slug: string): string {
  return slug
    .replace(/-/g, " ")
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

export function StickyCompareBar() {
  const pathname = usePathname();
  const { slugs, count, removeSchool, clearAll } = useCompareSelection();
  const [limitNotice, setLimitNotice] = useState(false);

  useEffect(() => {
    const onLimit = () => {
      setLimitNotice(true);
      window.setTimeout(() => setLimitNotice(false), 5000);
    };
    window.addEventListener(COMPARE_LIMIT_EVENT, onLimit);
    return () => window.removeEventListener(COMPARE_LIMIT_EVENT, onLimit);
  }, []);

  // Hide on /compare itself so it never overlaps the comparison table.
  if (count === 0 || pathname === "/compare") return null;

  const compareHref = buildCompareUrl(slugs);

  return (
    <div
      role="region"
      aria-label="Selected schools for comparison"
      className="fixed inset-x-0 bottom-0 z-40 border-t-2 border-foreground bg-card/98 backdrop-blur-sm shadow-lg"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-2 text-xs font-medium text-foreground whitespace-nowrap">
            <Scale className="size-4 shrink-0" aria-hidden="true" />
            <span className="font-mono tabular-nums">
              {count}/{MAX_COMPARE_SCHOOLS} selected
            </span>
          </div>

          <div className="hidden sm:flex flex-wrap items-center gap-1.5">
            {slugs.map((slug) => (
              <span
                key={slug}
                className="inline-flex items-center gap-1 border border-border bg-muted/40 px-2 py-0.5 text-[11px] text-foreground"
              >
                <span className="max-w-[140px] truncate">
                  {formatSlugLabel(slug)}
                </span>
                <button
                  type="button"
                  onClick={() => removeSchool(slug)}
                  aria-label={`Remove ${formatSlugLabel(slug)} from compare`}
                  className="text-muted-foreground hover:text-foreground"
                >
                  <X className="size-3" aria-hidden="true" />
                </button>
              </span>
            ))}
          </div>

          {limitNotice && (
            <span
              role="alert"
              className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 dark:text-amber-300"
            >
              <AlertCircle className="size-3.5 shrink-0" aria-hidden="true" />
              Maximum {MAX_COMPARE_SCHOOLS} schools — remove one to add another.
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={clearAll}
            className="h-9 border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:text-foreground hover:bg-muted"
          >
            Clear
          </button>
          <Link
            href={compareHref}
            className="inline-flex h-9 items-center gap-1.5 border border-foreground bg-foreground px-4 text-xs font-medium text-background hover:bg-foreground/90 whitespace-nowrap"
          >
            <span>Compare</span>
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </Link>
        </div>
      </div>
    </div>
  );
}
