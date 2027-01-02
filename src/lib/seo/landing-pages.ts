import type { PublicSchoolCardData } from "@/lib/fees/school-card-summary";

export type SeoLandingSlug =
  | "cbse-anand"
  | "gseb-anand"
  | "anand"
  | "vallabh-vidyanagar";

export interface SeoLandingDefinition {
  key: SeoLandingSlug;
  path: string;
  heading: string;
  title: string;
  cityLabel: string;
  cityMatch: string;
  boardFilter?: "CBSE" | "GSEB";
  descriptionTemplate: string;
  curatedCompareHref: string;
  curatedCompareLabel: string;
  relatedLinks: ReadonlyArray<{ label: string; href: string }>;
}

export const SEO_LANDING_PAGES: Record<SeoLandingSlug, SeoLandingDefinition> = {
  "cbse-anand": {
    key: "cbse-anand",
    path: "/schools/cbse/anand",
    heading: "CBSE Schools in Anand",
    title: "CBSE Schools in Anand — Fees, Reviews & Facts | ShalaCheck",
    cityLabel: "Anand",
    cityMatch: "anand",
    boardFilter: "CBSE",
    descriptionTemplate:
      "Compare CBSE schools in Anand by FRC-approved fees, official infrastructure disclosures, teacher-student ratio, and verified parent reviews.",
    curatedCompareHref: "/compare/cbse-schools-in-anand",
    curatedCompareLabel: "Compare CBSE schools in Anand side by side",
    relatedLinks: [
      { label: "All schools in Anand", href: "/schools/anand" },
      { label: "GSEB schools in Anand", href: "/schools/gseb/anand" },
      {
        label: "Schools in Vallabh Vidyanagar",
        href: "/schools/vallabh-vidyanagar",
      },
      {
        label: "Compare CBSE schools in Anand",
        href: "/compare/cbse-schools-in-anand",
      },
    ],
  },
  "gseb-anand": {
    key: "gseb-anand",
    path: "/schools/gseb/anand",
    heading: "GSEB Schools in Anand",
    title: "GSEB Schools in Anand — Fees, Reviews & Facts | ShalaCheck",
    cityLabel: "Anand",
    cityMatch: "anand",
    boardFilter: "GSEB",
    descriptionTemplate:
      "Explore GSEB schools in Anand with verified annual fee records, UDISE+ staffing and facility disclosures, and parent experience summaries.",
    curatedCompareHref: "/compare/gseb-schools-in-anand",
    curatedCompareLabel: "Compare GSEB schools in Anand side by side",
    relatedLinks: [
      { label: "All schools in Anand", href: "/schools/anand" },
      { label: "CBSE schools in Anand", href: "/schools/cbse/anand" },
      {
        label: "Schools in Vallabh Vidyanagar",
        href: "/schools/vallabh-vidyanagar",
      },
      {
        label: "Compare GSEB schools in Anand",
        href: "/compare/gseb-schools-in-anand",
      },
    ],
  },
  anand: {
    key: "anand",
    path: "/schools/anand",
    heading: "Schools in Anand",
    title: "Schools in Anand — Fees, Reviews & Infrastructure | ShalaCheck",
    cityLabel: "Anand",
    cityMatch: "anand",
    descriptionTemplate:
      "Browse published schools in Anand across CBSE, GSEB, and other boards with official fees, campus disclosures, PTR, and parent reviews.",
    curatedCompareHref: "/compare/cbse-schools-in-anand",
    curatedCompareLabel: "Compare CBSE schools in Anand",
    relatedLinks: [
      { label: "CBSE schools in Anand", href: "/schools/cbse/anand" },
      { label: "GSEB schools in Anand", href: "/schools/gseb/anand" },
      {
        label: "Schools in Vallabh Vidyanagar",
        href: "/schools/vallabh-vidyanagar",
      },
      { label: "Find your school fit", href: "/fit" },
    ],
  },
  "vallabh-vidyanagar": {
    key: "vallabh-vidyanagar",
    path: "/schools/vallabh-vidyanagar",
    heading: "Schools in Vallabh Vidyanagar",
    title:
      "Schools in Vallabh Vidyanagar — Fees, Reviews & Facts | ShalaCheck",
    cityLabel: "Vallabh Vidyanagar",
    cityMatch: "vallabh vidyanagar",
    descriptionTemplate:
      "Discover schools in Vallabh Vidyanagar with verified FRC fee data, official UDISE+/CBSE disclosures, PTR, and parent reviews.",
    curatedCompareHref: "/compare/schools-in-vallabh-vidyanagar",
    curatedCompareLabel: "Compare schools in Vallabh Vidyanagar side by side",
    relatedLinks: [
      { label: "All schools in Anand", href: "/schools/anand" },
      { label: "CBSE schools in Anand", href: "/schools/cbse/anand" },
      { label: "GSEB schools in Anand", href: "/schools/gseb/anand" },
      {
        label: "Compare Vallabh Vidyanagar schools",
        href: "/compare/schools-in-vallabh-vidyanagar",
      },
    ],
  },
};

