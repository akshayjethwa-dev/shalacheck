// src/app/schools/[slug]/not-found.tsx
import Link from "next/link";
import { ArrowLeft, ArrowUpRight, SearchX } from "lucide-react";
import { getPublishedSchools } from "@/lib/data/schools";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";

export default async function SchoolNotFound() {
  const publishedSchools = await getPublishedSchools();
  const suggestions = publishedSchools.slice(0, 6);

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-16 space-y-10">
        <div className="space-y-4 border-b border-border pb-8">
          <div className="inline-flex h-10 w-10 items-center justify-center border border-border text-muted-foreground">
            <SearchX className="h-5 w-5" aria-hidden="true" />
          </div>
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            404 · School unavailable
          </p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl">
            This school page is not published
          </h1>
          <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            The school you requested may be a draft, archived, or listed under a
            different address. Browse published schools, verified facts, and
            available fee records below.
          </p>
          <div className="flex flex-wrap items-center gap-6 pt-2 text-sm">
            <Link
              href="/#directory"
              className="inline-flex h-10 items-center justify-center gap-1.5 border border-foreground bg-foreground px-5 font-medium text-background transition-colors hover:bg-foreground/90"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Browse all schools
            </Link>
            <Link
              href="/how-we-verify"
              className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground"
            >
              How we verify
            </Link>
          </div>
        </div>

        {suggestions.length > 0 && (
          <section aria-labelledby="similar-schools-heading" className="space-y-4">
            <h2
              id="similar-schools-heading"
              className="font-display text-xl font-medium text-foreground"
            >
              Published schools you can explore
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {suggestions.map((school) => (
                <Link
                  key={school.id}
                  href={`/schools/${school.slug}`}
                  className="group flex items-start justify-between gap-3 border border-border bg-card p-4 transition-colors hover:border-foreground/40"
                >
                  <div className="min-w-0 space-y-1">
                    <p className="truncate font-display text-base font-medium text-foreground group-hover:underline underline-offset-4">
                      {school.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {school.board} · {school.medium}
                      {school.location.city ? ` · ${school.location.city}` : ""}
                    </p>
                  </div>
                  <ArrowUpRight
                    className="mt-1 h-4 w-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                </Link>
              ))}
            </div>
          </section>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
