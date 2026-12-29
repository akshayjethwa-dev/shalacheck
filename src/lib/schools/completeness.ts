import type { School, SchoolCompleteness } from "@/types";
import { isValidSlug } from "./slug";

export function hasAnyInfrastructureField(
  infrastructure: Partial<School["infrastructure"]> | undefined
): boolean {
  if (!infrastructure) return false;
  return Boolean(
    typeof infrastructure.campusAreaSqm === "number" ||
      typeof infrastructure.totalTeachers === "number" ||
      (Array.isArray(infrastructure.facilities) &&
        infrastructure.facilities.some((item) => item.trim().length > 0)) ||
      typeof infrastructure.toiletsBoys === "number" ||
      typeof infrastructure.toiletsGirls === "number" ||
      typeof infrastructure.toiletsCWSN === "number" ||
      (infrastructure.disclosureUrl && infrastructure.disclosureUrl.trim().length > 0) ||
      (infrastructure.udiseUrl && infrastructure.udiseUrl.trim().length > 0)
  );
}

export function evaluateSchoolCompleteness(
  school: Partial<School>,
  feeScheduleCount: number
): SchoolCompleteness {
  const hasFeeSchedules = feeScheduleCount > 0;
  const hasValidFrcExemption =
    school.frcNotApplicable === true &&
    Boolean(school.frcNotApplicableReason?.trim());

  const feeOrExemptionPassed = hasFeeSchedules || hasValidFrcExemption;
  const infrastructurePassed = hasAnyInfrastructureField(school.infrastructure);
  const slugPassed = isValidSlug(school.slug);

  const checks: SchoolCompleteness["checks"] = [
    {
      id: "fee_or_exemption",
      label: "Fee schedule or FRC exemption",
      detail: hasFeeSchedules
        ? `${feeScheduleCount} fee schedule${feeScheduleCount === 1 ? "" : "s"} recorded`
        : hasValidFrcExemption
          ? "Marked FRC not applicable with reason"
          : school.frcNotApplicable
            ? "Add a reason for marking FRC as not applicable"
            : "Add at least one fee schedule or mark FRC not applicable with a reason",
      passed: feeOrExemptionPassed,
    },
    {
      id: "infrastructure",
      label: "Infrastructure data",
      detail: infrastructurePassed
        ? "At least one infrastructure field is filled"
        : "Fill campus area, teachers, facilities, toilets, or disclosure link",
      passed: infrastructurePassed,
    },
    {
      id: "slug",
      label: "URL slug",
      detail: slugPassed
        ? `/${school.slug}`
        : "Set a valid lowercase kebab-case slug",
      passed: slugPassed,
    },
  ];

  const missingGateItems = checks
    .filter((check) => !check.passed)
    .map((check) => check.label);

  // Completeness score combines core profile fields + the 3 publish gate items
  const scoredCriteria: boolean[] = [
    Boolean(school.name?.trim()),
    slugPassed,
    Boolean(school.board),
    Boolean(school.medium),
    Boolean(school.location?.city?.trim()),
    Boolean(school.address?.trim()),
    Boolean(school.udiseCode?.trim() || school.cbseAffiliationNo?.trim()),
    feeOrExemptionPassed,
    infrastructurePassed,
  ];

  const passedCount = scoredCriteria.filter(Boolean).length;
  const percentage = Math.round((passedCount / scoredCriteria.length) * 100);

  return {
    canPublish: missingGateItems.length === 0,
    percentage,
    checks,
    missingGateItems,
  };
}
