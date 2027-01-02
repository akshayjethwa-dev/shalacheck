import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import {
  FACT_SOURCE_PRIORITY,
  normalizeActivities,
} from "@/lib/schemas/school-facts";
import {
  isFactPubliclyVisible,
  normalizeApprovalStatus,
} from "@/lib/facts/school-submitted";
import type {
  CbseBoardResultYear,
  CbseDisclosureDetails,
  FactSource,
  NotApplicableFieldKey,
  PreservedAlternateValue,
  SchoolFactFieldKey,
  SchoolFacts,
  SchoolFactsFields,
  SchoolFactsRecord,
  SchoolFactsVersionSnapshot,
} from "@/types";

function parseFactSource(raw: unknown): FactSource {
  if (
    raw === "UDISE+" ||
    raw === "CBSE_DISCLOSURE" ||
    raw === "SCHOOL_SUBMITTED"
  ) {
    return raw;
  }
  return "UDISE+";
}

function asFiniteNumber(raw: unknown): number | undefined {
  return typeof raw === "number" && Number.isFinite(raw) ? raw : undefined;
}

function asBoolean(raw: unknown): boolean | undefined {
  return typeof raw === "boolean" ? raw : undefined;
}

function normalizeFields(raw: unknown): SchoolFactsFields {
  const src =
    raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const fields: SchoolFactsFields = {};

  const numKeys: Array<keyof SchoolFactsFields> = [
    "enrolmentTotal",
    "teachersTotal",
    "ptr",
    "teachersTrainedPct",
    "teachersPostGradPct",
    "campusAreaSqm",
    "classrooms",
    "labs",
    "computers",
    "toiletsBoys",
    "toiletsGirls",
    "toiletsCWSN",
    "class10PassPct",
    "class12PassPct",
    "establishedYear",
  ];
  for (const key of numKeys) {
    const val = asFiniteNumber(src[key]);
    if (val !== undefined) {
      (fields as Record<string, unknown>)[key] = val;
    }
  }

  const boolKeys: Array<keyof SchoolFactsFields> = [
    "library",
    "playground",
    "internet",
    "drinkingWater",
    "electricity",
    "boundaryWall",
    "ramps",
    "cctv",
    "fireSafety",
    "cwsnFacilities",
  ];
  for (const key of boolKeys) {
    const val = asBoolean(src[key]);
    if (val !== undefined) {
      (fields as Record<string, unknown>)[key] = val;
    }
  }

  if (src.coed === "coed" || src.coed === "boys" || src.coed === "girls") {
    fields.coed = src.coed;
  }

  if (Array.isArray(src.activities)) {
    const normalized = normalizeActivities(
      src.activities.filter((item): item is string => typeof item === "string")
    );
    if (normalized) {
      fields.activities = normalized;
    }
  }

  return fields;
}

