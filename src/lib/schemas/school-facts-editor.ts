import {
  FACT_SOURCE_LABELS,
  normalizeActivities,
} from "@/lib/schemas/school-facts";
import type {
  FactFieldDiff,
  FactSource,
  NotApplicableFieldKey,
  PreservedAlternateValue,
  SchoolFactFieldKey,
  SchoolFacts,
  SchoolFactsFields,
  SchoolFactsRecord,
} from "@/types";

export type FactEditorSectionId =
  | "staffing"
  | "infrastructure"
  | "safety"
  | "learning_resources"
  | "accessibility"
  | "activities"
  | "outcomes"
  | "identity";

export type FactInputKind =
  | "int"
  | "decimal"
  | "pct"
  | "ptr"
  | "year"
  | "boolean"
  | "coed"
  | "activities"
  | "na_only";

export interface FactFieldConfig {
  key: NotApplicableFieldKey;
  label: string;
  kind: FactInputKind;
  hint?: string;
  placeholder?: string;
  unit?: string;
  /** Aliases matched when admin pastes a Key: Value or TSV block */
  pasteAliases: string[];
}

export interface FactEditorSection {
  id: FactEditorSectionId;
  title: string;
  description: string;
  fields: FactFieldConfig[];
}

export const FACT_EDITOR_SECTIONS: ReadonlyArray<FactEditorSection> = [
  {
    id: "staffing",
    title: "Staffing",
    description:
      "Student enrolment, teacher strength, computed or source-reported PTR, and faculty qualifications.",
    fields: [
      {
        key: "enrolmentTotal",
        label: "Total enrolment",
        kind: "int",
        placeholder: "e.g. 1240",
        pasteAliases: [
          "enrolment",
          "enrollment",
          "total enrolment",
          "total enrollment",
          "students",
          "total students",
          "enrolmenttotal",
        ],
      },
      {
        key: "teachersTotal",
        label: "Total teachers",
        kind: "int",
        placeholder: "e.g. 52",
        pasteAliases: [
          "teachers",
          "total teachers",
          "faculty",
          "staff",
          "teacherstotal",
        ],
      },
      {
        key: "ptr",
        label: "PTR (pupil–teacher ratio)",
        kind: "ptr",
        hint: "Auto-computed from enrolment ÷ teachers when both exist (valid 1–100). Supply only if counts are missing.",
        placeholder: "e.g. 24",
        pasteAliases: [
          "ptr",
          "pupil teacher ratio",
          "student teacher ratio",
          "teacher student ratio",
        ],
      },
      {
        key: "teachersTrainedPct",
        label: "Trained teachers",
        kind: "pct",
        unit: "%",
        placeholder: "0–100",
        pasteAliases: [
          "trained teachers",
          "trained teachers %",
          "teachers trained %",
          "teacherstrainedpct",
        ],
      },
      {
        key: "teachersPostGradPct",
        label: "Post-graduate teachers",
        kind: "pct",
        unit: "%",
        placeholder: "0–100",
        pasteAliases: [
          "post grad teachers",
          "post-grad teachers",
          "post graduate teachers",
          "pg teachers %",
          "teacherspostgradpct",
        ],
      },
    ],
  },
  {
    id: "infrastructure",
    title: "Infrastructure",
    description:
      "Campus footprint, classrooms, core utilities, and optional hostel/transport applicability.",
    fields: [
      {
        key: "campusAreaSqm",
        label: "Campus area",
        kind: "decimal",
        unit: "sq m",
        placeholder: "e.g. 8094",
        pasteAliases: [
          "campus area",
          "campus area sqm",
          "campus area (sq m)",
          "area sqm",
          "campusareasqm",
        ],
      },
      {
        key: "classrooms",
        label: "Classrooms",
        kind: "int",
        placeholder: "e.g. 36",
        pasteAliases: ["classrooms", "total classrooms", "rooms"],
      },
      {
        key: "playground",
        label: "Playground",
        kind: "boolean",
        pasteAliases: ["playground", "play ground"],
      },
      {
        key: "electricity",
        label: "Electricity",
        kind: "boolean",
        pasteAliases: ["electricity", "power"],
      },
      {
        key: "drinkingWater",
        label: "Drinking water",
        kind: "boolean",
        pasteAliases: ["drinking water", "water", "potable water"],
      },
      {
        key: "hostel",
        label: "Hostel",
        kind: "na_only",
        hint: "Use the N/A toggle to explicitly record that this day school does not offer hostel facilities.",
        pasteAliases: [],
      },
      {
        key: "transport",
        label: "Transport",
        kind: "na_only",
        hint: "Use the N/A toggle if the school does not operate transport.",
        pasteAliases: [],
      },
    ],
  },
  {
    id: "safety",
    title: "Safety",
    description:
      "Sanitation facilities, campus perimeter, surveillance, and fire safety compliance.",
    fields: [
      {
        key: "toiletsBoys",
        label: "Boys toilets",
        kind: "int",
        placeholder: "e.g. 12",
        pasteAliases: ["boys toilets", "toilets boys", "toiletsboys"],
      },
      {
        key: "toiletsGirls",
        label: "Girls toilets",
        kind: "int",
        placeholder: "e.g. 14",
        pasteAliases: ["girls toilets", "toilets girls", "toiletsgirls"],
      },
      {
        key: "toiletsCWSN",
        label: "CWSN toilets",
        kind: "int",
        placeholder: "e.g. 2",
        pasteAliases: [
          "cwsn toilets",
          "toilets cwsn",
          "accessible toilets",
          "toiletscwsn",
        ],
      },
      {
        key: "boundaryWall",
        label: "Boundary wall",
        kind: "boolean",
        pasteAliases: ["boundary wall", "boundarywall", "compound wall"],
      },
      {
        key: "cctv",
        label: "CCTV surveillance",
        kind: "boolean",
        pasteAliases: ["cctv", "cctv cameras", "surveillance"],
      },
      {
        key: "fireSafety",
        label: "Fire safety",
        kind: "boolean",
        pasteAliases: ["fire safety", "firesafety", "fire extinguisher"],
      },
    ],
  },
  {
    id: "learning_resources",
    title: "Learning Resources",
    description:
      "Dedicated science/computer labs, library access, devices, and internet connectivity.",
    fields: [
      {
        key: "labs",
        label: "Laboratories",
        kind: "int",
        placeholder: "e.g. 4",
        pasteAliases: ["labs", "laboratories", "science labs"],
      },
      {
        key: "library",
        label: "Library",
        kind: "boolean",
        pasteAliases: ["library"],
      },
      {
        key: "computers",
        label: "Computers",
        kind: "int",
        placeholder: "e.g. 40",
        pasteAliases: ["computers", "total computers", "pcs"],
      },
      {
        key: "internet",
        label: "Internet access",
        kind: "boolean",
        pasteAliases: ["internet", "internet access", "wifi"],
      },
    ],
  },
  {
    id: "accessibility",
    title: "Accessibility",
    description:
      "Barrier-free access features and inclusion facilities for children with special needs (CWSN).",
    fields: [
      {
        key: "ramps",
        label: "Ramps",
        kind: "boolean",
        pasteAliases: ["ramps", "ramp", "wheelchair ramp"],
      },
      {
        key: "cwsnFacilities",
        label: "CWSN facilities",
        kind: "boolean",
        pasteAliases: [
          "cwsn facilities",
          "cwsn",
          "special needs facilities",
          "cwsnfacilities",
        ],
      },
    ],
  },
  {
    id: "activities",
    title: "Activities",
    description:
      "Co-curricular and health programs. Duplicates are deduped case-insensitively; unrecognized items are stored under Other.",
    fields: [
      {
        key: "activities",
        label: "Co-curricular activities",
        kind: "activities",
        placeholder: "sports, music, dance, robotics",
        pasteAliases: [
          "activities",
          "co-curricular",
          "cocurricular",
          "extracurricular",
        ],
      },
    ],
  },
  {
    id: "outcomes",
    title: "Outcomes",
    description:
      "Published board examination pass percentages. Mark N/A for schools that do not run those classes.",
    fields: [
      {
        key: "class10PassPct",
        label: "Class 10 pass %",
        kind: "pct",
        unit: "%",
        placeholder: "0–100",
        pasteAliases: [
          "class 10 pass %",
          "class 10 pass",
          "10th pass %",
          "class10passpct",
        ],
      },
      {
        key: "class12PassPct",
        label: "Class 12 pass %",
        kind: "pct",
        unit: "%",
        placeholder: "0–100",
        pasteAliases: [
          "class 12 pass %",
          "class 12 pass",
          "12th pass %",
          "class12passpct",
        ],
      },
    ],
  },
  {
    id: "identity",
    title: "Identity",
    description: "Founding year and co-education designation.",
    fields: [
      {
        key: "establishedYear",
        label: "Established year",
        kind: "year",
        placeholder: "e.g. 1998",
        pasteAliases: [
          "established",
          "established year",
          "year established",
          "founded",
          "establishedyear",
        ],
      },
      {
        key: "coed",
        label: "Co-ed status",
        kind: "coed",
        pasteAliases: ["coed", "co-ed", "co-ed status", "gender"],
      },
    ],
  },
];

