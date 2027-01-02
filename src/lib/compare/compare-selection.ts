import type { PublicSchoolCardData } from "@/lib/fees/school-card-summary";

export const MAX_COMPARE_SCHOOLS = 4;
export const MIN_COMPARE_SCHOOLS = 2;
export const COMPARE_STORAGE_KEY = "shalacheck_compare_schools_v1";
export const COMPARE_CHANGE_EVENT = "shalacheck:compare-change";
export const COMPARE_LIMIT_EVENT = "shalacheck:compare-limit";

/**
 * Parses a `?schools=slug1,slug2,...` query parameter into a deduplicated,
 * trimmed array of slugs capped at MAX_COMPARE_SCHOOLS (4).
 */
export function parseCompareSlugsParam(
  raw: string | string[] | null | undefined
): string[] {
  const joined = Array.isArray(raw) ? raw.join(",") : (raw ?? "");
  if (!joined.trim()) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const piece of joined.split(",")) {
    const slug = piece.trim().toLowerCase();
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    result.push(slug);
    if (result.length >= MAX_COMPARE_SCHOOLS) break;
  }
  return result;
}

/**
 * Resolves raw slugs against the published schools list.
 * Invalid/unknown slugs are ignored and returned separately so the UI can handle them gracefully.
 */
export function resolveCompareSchools(
  slugs: ReadonlyArray<string>,
  allSchools: ReadonlyArray<PublicSchoolCardData>
): {
  validSchools: PublicSchoolCardData[];
  invalidSlugs: string[];
} {
  const bySlug = new Map(
    allSchools.map((school) => [school.slug.toLowerCase(), school])
  );
  const validSchools: PublicSchoolCardData[] = [];
  const invalidSlugs: string[] = [];
  const seen = new Set<string>();

  for (const rawSlug of slugs) {
    const slug = rawSlug.trim().toLowerCase();
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    const match = bySlug.get(slug);
    if (match) {
      validSchools.push(match);
      if (validSchools.length >= MAX_COMPARE_SCHOOLS) break;
    } else {
      invalidSlugs.push(rawSlug.trim());
    }
  }

  return { validSchools, invalidSlugs };
}

export function buildCompareUrl(slugs: ReadonlyArray<string>): string {
  const cleaned = parseCompareSlugsParam(slugs.join(","));
  if (cleaned.length === 0) return "/compare";
  return `/compare?schools=${cleaned.map(encodeURIComponent).join(",")}`;
}

/** Haversine distance between two lat/lng coordinates in kilometres. */
export function computeDistanceKm(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLng / 2) *
      Math.sin(dLng / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

export function formatDistanceKm(km: number): string {
  if (!Number.isFinite(km) || km < 0) return "Data not available";
  return `${km.toFixed(1)} km`;
}
