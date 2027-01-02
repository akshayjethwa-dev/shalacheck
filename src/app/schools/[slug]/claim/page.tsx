// src/app/schools/[slug]/claim/page.tsx
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ShieldCheck, FileText, ArrowLeft } from "lucide-react";
import { getPublishedSchools, getSchoolBySlug } from "@/lib/data/schools";
import { extractSchoolKnownDomain } from "@/lib/schemas/claim";
import { ClaimSchoolForm } from "@/components/public/claim-school-form";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const school = await getSchoolBySlug(slug);
  if (!school) {
    return {
      title: "Claim School Profile | ShalaCheck",
      robots: { index: false, follow: false },
    };
  }
  return {
    title: `Claim ${school.name} | ShalaCheck`,
    description: `Claim ${school.name} on ShalaCheck to share official fees, infrastructure, teacher-student ratio, and disclosures alongside public records.`,
    alternates: { canonical: `/schools/${school.slug}/claim` },
    robots: { index: false, follow: true },
  };
}

export async function generateStaticParams() {
  const schools = await getPublishedSchools();
  if (schools.length === 0) {
    return [{ slug: "placeholder" }];
  }
  return schools.map((s) => ({ slug: s.slug }));
}

export default async function ClaimSchoolPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const school = await getSchoolBySlug(slug);
  if (!school) notFound();

  const heading = school.location.city
    ? `${school.name}, ${school.location.city}`
    : school.name;

  const schoolKnownDomain = extractSchoolKnownDomain(school);
  const recaptchaSiteKey =
    process.env.NEXT_PUBLIC_RECAPTCHA_SITE_KEY?.trim() ?? "";

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-12 space-y-8">
        <Link
          href={`/schools/${school.slug}`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to {school.name}
        </Link>

        <header className="space-y-2 border-b border-border pb-6">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            School right-of-reply
          </p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground">
            Claim profile: {heading}
          </h1>
          <p className="text-sm text-muted-foreground">
            {school.board} · {school.medium}
          </p>
        </header>

        {school.claimStatus !== "unclaimed" ? (
          <section className="border border-border bg-card p-6 space-y-2">
            <div className="flex items-center gap-2 text-foreground">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <h2 className="font-display text-lg font-medium">
                {school.claimStatus === "claimed"
                  ? "Claimed — school can reply with documentation"
                  : "This school profile is already verified"}
              </h2>
            </div>
            <p className="text-sm text-muted-foreground">
              An authorized representative has already claimed this listing.
              Published records remain visible under the no-pay-to-delete rule.
            </p>
          </section>
        ) : (
          <div className="space-y-8">
            <ClaimSchoolForm
              schoolSlug={school.slug}
              schoolName={school.name}
              schoolKnownDomain={schoolKnownDomain}
              recaptchaSiteKey={recaptchaSiteKey}
            />

            <section className="border border-border bg-muted/15 p-6 space-y-3">
              <div className="flex items-center gap-2 text-foreground">
                <FileText className="h-4 w-4" aria-hidden="true" />
                <h2 className="font-display text-lg font-medium">
                  What claimed profiles allow
                </h2>
              </div>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Once verified and approved, your school can submit official
                disclosures, infrastructure updates, and fee circulars to appear
                as a separate{" "}
                <span className="font-medium text-foreground">
                  School Submitted
                </span>{" "}
                layer alongside public orders. Under our{" "}
                <Link
                  href="/how-we-verify"
                  className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                >
                  no-pay-to-delete rule
                </Link>
                , historical FRC orders and verified parent records are never
                removed or overwritten.
              </p>
            </section>
          </div>
        )}
      </main>

      <SiteFooter />
    </div>
  );
}
