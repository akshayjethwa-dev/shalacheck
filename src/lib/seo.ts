// src/lib/seo.ts
import type { Metadata } from "next";
import { computeSchoolLatestFrcSummary } from "@/lib/fees/school-card-summary";
import { formatInrFee } from "@/lib/fees/grouping";
import { buildSchoolTabHref, type SchoolTabId } from "@/lib/schools/tabs";
import type { FeeSchedule, School } from "@/types";

const DEFAULT_SITE_URL = "https://shalacheck.in";

function normalizeBaseUrl(raw: string | undefined): string | null {
  if (!raw || !raw.trim()) return null;
  try {
    const parsed = new URL(raw.trim());
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return null;
    }
    return parsed.origin + parsed.pathname.replace(/\/+$/, "");
  } catch {
    return null;
  }
}

export function getSiteUrl(): string {
  return (
    normalizeBaseUrl(process.env.NEXT_PUBLIC_SITE_URL) ??
    normalizeBaseUrl(process.env.APP_URL) ??
    DEFAULT_SITE_URL
  );
}

/**
 * Truncates a meta description cleanly on a word boundary to stay within
 * search engine snippet limits (<= 160 characters).
 */
export function truncateDescription(text: string, maxLength = 160): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;

  const limit = Math.max(0, maxLength - 1);
  const sliced = normalized.slice(0, limit);
  const lastSpace = sliced.lastIndexOf(" ");
  const cut = lastSpace > maxLength * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${cut.replace(/[.,;:\-\s]+$/, "")}…`;
}

export function buildHomeMetadata(): Metadata {
  const siteUrl = getSiteUrl();
  const title =
    "ShalaCheck — Schools in Anand & Vallabh Vidyanagar | Fees, Infrastructure & Data";
  const description = truncateDescription(
    "Compare schools in Anand and Vallabh Vidyanagar by fees, infrastructure, teacher-student ratio, and verified disclosures. Read how we verify."
  );

  return {
    title,
    description,
    alternates: {
      canonical: "/",
    },
    openGraph: {
      type: "website",
      siteName: "ShalaCheck",
      title,
      description,
      url: siteUrl,
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
    },
  };
}

export function buildStaticPageMetadata(params: {
  path: string;
  title: string;
  description: string;
  robots?: Metadata["robots"];
}): Metadata {
  const siteUrl = getSiteUrl();
  const canonicalUrl = `${siteUrl}${params.path}`;
  const description = truncateDescription(params.description, 160);

  return {
    title: params.title,
    description,
    ...(params.robots ? { robots: params.robots } : {}),
    alternates: {
      canonical: params.path,
    },
    openGraph: {
      type: "website",
      siteName: "ShalaCheck",
      title: params.title,
      description,
      url: canonicalUrl,
    },
    twitter: {
      card: "summary",
      title: params.title,
      description,
    },
  };
}

/**
 * Curated comparison pages (Epic 13) are explicitly indexable, unlike
 * user-generated `/compare?schools=...` URLs which carry `noindex`.
 */
export function buildCuratedCompareMetadata(params: {
  slug: string;
  title: string;
  description: string;
}): Metadata {
  return buildStaticPageMetadata({
    path: `/compare/${params.slug}`,
    title: params.title,
    description: params.description,
    robots: {
      index: true,
      follow: true,
    },
  });
}

function getLatestAcademicYear(schedules: FeeSchedule[]): string {
  const publishedYears: string[] = [];
  for (const s of schedules) {
    if (s.status === "draft") continue;
    for (const y of s.years) {
      if (/^\d{4}-\d{2}$/.test(y)) {
        publishedYears.push(y);
      }
    }
  }
  if (publishedYears.length > 0) {
    publishedYears.sort((a, b) => Number(b.slice(0, 4)) - Number(a.slice(0, 4)));
    return publishedYears[0]!;
  }
  return "2026-27";
}

export function buildSchoolMetadata(
  school: School,
  schedules: FeeSchedule[],
  options?: { reviewCount?: number; ptr?: number | null; tab?: SchoolTabId }
): Metadata {
  const siteUrl = getSiteUrl();
  const tab: SchoolTabId = options?.tab ?? "overview";
  const canonicalPath = buildSchoolTabHref(school.slug, tab);
  const canonicalUrl = `${siteUrl}${canonicalPath}`;
  const summary = computeSchoolLatestFrcSummary(schedules);
  const yearLabel = summary?.year ?? getLatestAcademicYear(schedules);
  const reviewCount = options?.reviewCount ?? 0;
  const ptr =
    typeof options?.ptr === "number" && Number.isFinite(options.ptr)
      ? options.ptr
      : null;

  const defaultTitle =
    tab === "fees"
      ? `${school.name} Fees (${yearLabel}) — Official FRC & Tuition Data | ShalaCheck`
      : tab === "facts"
        ? `${school.name} School Facts — Infrastructure & Teachers | ShalaCheck`
        : tab === "parent-experience"
          ? reviewCount > 0
            ? `${school.name} Parent Experience & Reviews | ShalaCheck`
            : `${school.name} Parent Experience | ShalaCheck`
          : tab === "compare"
            ? `Compare ${school.name} — Fees & School Facts | ShalaCheck`
            : `${school.name} Fees, Reviews & Infrastructure ${yearLabel} | ShalaCheck`;
  const title =
    tab === "overview" ? school.seo?.title?.trim() || defaultTitle : defaultTitle;

  const locationPart = school.location.city ? ` in ${school.location.city}` : "";
  const feeRangePart = summary
    ? summary.minFee === summary.maxFee
      ? ` Fees: ${formatInrFee(summary.minFee)} (${summary.year}).`
      : ` Fees: ${formatInrFee(summary.minFee)}–${formatInrFee(
          summary.maxFee
        )} (${summary.year}).`
    : "";
  const ptrPart = ptr !== null ? ` PTR: ${ptr}:1.` : "";
  const reviewsPart =
    reviewCount > 0
      ? ` ${reviewCount} verified ${reviewCount === 1 ? "review" : "reviews"}.`
      : "";

  const defaultDescription =
    tab === "fees"
      ? `${school.name}${locationPart}: fees, multi-year tuition history, infrastructure, and teacher-student ratio.${feeRangePart}`
      : tab === "facts"
        ? `${school.name}${locationPart} (${school.board}, ${school.medium}): infrastructure, campus area, teacher-student ratio.${ptrPart}`
        : tab === "parent-experience"
          ? `${school.name}${locationPart} (${school.board}): parent reviews, fees, and verified disclosures.${reviewsPart}`
          : tab === "compare"
            ? `Compare ${school.name}${locationPart} against other schools on fees, infrastructure, and teacher-student ratio.`
            : `${school.name}${locationPart} (${school.board}).${feeRangePart}${ptrPart}${reviewsPart} Compare official disclosures and parent reviews.`;
  const description = truncateDescription(
    tab === "overview"
      ? school.seo?.description?.trim() || defaultDescription
      : defaultDescription,
    160
  );

  const ogImage = school.seo?.ogImage?.trim();
  const validOgImage =
    ogImage && (ogImage.startsWith("https://") || ogImage.startsWith("http://"))
      ? ogImage
      : undefined;

  return {
    title,
    description,
    alternates: {
      canonical: canonicalPath,
    },
    openGraph: {
      type: "website",
      siteName: "ShalaCheck",
      title,
      description,
      url: canonicalUrl,
      ...(validOgImage ? { images: [{ url: validOgImage }] } : {}),
    },
    twitter: {
      card: validOgImage ? "summary_large_image" : "summary",
      title,
      description,
      ...(validOgImage ? { images: [validOgImage] } : {}),
    },
  };
}

/**
 * Builds Schema.org School/EducationalOrganization JSON-LD for a published school.
 * Intentionally emits ONLY name, address, and url — never aggregateRating or review.
 */
export function buildSchoolEducationalOrgJsonLd(school: School) {
  const siteUrl = getSiteUrl();
  const url = `${siteUrl}/schools/${school.slug}`;

  const addressParts: Record<string, string> = {
    "@type": "PostalAddress",
    addressCountry: "IN",
    addressRegion: "Gujarat",
  };

  if (school.address.trim()) {
    addressParts.streetAddress = school.address.trim();
  }
  if (school.location.city.trim()) {
    addressParts.addressLocality = school.location.city.trim();
  }
  if (school.location.pincode?.trim()) {
    addressParts.postalCode = school.location.pincode.trim();
  }

  return {
    "@context": "https://schema.org",
    "@type": ["School", "EducationalOrganization"],
    name: school.name,
    url,
    address: addressParts,
  };
}

export interface SchoolFaqItem {
  question: string;
  answer: string;
}

export function buildSchoolFaqItems(params: {
  school: School;
  schedules: FeeSchedule[];
  ptr?: number | null;
  teachersTotal?: number | null;
  enrolmentTotal?: number | null;
  factsSource?: string | null;
  factsYear?: string | null;
}): SchoolFaqItem[] {
  const { school, schedules, ptr, teachersTotal, enrolmentTotal, factsSource, factsYear } =
    params;
  const summary = computeSchoolLatestFrcSummary(schedules);

  const feeAnswer = school.frcNotApplicable
    ? `Fee Regulatory Committee (FRC) orders are marked not applicable for ${school.name}${school.frcNotApplicableReason ? ` (${school.frcNotApplicableReason})` : ""}.`
    : summary
      ? summary.minFee === summary.maxFee
        ? `Based on the latest published FRC-approved fee schedule (${summary.year}), annual tuition at ${school.name} is ${formatInrFee(summary.minFee)}. Parent-reported extra charges such as transport or books may vary.`
        : `Based on the latest published FRC-approved fee schedule (${summary.year}), annual tuition at ${school.name} ranges from ${formatInrFee(summary.minFee)} to ${formatInrFee(summary.maxFee)} depending on standard. Parent-reported extra charges may vary.`
      : `An FRC-approved fee schedule for ${school.name} has not been published on ShalaCheck yet. Check the Fees tab or flag missing data if you have an official fee order.`;

  const sourceSuffix =
    factsSource && factsYear
      ? ` (source: ${factsSource}, ${factsYear})`
      : factsSource
        ? ` (source: ${factsSource})`
        : "";

  const ptrAnswer =
    typeof ptr === "number" && Number.isFinite(ptr)
      ? typeof teachersTotal === "number" && typeof enrolmentTotal === "number"
        ? `The reported pupil-teacher ratio (PTR) at ${school.name} is ${ptr}:1, calculated from ${enrolmentTotal.toLocaleString("en-IN")} students and ${teachersTotal.toLocaleString("en-IN")} teachers${sourceSuffix}.`
        : `The reported pupil-teacher ratio (PTR) at ${school.name} is ${ptr}:1${sourceSuffix}.`
      : typeof teachersTotal === "number"
        ? `ShalaCheck records ${teachersTotal.toLocaleString("en-IN")} total teachers at ${school.name}${sourceSuffix}, but total student enrolment is not available to compute the teacher-student ratio yet.`
        : `Official pupil-teacher ratio (PTR) data for ${school.name} is not available yet. View the School Facts tab for any published disclosures.`;

  return [
    {
      question: `How much does ${school.name} cost?`,
      answer: feeAnswer,
    },
    {
      question: `What is the teacher-student ratio at ${school.name}?`,
      answer: ptrAnswer,
    },
  ];
}

export function buildSchoolFaqJsonLd(items: ReadonlyArray<SchoolFaqItem>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({
      "@type": "Question",
      name: item.question,
      acceptedAnswer: {
        "@type": "Answer",
        text: item.answer,
      },
    })),
  };
}

/**
 * Safely serializes JSON-LD to prevent script-tag breakout via "<" characters.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