export const ALL_FACT_FIELD_CONFIGS: FactFieldConfig[] =
  FACT_EDITOR_SECTIONS.flatMap((s) => s.fields);

export const FACT_FIELD_META_MAP: Record<NotApplicableFieldKey, FactFieldConfig> =
  Object.fromEntries(
    ALL_FACT_FIELD_CONFIGS.map((cfg) => [cfg.key, cfg])
  ) as Record<NotApplicableFieldKey, FactFieldConfig>;

export const DATA_FIELD_KEYS: ReadonlyArray<SchoolFactFieldKey> =
  ALL_FACT_FIELD_CONFIGS.filter((cfg) => cfg.kind !== "na_only").map(
    (cfg) => cfg.key as SchoolFactFieldKey
  );

export function isDataFieldKey(
  key: NotApplicableFieldKey
): key is SchoolFactFieldKey {
  return key !== "hostel" && key !== "transport";
}

export function formatFactValue(
  key: SchoolFactFieldKey,
  value: SchoolFactsFields[SchoolFactFieldKey]
): string {
  if (value === undefined || value === null) return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (Array.isArray(value)) return value.length > 0 ? value.join(", ") : "—";
  if (key === "coed") {
    if (value === "boys") return "Boys only";
    if (value === "girls") return "Girls only";
    if (value === "coed") return "Co-ed";
  }
  if (key === "ptr") return `${value}:1`;
  if (
    key === "teachersTrainedPct" ||
    key === "teachersPostGradPct" ||
    key === "class10PassPct" ||
    key === "class12PassPct"
  ) {
    return `${value}%`;
  }
  if (key === "campusAreaSqm") {
    return `${Number(value).toLocaleString("en-IN")} sq m`;
  }
  if (typeof value === "number") {
    return key === "establishedYear"
      ? String(value)
      : value.toLocaleString("en-IN");
  }
  return String(value);
}

