// src/app/sitemap.ts
import type { MetadataRoute } from "next";
import { getPublishedSchools } from "@/lib/data/schools";
import { getSiteUrl } from "@/lib/seo";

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

  const staticEntries: MetadataRoute.Sitemap = [
    {
      url: siteUrl,
      ...(latestSchoolMod ? { lastModified: latestSchoolMod } : {}),
      changeFrequency: "daily",
      priority: 1,
    },
  ];

  return [...staticEntries, ...schoolEntries];
}