export function normalizeSchoolFactsDoc(
  id: string,
  data: Record<string, unknown>
): SchoolFactsRecord {
  const source = parseFactSource(data.source);
  const fields = normalizeFields(data.fields);

  const rawFieldSources =
    data.fieldSources && typeof data.fieldSources === "object"
      ? (data.fieldSources as Record<string, unknown>)
      : {};
  const fieldSources: Partial<Record<SchoolFactFieldKey, FactSource>> = {};
  for (const [k, v] of Object.entries(rawFieldSources)) {
    if (
      v === "UDISE+" ||
      v === "CBSE_DISCLOSURE" ||
      v === "SCHOOL_SUBMITTED"
    ) {
      fieldSources[k as SchoolFactFieldKey] = v;
    }
  }

  const rawFieldSourceUrls =
    data.fieldSourceUrls && typeof data.fieldSourceUrls === "object"
      ? (data.fieldSourceUrls as Record<string, unknown>)
      : {};
  const fieldSourceUrls: Partial<Record<SchoolFactFieldKey, string>> = {};
  for (const [k, v] of Object.entries(rawFieldSourceUrls)) {
    if (typeof v === "string" && v.trim()) {
      fieldSourceUrls[k as SchoolFactFieldKey] = v.trim();
    }
  }

  const rawPreserved =
    data.preservedAlternates && typeof data.preservedAlternates === "object"
      ? (data.preservedAlternates as Record<string, unknown>)
      : {};
  const preservedAlternates: Partial<
    Record<SchoolFactFieldKey, PreservedAlternateValue[]>
  > = {};
  for (const [k, v] of Object.entries(rawPreserved)) {
    if (!Array.isArray(v)) continue;
    const validEntries: PreservedAlternateValue[] = [];
    for (const item of v) {
      if (!item || typeof item !== "object") continue;
      const entry = item as Record<string, unknown>;
      const entryVal = entry.value;
      const isValidVal =
        (typeof entryVal === "number" && Number.isFinite(entryVal)) ||
        typeof entryVal === "boolean" ||
        typeof entryVal === "string" ||
        (Array.isArray(entryVal) &&
          entryVal.every((x) => typeof x === "string"));
      if (!isValidVal) continue;
      validEntries.push({
        source: parseFactSource(entry.source),
        value: entryVal as PreservedAlternateValue["value"],
        ...(typeof entry.sourceUrl === "string" && entry.sourceUrl.trim()
          ? { sourceUrl: entry.sourceUrl.trim() }
          : {}),
        ...(typeof entry.retrievedAt === "string" && entry.retrievedAt.trim()
          ? { retrievedAt: entry.retrievedAt.trim() }
          : {}),
      });
    }
    if (validEntries.length > 0) {
      preservedAlternates[k as SchoolFactFieldKey] = validEntries;
    }
  }

  const rawNa =
    data.notApplicable && typeof data.notApplicable === "object"
      ? (data.notApplicable as Record<string, unknown>)
      : {};
  const notApplicable: Partial<Record<NotApplicableFieldKey, boolean>> = {};
  for (const [k, v] of Object.entries(rawNa)) {
    if (v === true) {
      notApplicable[k as NotApplicableFieldKey] = true;
    }
  }

  const rawCbse =
    data.cbseDisclosure && typeof data.cbseDisclosure === "object"
      ? (data.cbseDisclosure as Record<string, unknown>)
      : null;
  let cbseDisclosure: CbseDisclosureDetails | undefined;
  if (rawCbse) {
    const videoUrl =
      typeof rawCbse.inspectionVideoUrl === "string" &&
      (rawCbse.inspectionVideoUrl.trim().startsWith("https://") ||
        rawCbse.inspectionVideoUrl.trim().startsWith("http://"))
        ? rawCbse.inspectionVideoUrl.trim()
        : undefined;
    const ratio = asFiniteNumber(rawCbse.teacherSectionRatio);
    const rawCats =
      rawCbse.teacherCountsByCategory &&
      typeof rawCbse.teacherCountsByCategory === "object"
        ? (rawCbse.teacherCountsByCategory as Record<string, unknown>)
        : null;
    const cats = rawCats
      ? {
          ...(asFiniteNumber(rawCats.pgt) !== undefined
            ? { pgt: asFiniteNumber(rawCats.pgt) }
            : {}),
          ...(asFiniteNumber(rawCats.tgt) !== undefined
            ? { tgt: asFiniteNumber(rawCats.tgt) }
            : {}),
          ...(asFiniteNumber(rawCats.prt) !== undefined
            ? { prt: asFiniteNumber(rawCats.prt) }
            : {}),
          ...(asFiniteNumber(rawCats.ntt) !== undefined
            ? { ntt: asFiniteNumber(rawCats.ntt) }
            : {}),
        }
      : undefined;
    const history: CbseBoardResultYear[] = Array.isArray(
      rawCbse.boardResultsHistory
    )
      ? rawCbse.boardResultsHistory
          .filter(
            (item): item is Record<string, unknown> =>
              Boolean(item) && typeof item === "object"
          )
          .map((item) => ({
            year: typeof item.year === "string" ? item.year.trim() : "",
            ...(asFiniteNumber(item.class10PassPct) !== undefined
              ? { class10PassPct: asFiniteNumber(item.class10PassPct) }
              : {}),
            ...(asFiniteNumber(item.class12PassPct) !== undefined
              ? { class12PassPct: asFiniteNumber(item.class12PassPct) }
              : {}),
          }))
          .filter(
            (item) =>
              item.year.length > 0 &&
              (item.class10PassPct !== undefined ||
                item.class12PassPct !== undefined)
          )
          .slice(0, 3)
      : [];
    const feeNote =
      typeof rawCbse.feeStructureNote === "string" &&
      rawCbse.feeStructureNote.trim()
        ? rawCbse.feeStructureNote.trim()
        : undefined;

    const assembled: CbseDisclosureDetails = {
      ...(videoUrl ? { inspectionVideoUrl: videoUrl } : {}),
      ...(ratio !== undefined ? { teacherSectionRatio: ratio } : {}),
      ...(cats && Object.keys(cats).length > 0
        ? { teacherCountsByCategory: cats }
        : {}),
      ...(history.length > 0 ? { boardResultsHistory: history } : {}),
      ...(feeNote ? { feeStructureNote: feeNote } : {}),
    };
    if (Object.keys(assembled).length > 0) {
      cbseDisclosure = assembled;
    }
  }

  const stalenessStatus =
    data.stalenessStatus === "fresh" ||
    data.stalenessStatus === "stale" ||
    data.stalenessStatus === "outdated"
      ? data.stalenessStatus
      : undefined;

  return {
    id,
    schoolId: String(data.schoolId ?? ""),
    academicYear: String(data.academicYear ?? ""),
    source,
    ...(typeof data.sourceUrl === "string" && data.sourceUrl.trim()
      ? { sourceUrl: data.sourceUrl.trim() }
      : {}),
    retrievedAt:
      typeof data.retrievedAt === "string"
        ? data.retrievedAt
        : new Date(0).toISOString(),
    ...(typeof data.lastVerifiedAt === "string" && data.lastVerifiedAt.trim()
      ? { lastVerifiedAt: data.lastVerifiedAt.trim() }
      : {}),
    fields,
    fieldSources,
    ...(Object.keys(fieldSourceUrls).length > 0 ? { fieldSourceUrls } : {}),
    ...(Object.keys(preservedAlternates).length > 0
      ? { preservedAlternates }
      : {}),
    ...(Object.keys(notApplicable).length > 0 ? { notApplicable } : {}),
    ...(cbseDisclosure ? { cbseDisclosure } : {}),
    ...(stalenessStatus ? { stalenessStatus } : {}),
    ...(typeof data.stalenessLabel === "string" || data.stalenessLabel === null
      ? { stalenessLabel: data.stalenessLabel }
      : {}),
    ...(typeof data.stalenessCheckedAt === "string"
      ? { stalenessCheckedAt: data.stalenessCheckedAt }
      : {}),
    ...(data.ptrFlagged === true ? { ptrFlagged: true } : {}),
    ...(typeof data.ptrFlagReason === "string"
      ? { ptrFlagReason: data.ptrFlagReason }
      : {}),
    ...(normalizeApprovalStatus(data.approvalStatus)
      ? { approvalStatus: normalizeApprovalStatus(data.approvalStatus) }
      : {}),
    ...(data.evidenceMeta &&
    typeof data.evidenceMeta === "object" &&
    typeof (data.evidenceMeta as Record<string, unknown>).fileName === "string" &&
    typeof (data.evidenceMeta as Record<string, unknown>).mimeType === "string" &&
    typeof (data.evidenceMeta as Record<string, unknown>).sizeBytes === "number"
      ? {
          evidenceMeta: {
            fileName: String((data.evidenceMeta as Record<string, unknown>).fileName),
            mimeType: String((data.evidenceMeta as Record<string, unknown>).mimeType),
            sizeBytes: Number((data.evidenceMeta as Record<string, unknown>).sizeBytes),
          },
        }
      : {}),
    ...(typeof data.submittedBy === "string" && data.submittedBy.trim()
      ? { submittedBy: data.submittedBy.trim() }
      : {}),
    ...(typeof data.submittedNote === "string" && data.submittedNote.trim()
      ? { submittedNote: data.submittedNote.trim() }
      : {}),
    ...(typeof data.reviewedBy === "string" && data.reviewedBy.trim()
      ? { reviewedBy: data.reviewedBy.trim() }
      : {}),
    ...(typeof data.reviewedAt === "string" && data.reviewedAt.trim()
      ? { reviewedAt: data.reviewedAt.trim() }
      : {}),
    ...(typeof data.rejectionNote === "string" && data.rejectionNote.trim()
      ? { rejectionNote: data.rejectionNote.trim() }
      : {}),
    version:
      typeof data.version === "number" && Number.isFinite(data.version)
        ? data.version
        : 1,
    updatedAt:
      typeof data.updatedAt === "string"
        ? data.updatedAt
        : new Date(0).toISOString(),
  };
}