export function areFactValuesEqual(
  a: SchoolFactsFields[SchoolFactFieldKey],
  b: SchoolFactsFields[SchoolFactFieldKey]
): boolean {
  if (a === undefined && b === undefined) return true;
  if (a === undefined || b === undefined) return false;
  if (Array.isArray(a) || Array.isArray(b)) {
    if (!Array.isArray(a) || !Array.isArray(b)) return false;
    const normA = (normalizeActivities(a) ?? []).map((x) => x.toLowerCase()).sort();
    const normB = (normalizeActivities(b) ?? []).map((x) => x.toLowerCase()).sort();
    if (normA.length !== normB.length) return false;
    return normA.every((item, idx) => item === normB[idx]);
  }
  return a === b;
}

export function validateSingleUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (!trimmed.startsWith("https://") && !trimmed.startsWith("http://")) {
    return "URL must start with https:// or http://";
  }
  try {
    new URL(trimmed);
    return null;
  } catch {
    return "Enter a valid URL (e.g. https://...)";
  }
}

export function validateSingleNumericField(
  kind: FactInputKind,
  raw: string
): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const num = Number(trimmed);
  if (!Number.isFinite(num)) return "Enter a valid number";

  if (kind === "int") {
    if (!Number.isInteger(num)) return "Must be a whole number";
    if (num < 0) return "Must be 0 or greater";
  } else if (kind === "decimal") {
    if (num < 0) return "Must be 0 or greater";
  } else if (kind === "pct") {
    if (num < 0 || num > 100) return "Percentage must be between 0 and 100";
  } else if (kind === "ptr") {
    if (num < 1 || num > 100) return "PTR must be between 1 and 100";
  } else if (kind === "year") {
    if (!Number.isInteger(num)) return "Year must be a whole number";
    if (num < 1800 || num > 2100) return "Year must be between 1800 and 2100";
  }
  return null;
}

