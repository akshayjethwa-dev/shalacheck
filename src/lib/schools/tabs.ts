import type { School } from "@/types";

export const SCHOOL_TABS = [
  { id: "overview", label: "Overview" },
  { id: "fees", label: "Fees" },
  { id: "facts", label: "School Facts" },
  { id: "parent-experience", label: "Parent Experience" },
  { id: "compare", label: "Compare" },
] as const;

export type SchoolTabId = (typeof SCHOOL_TABS)[number]["id"];

const VALID_TAB_IDS = new Set<string>(SCHOOL_TABS.map((t) => t.id));

/**
 * Normalizes a `tab` search param into a valid SchoolTabId.
 * Invalid or missing values always fall back to "overview" (never 404).
 */
export function normalizeSchoolTab(
  raw: string | string[] | null | undefined
): SchoolTabId {
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (!value) return "overview";
  const normalized = value.trim().toLowerCase();
  if (VALID_TAB_IDS.has(normalized)) {
    return normalized as SchoolTabId;
  }
  return "overview";
}

export function buildSchoolTabHref(slug: string, tab: SchoolTabId): string {
  const base = `/schools/${slug}`;
  if (tab === "overview") return base;
  return `${base}?tab=${tab}`;
}

export function hasOfficialSchoolFacts(school: School): boolean {
  const infra = school.infrastructure;
  return Boolean(
    (typeof infra.campusAreaSqm === "number" && infra.campusAreaSqm > 0) ||
      (typeof infra.totalTeachers === "number" && infra.totalTeachers > 0) ||
      (Array.isArray(infra.facilities) && infra.facilities.length > 0) ||
      typeof infra.toiletsBoys === "number" ||
      typeof infra.toiletsGirls === "number" ||
      typeof infra.toiletsCWSN === "number" ||
      school.udiseCode?.trim() ||
      school.cbseAffiliationNo?.trim() ||
      infra.disclosureUrl?.trim() ||
      infra.udiseUrl?.trim()
  );
}
