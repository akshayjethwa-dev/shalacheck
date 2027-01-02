import { groupSchoolFactsByYear } from "@/lib/schemas/school-facts";
import type {
  FactCompleteness,
  School,
  SchoolFactsFields,
  SchoolFactsRecord,
} from "@/types";

export const FACT_COMPLETENESS_WARNING_THRESHOLD = 40;

interface KeyFactRule {
  id: string;
  label: string;
  isFilled: (
    fields: SchoolFactsFields | undefined,
    legacyInfra: Partial<School["infrastructure"]> | undefined
  ) => boolean;
}

const hasFiniteNumber = (val: unknown): boolean =>
  typeof val === "number" && Number.isFinite(val);

const hasBoolean = (val: unknown): boolean => typeof val === "boolean";

/**
 * Exact 13 key fields for admin fact completeness tracking:
 * enrolment, teachers, PTR, campus area, classrooms, toilets (any),
 * drinking water, electricity, library, playground, internet,
 * boundary wall, ramps.
 */
export const KEY_FACT_COMPLETENESS_FIELDS: ReadonlyArray<KeyFactRule> = [
  {
    id: "enrolment",
    label: "Enrolment",
    isFilled: (f) => hasFiniteNumber(f?.enrolmentTotal),
  },
  {
    id: "teachers",
    label: "Teachers",
    isFilled: (f, leg) =>
      hasFiniteNumber(f?.teachersTotal) || hasFiniteNumber(leg?.totalTeachers),
  },
  {
    id: "ptr",
    label: "PTR",
    isFilled: (f) => hasFiniteNumber(f?.ptr),
  },
  {
    id: "campusArea",
    label: "Campus area",
    isFilled: (f, leg) =>
      hasFiniteNumber(f?.campusAreaSqm) || hasFiniteNumber(leg?.campusAreaSqm),
  },
  {
    id: "classrooms",
    label: "Classrooms",
    isFilled: (f) => hasFiniteNumber(f?.classrooms),
  },
  {
    id: "toilets",
    label: "Toilets (any)",
    isFilled: (f, leg) =>
      hasFiniteNumber(f?.toiletsBoys) ||
      hasFiniteNumber(f?.toiletsGirls) ||
      hasFiniteNumber(f?.toiletsCWSN) ||
      hasFiniteNumber(leg?.toiletsBoys) ||
      hasFiniteNumber(leg?.toiletsGirls) ||
      hasFiniteNumber(leg?.toiletsCWSN),
  },
  {
    id: "drinkingWater",
    label: "Drinking water",
    isFilled: (f) => hasBoolean(f?.drinkingWater),
  },
  {
    id: "electricity",
    label: "Electricity",
    isFilled: (f) => hasBoolean(f?.electricity),
  },
  {
    id: "library",
    label: "Library",
    isFilled: (f) => hasBoolean(f?.library),
  },
  {
    id: "playground",
    label: "Playground",
    isFilled: (f) => hasBoolean(f?.playground),
  },
  {
    id: "internet",
    label: "Internet",
    isFilled: (f) => hasBoolean(f?.internet),
  },
  {
    id: "boundaryWall",
    label: "Boundary wall",
    isFilled: (f) => hasBoolean(f?.boundaryWall),
  },
  {
    id: "ramps",
    label: "Ramps",
    isFilled: (f) => hasBoolean(f?.ramps),
  },
] as const;

/**
 * Computes % of the 13 key fact fields filled for a school using the latest
 * academic year's primary SchoolFacts record, falling back to legacy
 * school.infrastructure fields only for overlapping keys when missing.
 */
export function evaluateFactCompleteness(
  factRecords: SchoolFactsRecord[] | undefined,
  legacyInfrastructure?: Partial<School["infrastructure"]>
): FactCompleteness {
  const grouped = factRecords && factRecords.length > 0
    ? groupSchoolFactsByYear(factRecords)
    : [];
  const primary = grouped[0]?.primary;
  const fields = primary?.fields;

  const filledFields: string[] = [];
  const missingFields: string[] = [];

  for (const rule of KEY_FACT_COMPLETENESS_FIELDS) {
    if (rule.isFilled(fields, legacyInfrastructure)) {
      filledFields.push(rule.label);
    } else {
      missingFields.push(rule.label);
    }
  }

  const totalCount = KEY_FACT_COMPLETENESS_FIELDS.length;
  const filledCount = filledFields.length;
  const percentage = Math.round((filledCount / totalCount) * 100);

  return {
    percentage,
    filledCount,
    totalCount,
    filledFields,
    missingFields,
    academicYear: primary?.academicYear,
    source: primary?.source,
    isLow: percentage < FACT_COMPLETENESS_WARNING_THRESHOLD,
  };
}