export interface PastedParseResult {
  matched: Partial<Record<SchoolFactFieldKey, string>>;
  unmatchedLines: string[];
}

function normalizePasteKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/[:=]+$/g, "")
    .replace(/\s+/g, " ");
}

function normalizeBoolToken(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  if (["yes", "y", "true", "available", "present", "1"].includes(lower)) {
    return "true";
  }
  if (["no", "n", "false", "not available", "none", "absent", "0"].includes(lower)) {
    return "false";
  }
  return null;
}

function normalizeCoedToken(raw: string): string | null {
  const lower = raw.trim().toLowerCase();
  if (["coed", "co-ed", "co ed", "both", "mixed"].includes(lower)) {
    return "coed";
  }
  if (["boys", "boys only", "male"].includes(lower)) return "boys";
  if (["girls", "girls only", "female"].includes(lower)) return "girls";
  return null;
}

/**
 * Parses pasted Key: Value, Key = Value, or TSV rows (Key\tValue) into raw editor strings.
 * Leaves unrecognized lines reported cleanly without throwing or modifying unmentioned fields.
 */
export function parsePastedFactsBlock(rawText: string): PastedParseResult {
  const aliasToConfig = new Map<string, FactFieldConfig>();
  for (const cfg of ALL_FACT_FIELD_CONFIGS) {
    if (cfg.kind === "na_only") continue;
    aliasToConfig.set(cfg.label.toLowerCase(), cfg);
    aliasToConfig.set(cfg.key.toLowerCase(), cfg);
    for (const alias of cfg.pasteAliases) {
      aliasToConfig.set(alias.toLowerCase(), cfg);
    }
  }

  const matched: Partial<Record<SchoolFactFieldKey, string>> = {};
  const unmatchedLines: string[] = [];

  const lines = rawText
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (const line of lines) {
    let keyPart = "";
    let valPart = "";

    if (line.includes("\t")) {
      const idx = line.indexOf("\t");
      keyPart = line.slice(0, idx);
      valPart = line.slice(idx + 1);
    } else if (line.includes(":")) {
      const idx = line.indexOf(":");
      keyPart = line.slice(0, idx);
      valPart = line.slice(idx + 1);
    } else if (line.includes("=")) {
      const idx = line.indexOf("=");
      keyPart = line.slice(0, idx);
      valPart = line.slice(idx + 1);
    } else {
      unmatchedLines.push(line);
      continue;
    }

    const cfg = aliasToConfig.get(normalizePasteKey(keyPart));
    const trimmedVal = valPart.trim();
    if (!cfg || !isDataFieldKey(cfg.key) || !trimmedVal) {
      unmatchedLines.push(line);
      continue;
    }

    if (cfg.kind === "boolean") {
      const parsedBool = normalizeBoolToken(trimmedVal);
      if (parsedBool === null) {
        unmatchedLines.push(line);
        continue;
      }
      matched[cfg.key] = parsedBool;
    } else if (cfg.kind === "coed") {
      const parsedCoed = normalizeCoedToken(trimmedVal);
      if (parsedCoed === null) {
        unmatchedLines.push(line);
        continue;
      }
      matched[cfg.key] = parsedCoed;
    } else if (cfg.kind === "activities") {
      matched[cfg.key] = trimmedVal;
    } else {
      // Strip trailing %, commas, "sq m", ":1"
      const cleaned = trimmedVal
        .replace(/,/g, "")
        .replace(/%$/g, "")
        .replace(/:1$/g, "")
        .replace(/\s*(sq\.?\s*m|sqm)$/i, "")
        .trim();
      matched[cfg.key] = cleaned;
    }
  }

  return { matched, unmatchedLines };
}