function sortRecords(records: SchoolFactsRecord[]): SchoolFactsRecord[] {
  return [...records].sort((a, b) => {
    const yrCmp = b.academicYear.localeCompare(a.academicYear, "en");
    if (yrCmp !== 0) return yrCmp;
    return FACT_SOURCE_PRIORITY[a.source] - FACT_SOURCE_PRIORITY[b.source];
  });
}

export async function getSchoolFactsForPublic(
  schoolId: string,
  slug: string
): Promise<SchoolFactsRecord[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("schools", `school:${slug}`);

  if (!db || !isValidFirestoreDocId(schoolId)) return [];

  try {
    const snap = await db
      .collection("schoolFacts")
      .where("schoolId", "==", schoolId)
      .get();

    const records = snap.docs
      .map((doc) =>
        normalizeSchoolFactsDoc(doc.id, (doc.data() ?? {}) as Record<string, unknown>)
      )
      .filter((record) => isFactPubliclyVisible(record));
    return sortRecords(records);
  } catch (err) {
    console.warn(
      `[ShalaCheck] Failed to fetch schoolFacts for "${schoolId}":`,
      err
    );
    return [];
  }
}

export async function getSchoolFactsForAdmin(
  schoolId: string
): Promise<Array<SchoolFactsRecord & { versions: SchoolFactsVersionSnapshot[] }>> {
  if (!db || !isValidFirestoreDocId(schoolId)) return [];

  try {
    const snap = await db
      .collection("schoolFacts")
      .where("schoolId", "==", schoolId)
      .get();

    const records = sortRecords(
      snap.docs.map((doc) =>
        normalizeSchoolFactsDoc(
          doc.id,
          (doc.data() ?? {}) as Record<string, unknown>
        )
      )
    );

    const withVersions = await Promise.all(
      records.map(async (record) => {
        try {
          const versionsSnap = await db!
            .collection("schoolFacts")
            .doc(record.id)
            .collection("versions")
            .orderBy("version", "desc")
            .limit(10)
            .get();

          const versions: SchoolFactsVersionSnapshot[] = versionsSnap.docs.map(
            (vDoc) => {
              const d = (vDoc.data() ?? {}) as Record<string, unknown>;
              const snapshotRaw =
                d.snapshot && typeof d.snapshot === "object"
                  ? (d.snapshot as Record<string, unknown>)
                  : {};
              const normalizedSnap = normalizeSchoolFactsDoc(
                record.id,
                snapshotRaw
              );
              const { id: _ignored, ...snapshot } = normalizedSnap;
              void _ignored;
              return {
                version:
                  typeof d.version === "number" ? d.version : 1,
                savedAt:
                  typeof d.savedAt === "string"
                    ? d.savedAt
                    : normalizedSnap.updatedAt,
                savedBy:
                  typeof d.savedBy === "string" ? d.savedBy : undefined,
                snapshot: snapshot as SchoolFacts,
              };
            }
          );

          return { ...record, versions };
        } catch {
          return { ...record, versions: [] };
        }
      })
    );

    return withVersions;
  } catch (err) {
    console.warn(
      `[ShalaCheck] Failed to load admin schoolFacts for "${schoolId}":`,
      err
    );
    return [];
  }
}
