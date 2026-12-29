// src/lib/fee-engine/aliases.ts

export interface StandardAliasTarget {
  base: string;
  stream: string | null;
}

/**
 * Year normalization rule:
 * Input: any of "2017-18", "2017-2018", "2017/18", "2017/2018", "2017_18", "AY 2017-18", "2017 - 18"
 * Output: "2017-18"
 * Rule: extract the first 4-digit year Y, canonical = `${Y}-${(Y+1).toString().slice(-2)}`
 */
export function normalizeYearAlias(raw: string): string | null {
  const cleaned = raw.trim();
  if (!cleaned) return null;
  const match = cleaned.match(/(?:^|[^\d])(20\d{2}|19\d{2})(?:$|[^\d])/);
  if (!match) return null;
  const startYear = Number(match[1]);
  if (!Number.isInteger(startYear) || startYear < 2000 || startYear > 2099) {
    return null;
  }
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, "0")}`;
}

const ORDINALS = [
  "",
  "1st",
  "2nd",
  "3rd",
  "4th",
  "5th",
  "6th",
  "7th",
  "8th",
  "9th",
  "10th",
  "11th",
  "12th",
];

const ROMANS = [
  "",
  "i",
  "ii",
  "iii",
  "iv",
  "v",
  "vi",
  "vii",
  "viii",
  "ix",
  "x",
  "xi",
  "xii",
];

const WORDS = [
  "",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
];

const STREAMS = ["Science", "Commerce", "Arts", "General"] as const;

function buildStandardAliases(): Record<string, StandardAliasTarget> {
  const map: Record<string, StandardAliasTarget> = {
    // Pre-primary
    lkg: { base: "Jr. KG", stream: null },
    nursery: { base: "Jr. KG", stream: null },
    "pre-kg": { base: "Jr. KG", stream: null },
    "pre kg": { base: "Jr. KG", stream: null },
    "jr kg": { base: "Jr. KG", stream: null },
    "jr. kg": { base: "Jr. KG", stream: null },
    "junior kg": { base: "Jr. KG", stream: null },
    ukg: { base: "Sr. KG", stream: null },
    "sr kg": { base: "Sr. KG", stream: null },
    "sr. kg": { base: "Sr. KG", stream: null },
    "senior kg": { base: "Sr. KG", stream: null },
  };

  // Class 1-12 (numeric, ordinal, word, and roman)
  for (let n = 1; n <= 12; n++) {
    const target: StandardAliasTarget = { base: `Class ${n}`, stream: null };
    const ordinal = ORDINALS[n]!;
    const roman = ROMANS[n]!;
    const word = WORDS[n]!;

    map[String(n)] = target;
    map[ordinal] = target;
    map[`class ${n}`] = target;
    map[`class ${ordinal}`] = target;
    map[`grade ${n}`] = target;
    map[`std ${n}`] = target;
    map[`std. ${n}`] = target;
    map[word] = target;
    map[roman] = target;
    map[`class ${roman}`] = target;
    map[`grade ${roman}`] = target;
    map[`std ${roman}`] = target;
  }

  // Stream-embedded variants for Class 11 & 12
  for (const n of [11, 12] as const) {
    const roman = ROMANS[n]!;
    for (const stream of STREAMS) {
      const s = stream.toLowerCase();
      const target: StandardAliasTarget = { base: `Class ${n}`, stream };

      map[`${n} ${s}`] = target;
      map[`${n} (${s})`] = target;
      map[`${n} - ${s}`] = target;
      map[`${s} - ${n}`] = target;
      map[`${s} ${n}`] = target;
      map[`class ${n} ${s}`] = target;
      map[`class ${n} (${s})`] = target;
      map[`grade ${n} ${s}`] = target;
      map[`std ${n} ${s}`] = target;
      map[`${roman} ${s}`] = target;
      map[`${roman} (${s})`] = target;
      map[`class ${roman} ${s}`] = target;
      map[`${s} - ${roman}`] = target;
    }
  }

  return map;
}

export const STANDARD_ALIASES: Record<string, StandardAliasTarget> =
  buildStandardAliases();

/**
 * Normalizes whitespace and casing for alias lookup, then checks STANDARD_ALIASES.
 * Note: callers MUST show proposed normalizations to the admin for confirmation (S3.3).
 */
export function resolveStandardAlias(
  raw: string,
  explicitStream?: string | null
): StandardAliasTarget | null {
  const normalizedKey = raw
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  if (!normalizedKey) return null;

  const hit = STANDARD_ALIASES[normalizedKey];
  if (hit) {
    return {
      base: hit.base,
      stream: explicitStream?.trim() ? explicitStream.trim() : hit.stream,
    };
  }

  // Also try matching with dots/hyphens normalized (e.g. "class-1" -> "class 1")
  const relaxedKey = normalizedKey.replace(/[_.-]+/g, " ").replace(/\s+/g, " ").trim();
  const relaxedHit = STANDARD_ALIASES[relaxedKey];
  if (relaxedHit) {
    return {
      base: relaxedHit.base,
      stream: explicitStream?.trim() ? explicitStream.trim() : relaxedHit.stream,
    };
  }

  return null;
}

/**
 * Builds a deterministic matching key used during Merge re-imports so names
 * differing only in case, whitespace, or standard alias match reliably.
 */
export function buildStandardMatchKey(
  nameOrBase: string,
  stream: string | null
): string {
  const alias = resolveStandardAlias(nameOrBase, stream);
  if (alias) {
    const s = alias.stream ? alias.stream.trim().toLowerCase().replace(/\s+/g, " ") : "";
    return `${alias.base.toLowerCase()}||${s}`;
  }
  const cleanBase = nameOrBase.trim().toLowerCase().replace(/\s+/g, " ");
  const cleanStream = stream ? stream.trim().toLowerCase().replace(/\s+/g, " ") : "";
  return `${cleanBase}||${cleanStream}`;
}