export interface CrossSourceConflictOption {
  source: FactSource;
  value: SchoolFactsFields[SchoolFactFieldKey];
  sourceUrl?: string;
  retrievedAt?: string;
  fromActiveDraft: boolean;
}

/**
 * Finds fields where two or more sources (stored docs for the same academicYear
 * and/or the admin's active draft) disagree.
 */
export function findCrossSourceConflicts(params: {
  academicYear: string;
  yearRecords: SchoolFactsRecord[];
  activeSource: FactSource;
  activeFields: SchoolFactsFields;
  activeFieldSources: Partial<Record<SchoolFactFieldKey, FactSource>>;
  activeFieldSourceUrls: Partial<Record<SchoolFactFieldKey, string>>;
  activeDocSourceUrl?: string;
  activeRetrievedAt?: string;
  activePreservedAlternates?: Partial<
    Record<SchoolFactFieldKey, PreservedAlternateValue[]>
  >;
}): Partial<Record<SchoolFactFieldKey, CrossSourceConflictOption[]>> {
  const {
    yearRecords,
    activeSource,
    activeFields,
    activeFieldSources,
    activeFieldSourceUrls,
    activeDocSourceUrl,
    activeRetrievedAt,
    activePreservedAlternates,
  } = params;

  const conflicts: Partial<Record<SchoolFactFieldKey, CrossSourceConflictOption[]>> =
    {};

  for (const key of DATA_FIELD_KEYS) {
    const bySource = new Map<FactSource, CrossSourceConflictOption>();

    // Collect values from all stored docs for this academic year
    for (const rec of yearRecords) {
      if (rec.source === activeSource) continue;
      const val = rec.fields[key];
      if (val !== undefined) {
        const srcTag = rec.fieldSources?.[key] ?? rec.source;
        bySource.set(srcTag, {
          source: srcTag,
          value: val,
          sourceUrl: rec.fieldSourceUrls?.[key] ?? rec.sourceUrl,
          retrievedAt: rec.retrievedAt,
          fromActiveDraft: false,
        });
      }
      // Also include any already-preserved alternates from other docs
      const savedAlts = rec.preservedAlternates?.[key];
      if (savedAlts) {
        for (const alt of savedAlts) {
          if (!bySource.has(alt.source)) {
            bySource.set(alt.source, {
              source: alt.source,
              value: alt.value,
              sourceUrl: alt.sourceUrl,
              retrievedAt: alt.retrievedAt,
              fromActiveDraft: false,
            });
          }
        }
      }
    }

    // Include alternates already preserved in the active document
    const activeAlts = activePreservedAlternates?.[key];
    if (activeAlts) {
      for (const alt of activeAlts) {
        if (!bySource.has(alt.source)) {
          bySource.set(alt.source, {
            source: alt.source,
            value: alt.value,
            sourceUrl: alt.sourceUrl,
            retrievedAt: alt.retrievedAt,
            fromActiveDraft: false,
          });
        }
      }
    }

    // Current draft value
    const draftVal = activeFields[key];
    if (draftVal !== undefined) {
      const draftSource = activeFieldSources[key] ?? activeSource;
      bySource.set(draftSource, {
        source: draftSource,
        value: draftVal,
        sourceUrl: activeFieldSourceUrls[key] || activeDocSourceUrl || undefined,
        retrievedAt: activeRetrievedAt,
        fromActiveDraft: true,
      });
    }

    const options = Array.from(bySource.values());
    if (options.length < 2) continue;

    // Only flag as a conflict when at least two entries disagree on value
    const first = options[0]!;
    const hasDisagreement = options.some(
      (opt) => !areFactValuesEqual(opt.value, first.value)
    );
    if (hasDisagreement) {
      conflicts[key] = options;
    }
  }

  return conflicts;
}

