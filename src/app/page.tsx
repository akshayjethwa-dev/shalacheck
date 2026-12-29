// src/app/page.tsx
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { getPublishedSchoolsWithFeeSummary } from "@/lib/data/schools";
import { buildHomeMetadata } from "@/lib/seo";
import { SchoolDirectory } from "@/components/public/school-directory";
import { HowWeVerifySection } from "@/components/public/how-we-verify-section";

export async function generateMetadata(): Promise<Metadata> {
  return buildHomeMetadata();
}

function DirectoryFallback() {
  return (
    <section className="mx-auto max-w-6xl px-6 py-12 sm:py-16">
      <div className="border-b border-border pb-6">
        <div className="h-8 w-64 bg-muted/60" />
        <div className="mt-2 h-4 w-48 bg-muted/40" />
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="h-10 bg-muted/40" />
          <div className="h-10 bg-muted/40" />
          <div className="h-10 bg-muted/40" />
          <div className="h-10 bg-muted/40" />
        </div>
      </div>
    </section>
  );
}

export default async function HomePage() {
  const schools = await getPublishedSchoolsWithFeeSummary();

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <header className="sticky top-0 z-20 border-b border-border bg-background/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-6">
          <Link
            href="/"
            className="font-display text-lg font-semibold tracking-tight text-foreground whitespace-nowrap shrink-0"
          >
            ShalaCheck
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-7 text-sm text-muted-foreground sm:flex"
          >
            <Link
              href="#directory"
              className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              Directory
            </Link>
            <Link
              href="#how-we-verify"
              className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              How we verify
            </Link>
          </nav>

          <Link
            href="/admin"
            className="text-sm font-medium text-foreground underline-offset-4 transition-colors hover:underline whitespace-nowrap shrink-0"
          >
            Admin Console
          </Link>
        </div>
      </header>

      <main className="flex-1">
        <section className="border-b border-border py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-3xl space-y-5">
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                Public fee ledger · Gujarat schools
              </p>
              <h1 className="font-display text-4xl font-medium tracking-tight text-foreground sm:text-5xl text-balance leading-[1.12]">
                Verify official school fees before you enrol.
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Browse Fee Regulatory Committee (FRC) approved tuition ranges,
                multi-year histories, and parent-reported fee records side by
                side.
              </p>
              <div className="flex flex-wrap items-center gap-6 pt-2 text-sm">
                <Link
                  href="#directory"
                  className="inline-flex h-10 items-center justify-center border border-foreground bg-foreground px-5 font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap shrink-0"
                >
                  Browse schools
                </Link>
                <Link
                  href="#how-we-verify"
                  className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground whitespace-nowrap shrink-0"
                >
                  How we verify
                </Link>
              </div>
            </div>
          </div>
        </section>

        <Suspense fallback={<DirectoryFallback />}>
          <SchoolDirectory schools={schools} />
        </Suspense>

        <HowWeVerifySection />
      </main>

      <footer className="border-t border-border py-8">
        <div className="mx-auto flex max-w-6xl flex-col items-start justify-between gap-4 px-6 text-xs text-muted-foreground sm:flex-row sm:items-center">
          <p className="font-medium text-foreground">
            ShalaCheck — School Fee Transparency
          </p>
          <div className="flex items-center gap-6">
            <Link
              href="#directory"
              className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              Directory
            </Link>
            <Link
              href="#how-we-verify"
              className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              How we verify
            </Link>
            <Link
              href="/admin"
              className="transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              Admin Console
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}