import { Suspense } from "react";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import Link from "next/link";
import { SiteHeader } from "@/components/public/site-header";
import { SiteFooter } from "@/components/public/site-footer";
import { WriteReviewFlow } from "@/components/public/write-review-flow";
import { getPublishedSchools } from "@/lib/data/schools";
import { REVIEWER_SESSION_COOKIE } from "@/lib/reviewer/constants";
import { verifyReviewerSessionToken } from "@/lib/reviewer/session";
import {
  getOwnerReviewBySchoolSlug,
  getReviewerSubmittedSchoolSummaries,
} from "@/lib/reviewer/reviews";
import { buildStaticPageMetadata } from "@/lib/seo";
import type {
  OwnerEditableReview,
  ReviewerSessionSummary,
  ReviewerSubmittedSchoolSummary,
} from "@/types";

export const metadata: Metadata = buildStaticPageMetadata({
  path: "/write-review",
  title: "Write an Anonymous School Review | ShalaCheck",
  description:
    "Verify your +91 mobile number once via OTP and submit anonymous parent reviews covering fees, infrastructure, and teacher-student ratio for schools in Anand and Vallabh Vidyanagar.",
});

type WriteReviewSearchParams = Promise<{
  school?: string | string[];
  edit?: string | string[];
}>;

async function WriteReviewSlot({
  searchParamsPromise,
}: {
  searchParamsPromise: WriteReviewSearchParams;
}) {
  const [sp, schools, cookieStore] = await Promise.all([
    searchParamsPromise,
    getPublishedSchools(),
    cookies(),
  ]);

  const token = cookieStore.get(REVIEWER_SESSION_COOKIE)?.value;
  const verified = await verifyReviewerSessionToken(token);

  const initialSession: ReviewerSessionSummary = verified
    ? {
        authenticated: true,
        reviewerId: verified.reviewerId,
        verifiedAt: verified.verifiedAt,
        expiresAt: verified.expiresAt,
      }
    : { authenticated: false };

  const rawSchool = Array.isArray(sp.school) ? sp.school[0] : sp.school;
  const initialSchoolSlug =
    typeof rawSchool === "string" ? rawSchool.trim().toLowerCase() : undefined;
  const rawEdit = Array.isArray(sp.edit) ? sp.edit[0] : sp.edit;
  const initialEditMode = rawEdit === "1" || rawEdit === "true";

  let initialExistingReview: OwnerEditableReview | null = null;
  let initialSubmittedSummaries: ReviewerSubmittedSchoolSummary[] = [];

  if (verified) {
    const [summaries, existing] = await Promise.all([
      getReviewerSubmittedSchoolSummaries(verified.submitterPhoneHash),
      initialSchoolSlug && /^[a-z0-9-]+$/.test(initialSchoolSlug)
        ? getOwnerReviewBySchoolSlug(
            verified.submitterPhoneHash,
            initialSchoolSlug
          )
        : Promise.resolve(null),
    ]);
    initialSubmittedSummaries = summaries;
    initialExistingReview = existing;
  }

  const schoolOptions = schools.map((s) => ({
    id: s.id,
    name: s.name,
    slug: s.slug,
    board: s.board,
    medium: s.medium,
    city: s.location.city,
  }));

  const supportEmail = process.env.SUPPORT_EMAIL?.trim() || null;

  return (
    <WriteReviewFlow
      schools={schoolOptions}
      initialSession={initialSession}
      initialSchoolSlug={initialSchoolSlug}
      initialEditMode={initialEditMode}
      initialExistingReview={initialExistingReview}
      initialSubmittedSummaries={initialSubmittedSummaries}
      supportEmail={supportEmail}
    />
  );
}

export default function WriteReviewPage({
  searchParams,
}: {
  searchParams: WriteReviewSearchParams;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <SiteHeader />

      <main className="mx-auto w-full max-w-5xl flex-1 px-6 py-12 space-y-10">
        <header className="mx-auto max-w-2xl space-y-3 border-b border-border pb-6 text-center">
          <p className="font-mono text-xs uppercase tracking-widest text-muted-foreground">
            Parent experience · Anonymous verification
          </p>
          <h1 className="font-display text-3xl font-medium tracking-tight text-foreground sm:text-4xl text-balance">
            Verify once. Write reviews anonymously.
          </h1>
          <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
            We ask for a one-time Indian (+91) phone verification to keep parent
            reviews authentic and duplicate-free. Your number is never shown
            publicly — read our{" "}
            <Link
              href="/how-we-verify"
              className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              verification standards
            </Link>
            .
          </p>
        </header>

        <Suspense
          fallback={
            <div className="mx-auto max-w-xl border border-border bg-card p-8 space-y-4">
              <div className="h-5 w-48 bg-muted/60" />
              <div className="h-11 w-full bg-muted/30" />
              <div className="h-11 w-full bg-muted/40" />
            </div>
          }
        >
          <WriteReviewSlot searchParamsPromise={searchParams} />
        </Suspense>
      </main>

      <SiteFooter />
    </div>
  );
}
