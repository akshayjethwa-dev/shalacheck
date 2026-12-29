// src/lib/seo.ts
import type { Metadata } from "next";
import { computeSchoolLatestFrcSummary } from "@/lib/fees/school-card-summary";
import { formatInrFee } from "@/lib/fees/grouping";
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
  const title = "ShalaCheck — School Fee Transparency & FRC Records";
  const description = truncateDescription(
    "Compare official FRC-approved school fees, multi-year histories, and receipt-verified parent reports across Gujarat schools. Read how we verify."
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
  schedules: FeeSchedule[]
): Metadata {
  const siteUrl = getSiteUrl();
  const canonicalPath = `/schools/${school.slug}`;
  const canonicalUrl = `${siteUrl}${canonicalPath}`;
  const summary = computeSchoolLatestFrcSummary(schedules);
  const yearLabel = summary?.year ?? getLatestAcademicYear(schedules);

  const defaultTitle = `${school.name} Fees ${yearLabel} | FRC Approved + Parent-Reported | ShalaCheck`;
  const title = school.seo?.title?.trim() || defaultTitle;

  const locationPart = school.location.city ? ` in ${school.location.city}` : "";
  const feeRangePart = summary
    ? summary.minFee === summary.maxFee
      ? ` Latest FRC fee: ${formatInrFee(summary.minFee)} (${summary.year}).`
      : ` Latest FRC fees: ${formatInrFee(summary.minFee)}–${formatInrFee(
          summary.maxFee
        )} (${summary.year}).`
    : "";

  const defaultDescription = `Check ${school.name}${locationPart} (${school.board}, ${school.medium}) fee structure.${feeRangePart} View multi-year history and parent reports.`;
  const description = truncateDescription(
    school.seo?.description?.trim() || defaultDescription,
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
 * Builds Schema.org EducationalOrganization JSON-LD for a published school.
 * Deliberately omits aggregateRating until verified public reviews exist.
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

  const jsonLd: Record<string, unknown> = {
    "@context": "https://schema.org",
    "@type": "EducationalOrganization",
    name: school.name,
    url,
    address: addressParts,
  };

  if (
    typeof school.location.lat === "number" &&
    Number.isFinite(school.location.lat) &&
    typeof school.location.lng === "number" &&
    Number.isFinite(school.location.lng)
  ) {
    jsonLd.geo = {
      "@type": "GeoCoordinates",
      latitude: school.location.lat,
      longitude: school.location.lng,
    };
  }

  return jsonLd;
}

/**
 * Safely serializes JSON-LD to prevent script-tag breakout via "<" characters.
 */
export function serializeJsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
