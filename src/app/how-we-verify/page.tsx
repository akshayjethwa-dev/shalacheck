import type { Metadata } from "next";
import Link from "next/link";
import { ArrowRight, CheckCircle2, FileText } from "lucide-react";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { HowWeVerifySection } from "@/components/public/how-we-verify-section";
import { buildStaticPageMetadata } from "@/lib/seo";

export const metadata: Metadata = buildStaticPageMetadata({
  path: "/how-we-verify",
  title: "How We Verify School Data | ShalaCheck",
  description:
    "Learn how ShalaCheck verifies fees, infrastructure disclosures, teacher-student ratio, and parent experience records across Anand and Vallabh Vidyanagar.",
});

const VERIFICATION_CHECKS = [
  {
    title: "Source attribution on every figure",
    detail:
      "Every fee range, campus metric, and parent record is tagged with its originating layer and retrieval date so families can see whether data came from a regulator, a school disclosure, or a parent submission.",
  },
  {
    title: "Infrastructure and staffing facts",
    detail:
      "Campus area, total teacher count, toilet counts, facilities, and affiliation IDs are sourced from UDISE+ and mandatory public disclosures wherever published.",
  },
  {
    title: "Neutral handling of missing data",
    detail:
      "Missing fee schedules or zero parent reports never hide a school profile and never imply a poor rating. Unreported sections are labelled neutrally until verified records are available.",
  },
  {
    title: "Open correction history",
    detail:
      "When a school submits an official circular or updated regulatory order, corrections are added as a distinct attributed layer while preserving prior records under the no-pay-to-delete rule.",
  },
] as const;

export default function HowWeVerifyPage() {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="flex-1">
        <section className="border-b border-border py-14 sm:py-18">
          <div className="mx-auto max-w-4xl px-6 space-y-5">
            <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
              Data standards · ShalaCheck
            </p>
            <h1 className="font-display text-4xl font-medium tracking-tight text-foreground sm:text-5xl text-balance leading-[1.12]">
              How we verify school data in Anand and Vallabh Vidyanagar.
            </h1>
            <p className="max-w-2xl text-base leading-relaxed text-muted-foreground">
              Making a school decision requires more than a single number. We
              collect official fees, infrastructure facts, teacher-student ratio
              inputs, and verified parent experience records — and keep each
              source separated clearly.
            </p>
            <div className="flex flex-wrap items-center gap-5 pt-1 text-sm">
              <Link
                href="/how-we-score"
                className="inline-flex h-10 items-center justify-center gap-1.5 border border-foreground bg-foreground px-5 font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap shrink-0"
              >
                How we score
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
              <Link
                href="/#directory"
                className="font-medium text-foreground underline underline-offset-4 transition-colors hover:text-muted-foreground whitespace-nowrap shrink-0"
              >
                Browse schools
              </Link>
            </div>
          </div>
        </section>

        <HowWeVerifySection />

        <section
          aria-labelledby="standards-checklist"
          className="border-t border-border py-14 sm:py-18"
        >
          <div className="mx-auto max-w-6xl px-6 space-y-8">
            <div className="max-w-2xl space-y-2">
              <h2
                id="standards-checklist"
                className="font-display text-2xl font-medium tracking-tight text-foreground sm:text-3xl"
              >
                Editorial checks before publishing
              </h2>
              <p className="text-sm text-muted-foreground">
                Every school profile follows the same verification rules before
                going live.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
              {VERIFICATION_CHECKS.map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-3 border border-border bg-card p-6"
                >
                  <CheckCircle2
                    className="mt-0.5 h-4 w-4 shrink-0 text-foreground"
                    aria-hidden="true"
                  />
                  <div className="space-y-1.5">
                    <h3 className="text-sm font-semibold text-foreground">
                      {item.title}
                    </h3>
                    <p className="text-sm leading-relaxed text-muted-foreground">
                      {item.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>

            <section
              id="no-pay-to-delete"
              aria-labelledby="no-pay-to-delete-heading"
              className="border border-foreground/30 bg-card p-6 sm:p-8 space-y-4"
            >
              <p className="font-mono text-[11px] uppercase tracking-widest text-muted-foreground">
                Editorial independence
              </p>
              <h2
                id="no-pay-to-delete-heading"
                className="font-display text-2xl font-medium tracking-tight text-foreground"
              >
                No-pay-to-delete policy
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                No school — claimed, verified, or commercial — can delete, hide,
                edit, or change the status of any parent review on ShalaCheck.
                We do not accept payment or sponsorships to remove critical
                feedback or alter scores.
              </p>
              <ul className="space-y-2 text-sm text-muted-foreground list-disc pl-5">
                <li>
                  When a school flags a review, it opens an independent
                  moderation ticket only — flagging never hides or deletes the
                  review automatically.
                </li>
                <li>
                  Published reviews are removed only if they breach published
                  guidelines (personal information, slurs, spam links, or
                  verified fraud) or if the original reviewer deletes their own
                  review.
                </li>
                <li>
                  Claimed schools receive a{" "}
                  <strong className="font-medium text-foreground">
                    right of reply
                  </strong>{" "}
                  to post one public response labeled &ldquo;School
                  response&rdquo; alongside a published review, without altering
                  the reviewer&apos;s text or rating.
                </li>
                <li>
                  Coordinated review campaigns trigger a moderation alert for
                  human inspection — never automatic deletion.
                </li>
              </ul>
            </section>

            <div className="flex flex-wrap items-center justify-between gap-4 border border-border bg-muted/15 p-6">
              <div className="flex items-start gap-3 max-w-2xl">
                <FileText
                  className="mt-0.5 h-4 w-4 shrink-0 text-foreground"
                  aria-hidden="true"
                />
                <p className="text-sm text-muted-foreground">
                  Represent a school in Anand or Vallabh Vidyanagar and have an
                  updated regulatory order or public disclosure? Claim your
                  profile to submit official documentation.
                </p>
              </div>
              <Link
                href="/claim"
                className="inline-flex h-10 items-center justify-center border border-foreground bg-foreground px-5 text-sm font-medium text-background transition-colors hover:bg-foreground/90 whitespace-nowrap shrink-0"
              >
                Claim your school
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