/**
 * Computes field-level diff between the latest server record and an attempted save
 * for concurrent-edit conflict resolution.
 */
export function computeSchoolFactsDiff(
  server: SchoolFacts,
  local: SchoolFacts
): FactFieldDiff[] {
  const diffs: FactFieldDiff[] = [];

  if ((server.sourceUrl ?? "") !== (local.sourceUrl ?? "")) {
    diffs.push({
      key: "sourceUrl",
      label: "Document source URL",
      serverValue: server.sourceUrl || "—",
      localValue: local.sourceUrl || "—",
    });
  }
  if (server.retrievedAt.slice(0, 10) !== local.retrievedAt.slice(0, 10)) {
    diffs.push({
      key: "retrievedAt",
      label: "Retrieved date",
      serverValue: server.retrievedAt.slice(0, 10),
      localValue: local.retrievedAt.slice(0, 10),
    });
  }
  if (
    (server.lastVerifiedAt ?? "").slice(0, 10) !==
    (local.lastVerifiedAt ?? "").slice(0, 10)
  ) {
    diffs.push({
      key: "lastVerifiedAt",
      label: "Last verified date",
      serverValue: server.lastVerifiedAt ? server.lastVerifiedAt.slice(0, 10) : "—",
      localValue: local.lastVerifiedAt ? local.lastVerifiedAt.slice(0, 10) : "—",
    });
  }

  for (const cfg of ALL_FACT_FIELD_CONFIGS) {
    const serverNa = Boolean(server.notApplicable?.[cfg.key]);
    const localNa = Boolean(local.notApplicable?.[cfg.key]);

    if (cfg.kind === "na_only") {
      if (serverNa !== localNa) {
        diffs.push({
          key: `na:${cfg.key}`,
          label: `${cfg.label} (N/A)`,
          serverValue: serverNa ? "Not applicable" : "—",
          localValue: localNa ? "Not applicable" : "—",
        });
      }
      continue;
    }

    const fieldKey = cfg.key as SchoolFactFieldKey;
    const serverVal = server.fields[fieldKey];
    const localVal = local.fields[fieldKey];
    const serverSrc = server.fieldSources?.[fieldKey];
    const localSrc = local.fieldSources?.[fieldKey];

    const valuesDiffer = !areFactValuesEqual(serverVal, localVal);
    const sourcesDiffer =
      (serverVal !== undefined || localVal !== undefined) &&
      serverSrc !== localSrc;

    if (valuesDiffer || sourcesDiffer || serverNa !== localNa) {
      const fmtSide = (
        val: SchoolFactsFields[SchoolFactFieldKey],
        src: FactSource | undefined,
        na: boolean
      ) => {
        if (na) return "Not applicable";
        if (val === undefined) return "—";
        const srcSuffix = src ? ` (${FACT_SOURCE_LABELS[src]})` : "";
        return `${formatFactValue(fieldKey, val)}${srcSuffix}`;
      };

      diffs.push({
        key: fieldKey,
        label: cfg.label,
        serverValue: fmtSide(serverVal, serverSrc, serverNa),
        localValue: fmtSide(localVal, localSrc, localNa),
      });
    }
  }

  return diffs;
}