export const ALL_SEO_LANDING_PAGES: ReadonlyArray<SeoLandingDefinition> =
  Object.values(SEO_LANDING_PAGES);

export function schoolHasOfficialFacts(school: PublicSchoolCardData): boolean {
  return Boolean(
    school.officialScore?.status === "scored" ||
      typeof school.ptr === "number" ||
      typeof school.totalTeachers === "number" ||
      typeof school.campusAreaSqm === "number" ||
      (school.keyFacilities &&
        Object.values(school.keyFacilities).some((v) => typeof v === "boolean"))
  );
}

export function schoolHasParentReviews(school: PublicSchoolCardData): boolean {
  return (
    (school.parentScore?.reviewCount ?? 0) > 0 ||
    (school.communityScore?.reviewCount ?? 0) > 0 ||
    (school.parentReportCount ?? 0) > 0
  );
}

export function filterSchoolsForLanding(
  schools: ReadonlyArray<PublicSchoolCardData>,
  def: SeoLandingDefinition
): PublicSchoolCardData[] {
  return schools.filter((school) => {
    const cityNorm = school.city.trim().toLowerCase();
    const cityMatches =
      cityNorm === def.cityMatch ||
      (def.cityMatch === "vallabh vidyanagar" &&
        (cityNorm.includes("vidyanagar") || cityNorm.includes("vvn")));
    if (!cityMatches) return false;
    if (def.boardFilter && school.board !== def.boardFilter) return false;
    return true;
  });
}

export interface LandingCounts {
  total: number;
  withOfficialFacts: number;
  withParentReviews: number;
  withFeeData: number;
}

export function computeLandingCounts(
  schools: ReadonlyArray<PublicSchoolCardData>
): LandingCounts {
  let withOfficialFacts = 0;
  let withParentReviews = 0;
  let withFeeData = 0;

  for (const s of schools) {
    if (schoolHasOfficialFacts(s)) withOfficialFacts++;
    if (schoolHasParentReviews(s)) withParentReviews++;
    if (s.feeSummary) withFeeData++;
  }

  return {
    total: schools.length,
    withOfficialFacts,
    withParentReviews,
    withFeeData,
  };
}

/**
 * Generates unique intro copy incorporating live local counts, e.g.:
 * "32 CBSE schools in Anand, 18 with official facts, 11 with parent reviews."
 */
export function buildLandingIntroCopy(
  def: SeoLandingDefinition,
  counts: LandingCounts
): string {
  const scopeLabel = def.boardFilter
    ? `${def.boardFilter} schools in ${def.cityLabel}`
    : `schools in ${def.cityLabel}`;

  if (counts.total === 0) {
    return `We are currently verifying published ${scopeLabel}. Check back soon or flag missing school records to help parents compare fees, official facts, and verified reviews.`;
  }

  const schoolWord = counts.total === 1 ? "school" : "schools";
  return `${counts.total} ${def.boardFilter ? `${def.boardFilter} ` : ""}${schoolWord} in ${def.cityLabel}, ${counts.withOfficialFacts} with official facts, ${counts.withParentReviews} with parent reviews. Every profile separates official disclosures from parent-reported experience.`;
}
