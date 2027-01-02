import Link from "next/link";
import { SITE_TAGLINE } from "./site-header";
import { StickyCompareBar } from "./sticky-compare-bar";

export function SiteFooter() {
  return (
    <>
    <footer className="border-t border-border bg-background py-10">
      <div className="mx-auto flex max-w-6xl flex-col justify-between gap-8 px-6 md:flex-row md:items-end">
        <div className="max-w-md space-y-2">
          <Link
            href="/"
            className="font-display text-lg font-semibold tracking-tight text-foreground"
          >
            ShalaCheck
          </Link>
          <p className="text-xs leading-relaxed text-foreground/85">
            {SITE_TAGLINE}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            An independent school decision platform bringing together approved
            fees, campus infrastructure, teacher-student ratio, and verified
            parent experience records.
          </p>
        </div>

        <nav
          aria-label="Footer"
          className="flex flex-wrap items-center gap-x-6 gap-y-2.5 text-xs text-muted-foreground"
        >
          <Link
            href="/#directory"
            className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            Schools
          </Link>
          <Link
            href="/compare"
            className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            Compare
          </Link>
          <Link
            href="/fit"
            className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            Fit Finder
          </Link>
          <Link
            href="/how-we-verify"
            className="font-medium text-foreground underline-offset-4 transition-colors hover:underline whitespace-nowrap shrink-0"
          >
            How we verify
          </Link>
          <Link
            href="/how-we-score"
            className="font-medium text-foreground underline-offset-4 transition-colors hover:underline whitespace-nowrap shrink-0"
          >
            How we score
          </Link>
          <Link
            href="/write-review"
            className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            Write a review
          </Link>
          <Link
            href="/claim"
            className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            Claim your school
          </Link>
          <Link
            href="/admin"
            className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            Admin Console
          </Link>
        </nav>
      </div>

      <div className="mx-auto mt-8 flex max-w-6xl flex-wrap items-center gap-x-5 gap-y-2 border-t border-border px-6 pt-5 text-xs text-muted-foreground">
        <span className="font-mono text-[10px] uppercase tracking-wider text-muted-foreground/80">
          Browse
        </span>
        <Link
          href="/schools/anand"
          className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          Schools in Anand
        </Link>
        <Link
          href="/schools/cbse/anand"
          className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          CBSE Anand
        </Link>
        <Link
          href="/schools/gseb/anand"
          className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          GSEB Anand
        </Link>
        <Link
          href="/schools/vallabh-vidyanagar"
          className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          Vallabh Vidyanagar
        </Link>
        <Link
          href="/compare/cbse-schools-in-anand"
          className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
        >
          Compare CBSE Anand
        </Link>
      </div>
    </footer>
    <StickyCompareBar />
    </>
  );
}
