// src/app/sitemap.ts
import type { MetadataRoute } from "next";
import { getPublishedSchools } from "@/lib/data/schools";
import { getSiteUrl } from "@/lib/seo";
import { ALL_SEO_LANDING_PAGES } from "@/lib/seo/landing-pages";
import { CURATED_COMPARE_PAGES } from "@/lib/seo/curated-compares";

function parseValidDate(raw: string | null | undefined): Date | undefined {
  if (!raw) return undefined;
  const ms = Date.parse(raw);
  if (!Number.isFinite(ms) || ms <= 0) return undefined;
  return new Date(ms);
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const siteUrl = getSiteUrl();
  const schools = await getPublishedSchools();

  let latestSchoolMod: Date | undefined;
  const schoolEntries: MetadataRoute.Sitemap = schools.map((school) => {
    const lastModified =
      parseValidDate(school.updatedAt) ?? parseValidDate(school.createdAt);
    if (
      lastModified &&
      (!latestSchoolMod || lastModified.getTime() > latestSchoolMod.getTime())
    ) {
      latestSchoolMod = lastModified;
    }
    return {
      url: `${siteUrl}/schools/${school.slug}`,
      ...(lastModified ? { lastModified } : {}),
      changeFrequency: "weekly",
      priority: 0.8,
    };
  });

  const landingEntries: MetadataRoute.Sitemap = ALL_SEO_LANDING_PAGES.map(
    (def) => ({
      url: `${siteUrl}${def.path}`,
      ...(latestSchoolMod ? { lastModified: latestSchoolMod } : {}),
      changeFrequency: "daily",
      priority: 0.9,
    })
  );

  const curatedCompareEntries: MetadataRoute.Sitemap =
    CURATED_COMPARE_PAGES.map((def) => ({
      url: `${siteUrl}/compare/${def.slug}`,
      ...(latestSchoolMod ? { lastModified: latestSchoolMod } : {}),
      changeFrequency: "weekly",
      priority: 0.85,
    }));

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: siteUrl,
      ...(latestSchoolMod ? { lastModified: latestSchoolMod } : {}),
      changeFrequency: "daily",
      priority: 1,
    },
    {
      url: `${siteUrl}/compare`,
      changeFrequency: "weekly",
      priority: 0.7,
    },
    {
      url: `${siteUrl}/fit`,
      changeFrequency: "weekly",
      priority: 0.75,
    },
    {
      url: `${siteUrl}/how-we-verify`,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${siteUrl}/how-we-score`,
      changeFrequency: "monthly",
      priority: 0.7,
    },
    {
      url: `${siteUrl}/claim`,
      changeFrequency: "weekly",
      priority: 0.6,
    },
  ];

  return [
    ...staticEntries,
    ...landingEntries,
    ...curatedCompareEntries,
    ...schoolEntries,
  ];
}
