import type { PublicSchoolCardData } from "@/lib/fees/school-card-summary";
import { schoolHasOfficialFacts } from "./landing-pages";

export interface CuratedCompareDefinition {
  slug: string;
  title: string;
  heading: string;
  description: string;
  intro: string;
  cityMatch: string;
  boardFilter?: "CBSE" | "GSEB" | "ICSE";
  mediumFilter?: "English" | "Gujarati" | "Hindi";
  maxSchools: number;
  parentLandingHref: string;
  parentLandingLabel: string;
}

export const CURATED_COMPARE_PAGES: ReadonlyArray<CuratedCompareDefinition> = [
  {
    slug: "cbse-schools-in-anand",
    title: "Compare CBSE Schools in Anand — Fees, PTR & Scores | ShalaCheck",
    heading: "CBSE Schools in Anand — Side-by-Side Comparison",
    description:
      "Compare published CBSE schools in Anand with sufficient fee and official fact data across annual fees, PTR, facilities, and verified parent scores.",
    intro:
      "This curated comparison includes published CBSE schools in Anand with verified fee schedules or official UDISE+/CBSE disclosure facts. Official quality scores and parent-reported scores are always shown separately.",
    cityMatch: "anand",
    boardFilter: "CBSE",
    maxSchools: 6,
    parentLandingHref: "/schools/cbse/anand",
    parentLandingLabel: "View all CBSE schools in Anand",
  },
  {
    slug: "gseb-schools-in-anand",
    title: "Compare GSEB Schools in Anand — Fees, PTR & Scores | ShalaCheck",
    heading: "GSEB Schools in Anand — Side-by-Side Comparison",
    description:
      "Compare published GSEB schools in Anand across FRC-approved fees, teacher-student ratio, campus infrastructure, and verified parent feedback.",
    intro:
      "This curated comparison highlights published GSEB schools in Anand with official fee disclosures or infrastructure records, making it easier to weigh budget, staffing, and campus facilities side by side.",
    cityMatch: "anand",
    boardFilter: "GSEB",
    maxSchools: 6,
    parentLandingHref: "/schools/gseb/anand",
    parentLandingLabel: "View all GSEB schools in Anand",
  },
  {
    slug: "schools-in-vallabh-vidyanagar",
    title:
      "Compare Schools in Vallabh Vidyanagar — Fees & PTR | ShalaCheck",
    heading: "Schools in Vallabh Vidyanagar — Side-by-Side Comparison",
    description:
      "Compare published schools in Vallabh Vidyanagar across boards on annual fees, teacher counts, key facilities, official scores, and parent reviews.",
    intro:
      "Compare Vallabh Vidyanagar schools that have published fee schedules or verified official disclosures side by side. Missing figures are explicitly marked as unavailable rather than defaulted to zero.",
    cityMatch: "vallabh vidyanagar",
    maxSchools: 6,
    parentLandingHref: "/schools/vallabh-vidyanagar",
    parentLandingLabel: "View all schools in Vallabh Vidyanagar",
  },
  {
    slug: "english-medium-schools-in-anand",
    title:
      "Compare English Medium Schools in Anand — Fees & Facts | ShalaCheck",
    heading: "English Medium Schools in Anand — Side-by-Side Comparison",
    description:
      "Compare English medium schools in Anand with verified fees, official staffing and safety disclosures, and parent-reported experience.",
    intro:
      "This curated comparison focuses on published English medium schools in Anand that have verified fee data or official UDISE+/CBSE facts available for side-by-side review.",
    cityMatch: "anand",
    mediumFilter: "English",
    maxSchools: 6,
    parentLandingHref: "/schools/anand",
    parentLandingLabel: "View all schools in Anand",
  },
];

export function getCuratedCompareBySlug(
  slug: string
): CuratedCompareDefinition | undefined {
  return CURATED_COMPARE_PAGES.find((c) => c.slug === slug);
}

export function hasSufficientDataForCuratedCompare(
  school: PublicSchoolCardData
): boolean {
  return Boolean(school.feeSummary || schoolHasOfficialFacts(school));
}

export function selectCuratedCompareSchools(
  schools: ReadonlyArray<PublicSchoolCardData>,
  def: CuratedCompareDefinition
): PublicSchoolCardData[] {
  const matched = schools.filter((school) => {
    const cityNorm = school.city.trim().toLowerCase();
    const cityMatches =
      cityNorm === def.cityMatch ||
      (def.cityMatch === "vallabh vidyanagar" &&
        (cityNorm.includes("vidyanagar") || cityNorm.includes("vvn")));
    if (!cityMatches) return false;
    if (def.boardFilter && school.board !== def.boardFilter) return false;
    if (def.mediumFilter && school.medium !== def.mediumFilter) return false;
    return hasSufficientDataForCuratedCompare(school);
  });

  // Rank schools with richer data first (official score + fee summary + parent reviews)
  const richness = (s: PublicSchoolCardData) =>
    (s.officialScore?.status === "scored" ? 4 : 0) +
    (s.feeSummary ? 3 : 0) +
    (s.parentScore?.kind === "score" ? 2 : 0) +
    (typeof s.ptr === "number" ? 1 : 0);

  return [...matched]
    .sort((a, b) => {
      const diff = richness(b) - richness(a);
      if (diff !== 0) return diff;
      return a.name.localeCompare(b.name);
    })
    .slice(0, def.maxSchools);
}
