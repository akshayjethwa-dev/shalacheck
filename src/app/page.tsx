// src/app/page.tsx
import { Suspense } from "react";
import type { Metadata } from "next";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { getPublishedSchoolsWithFeeSummary } from "@/lib/data/schools";
import { buildHomeMetadata } from "@/lib/seo";
import { SchoolDirectory } from "@/components/public/school-directory";
import { HowWeVerifySection } from "@/components/public/how-we-verify-section";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";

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
      <SiteHeader />

      <main className="flex-1">
        <section className="border-b border-border py-14 sm:py-20">
          <div className="mx-auto max-w-6xl px-6">
            <div className="max-w-3xl space-y-5">
              <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
                School decision platform · Anand &amp; Vallabh Vidyanagar
              </p>
              <h1 className="font-display text-4xl font-medium tracking-tight text-foreground sm:text-5xl text-balance leading-[1.12]">
                Schools in Anand and Vallabh Vidyanagar — real fees, verified
                data, parent experience.
              </h1>
              <p className="max-w-2xl text-base leading-relaxed text-muted-foreground sm:text-lg">
                Compare approved tuition structures, campus infrastructure,
                teacher counts, board disclosures, and verified parent
                experience side by side before you shortlist a school.
              </p>
              <div className="flex flex-wrap items-center gap-6 pt-2 text-sm">
                <Link
                  href="#directory"
                  className="inline-flex h-10 items-center justify-center border border-foreground bg-foreground px-5 font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap shrink-0"
                >
                  Browse schools
                </Link>
                <Link
                  href="/compare"
                  className="inline-flex h-10 items-center justify-center border border-border bg-background px-5 font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
                >
                  Compare schools
                </Link>
                <Link
                  href="/how-we-verify"
                  className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground whitespace-nowrap shrink-0"
                >
                  How we verify
                </Link>
              </div>
              <p className="flex items-center gap-2 pt-1 text-xs font-medium text-muted-foreground">
                <ShieldCheck
                  className="size-3.5 shrink-0 text-foreground"
                  aria-hidden="true"
                />
                <span>
                  No school can pay to edit or remove data.{" "}
                  <Link
                    href="/how-we-verify"
                    className="text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
                  >
                    Read how we verify
                  </Link>
                </span>
              </p>
            </div>
          </div>
        </section>

        <Suspense fallback={<DirectoryFallback />}>
          <SchoolDirectory schools={schools} />
        </Suspense>

        <HowWeVerifySection />
      </main>

      <SiteFooter />
    </div>
  );
}