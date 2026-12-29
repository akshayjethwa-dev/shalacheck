// src/lib/data/schools.ts
import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { db } from "@/lib/firebase/admin";
import { evaluateSchoolCompleteness } from "@/lib/schools/completeness";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import {
  computeSchoolLatestFrcSummary,
  hasParentReportedSource,
  type PublicSchoolCardData,
} from "@/lib/fees/school-card-summary";
import {
  extractParentReportFeeRecord,
  type ParentReportFeeRecord,
} from "@/lib/fees/fee-gap";
import type { AdminSchoolSummary, FeeSchedule, School } from "@/types";

function serializeTimestamp(value: unknown): string | null {
  if (!value) return null;
  if (typeof value === "string") return value;
  if (
    typeof value === "object" &&
    value !== null &&
    "toDate" in value &&
    typeof (value as { toDate?: unknown }).toDate === "function"
  ) {
    return (value as { toDate: () => Date }).toDate().toISOString();
  }
  if (value instanceof Date) return value.toISOString();
  return null;
}

function normalizeSchoolDoc(
  id: string,
  data: Record<string, unknown>
): School {
  const location =
    data.location && typeof data.location === "object"
      ? (data.location as School["location"])
      : { city: "" };

  const infrastructure =
    data.infrastructure && typeof data.infrastructure === "object"
      ? (data.infrastructure as School["infrastructure"])
      : { facilities: [] };

  const labels =
    data.labels && typeof data.labels === "object"
      ? (data.labels as School["labels"])
      : {
          frcVerified: false,
          udiseVerified: false,
          cbseDisclosureVerified: false,
        };

  return {
    id,
    name: String(data.name ?? ""),
    slug: String(data.slug ?? ""),
    board: (data.board as School["board"]) ?? "Other",
    medium: (data.medium as School["medium"]) ?? "English",
    location: {
      city: String(location.city ?? ""),
      area: location.area,
      pincode: location.pincode,
      lat: location.lat,
      lng: location.lng,
    },
    address: String(data.address ?? ""),
    udiseCode: typeof data.udiseCode === "string" ? data.udiseCode : undefined,
    cbseAffiliationNo:
      typeof data.cbseAffiliationNo === "string"
        ? data.cbseAffiliationNo
        : undefined,
    status: (data.status as School["status"]) ?? "draft",
    claimStatus: (data.claimStatus as School["claimStatus"]) ?? "unclaimed",
    frcNotApplicable: Boolean(data.frcNotApplicable),
    frcNotApplicableReason:
      typeof data.frcNotApplicableReason === "string"
        ? data.frcNotApplicableReason
        : undefined,
    infrastructure: {
      campusAreaSqm:
        typeof infrastructure.campusAreaSqm === "number"
          ? infrastructure.campusAreaSqm
          : undefined,
      totalTeachers:
        typeof infrastructure.totalTeachers === "number"
          ? infrastructure.totalTeachers
          : undefined,
      facilities: Array.isArray(infrastructure.facilities)
        ? infrastructure.facilities.filter((f): f is string => typeof f === "string")
        : [],
      toiletsBoys:
        typeof infrastructure.toiletsBoys === "number"
          ? infrastructure.toiletsBoys
          : undefined,
      toiletsGirls:
        typeof infrastructure.toiletsGirls === "number"
          ? infrastructure.toiletsGirls
          : undefined,
      toiletsCWSN:
        typeof infrastructure.toiletsCWSN === "number"
          ? infrastructure.toiletsCWSN
          : undefined,
      disclosureUrl:
        typeof infrastructure.disclosureUrl === "string"
          ? infrastructure.disclosureUrl
          : undefined,
      udiseUrl:
        typeof infrastructure.udiseUrl === "string"
          ? infrastructure.udiseUrl
          : undefined,
    },
    labels: {
      frcVerified: Boolean(labels.frcVerified),
      udiseVerified: Boolean(labels.udiseVerified),
      cbseDisclosureVerified: Boolean(labels.cbseDisclosureVerified),
    },
    seo:
      data.seo && typeof data.seo === "object"
        ? (data.seo as School["seo"])
        : undefined,
    createdAt: serializeTimestamp(data.createdAt),
    updatedAt: serializeTimestamp(data.updatedAt),
    createdBy: typeof data.createdBy === "string" ? data.createdBy : undefined,
    updatedBy: typeof data.updatedBy === "string" ? data.updatedBy : undefined,
  };
}

export function isAdminDbConfigured(): boolean {
  return db !== null;
}

export async function getPublishedSchoolsWithFeeSummary(): Promise<
  PublicSchoolCardData[]
> {
  "use cache";
  cacheLife("hours");
  cacheTag("schools");

  if (!db) return [];

  const firestore = db;
  try {
    const snap = await firestore
      .collection("schools")
      .where("status", "==", "published")
      .orderBy("name")
      .get();

    const cards = await Promise.all(
      snap.docs.map(async (doc) => {
        const school = normalizeSchoolDoc(
          doc.id,
          doc.data() as Record<string, unknown>
        );
        const schoolRef = firestore.collection("schools").doc(school.id);

        let schedules: FeeSchedule[] = [];
        let parentReportCount = 0;

        try {
          const [feeSnap, reportCountSnap] = await Promise.all([
            schoolRef.collection("feeSchedules").get(),
            schoolRef.collection("parentReports").count().get(),
          ]);

          schedules = sortFeeSchedules(
            feeSnap.docs
              .map((feeDoc) =>
                normalizeFeeScheduleDoc(
                  school.id,
                  feeDoc.id,
                  (feeDoc.data() ?? {}) as Record<string, unknown>
                )
              )
              .filter((s) => s.status !== "draft")
          );
          parentReportCount = reportCountSnap.data().count;
        } catch (err) {
          console.warn(
            `[ShalaCheck] Failed to load fee summary for school "${school.id}":`,
            err
          );
        }

        return {
          id: school.id,
          name: school.name,
          slug: school.slug,
          board: school.board,
          medium: school.medium,
          city: school.location.city,
          frcNotApplicable: Boolean(school.frcNotApplicable),
          feeSummary: computeSchoolLatestFrcSummary(schedules),
          hasParentReportedData: hasParentReportedSource(
            schedules,
            parentReportCount
          ),
          scheduleCount: schedules.length,
        };
      })
    );

    return cards;
  } catch (err) {
    console.warn(
      "[ShalaCheck] Failed to fetch published school cards:",
      err
    );
    return [];
  }
}

export async function getPublishedSchools(): Promise<School[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("schools");

  if (!db) return [];

  try {
    const snap = await db
      .collection("schools")
      .where("status", "==", "published")
      .orderBy("name")
      .get();

    return snap.docs.map((d) =>
      normalizeSchoolDoc(d.id, d.data() as Record<string, unknown>)
    );
  } catch (err) {
    console.warn("[ShalaCheck] Failed to fetch published schools:", err);
    return [];
  }
}

export async function getSchoolBySlug(slug: string): Promise<School | null> {
  "use cache";
  cacheLife("hours");
  cacheTag("schools", `school:${slug}`);

  if (!db) return null;

  try {
    const snap = await db
      .collection("schools")
      .where("slug", "==", slug)
      .where("status", "==", "published")
      .limit(1)
      .get();

    if (snap.empty) return null;
    const doc = snap.docs[0];
    return normalizeSchoolDoc(doc.id, doc.data() as Record<string, unknown>);
  } catch (err) {
    console.warn(`[ShalaCheck] Failed to fetch school "${slug}":`, err);
    return null;
  }
}

export async function getPublishedFeeSchedules(
  schoolId: string,
  slug: string
): Promise<FeeSchedule[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("schools", `school:${slug}`);

  if (!db || !isValidFirestoreDocId(schoolId)) return [];

  try {
    const snap = await db
      .collection("schools")
      .doc(schoolId)
      .collection("feeSchedules")
      .get();

    return sortFeeSchedules(
      snap.docs
        .map((doc) =>
          normalizeFeeScheduleDoc(
            schoolId,
            doc.id,
            (doc.data() ?? {}) as Record<string, unknown>
          )
        )
        .filter((schedule) => schedule.status !== "draft")
    );
  } catch (err) {
    console.warn(
      `[ShalaCheck] Failed to fetch public fee schedules for "${schoolId}":`,
      err
    );
    return [];
  }
}

export async function getVerifiedParentReportsForSchool(
  schoolId: string,
  slug: string
): Promise<ParentReportFeeRecord[]> {
  "use cache";
  cacheLife("hours");
  cacheTag("schools", `school:${slug}`);

  if (!db || !isValidFirestoreDocId(schoolId)) return [];

  try {
    const snap = await db
      .collection("schools")
      .doc(schoolId)
      .collection("parentReports")
      .get();

    const records: ParentReportFeeRecord[] = [];
    for (const doc of snap.docs) {
      const parsed = extractParentReportFeeRecord(
        doc.id,
        (doc.data() ?? {}) as Record<string, unknown>
      );
      if (parsed && parsed.receiptVerified) {
        records.push(parsed);
      }
    }
    return records;
  } catch (err) {
    console.warn(
      `[ShalaCheck] Failed to fetch parent reports for "${schoolId}":`,
      err
    );
    return [];
  }
}

export async function getAllSchoolsForAdmin(): Promise<AdminSchoolSummary[]> {
  if (!db) return [];

  const firestore = db;
  try {
    const snap = await firestore.collection("schools").orderBy("name").get();

    const rows = await Promise.all(
      snap.docs.map(async (doc) => {
        const school = normalizeSchoolDoc(
          doc.id,
          doc.data() as Record<string, unknown>
        );
        let feeScheduleCount = 0;
        try {
          const countSnap = await firestore
            .collection("schools")
            .doc(doc.id)
            .collection("feeSchedules")
            .count()
            .get();
          feeScheduleCount = countSnap.data().count;
        } catch {
          feeScheduleCount = 0;
        }

        return {
          ...school,
          feeScheduleCount,
          completeness: evaluateSchoolCompleteness(school, feeScheduleCount),
        };
      })
    );

    return rows;
  } catch (err) {
    console.warn("[ShalaCheck] Failed to fetch admin school list:", err);
    return [];
  }
}

function normalizeFeeScheduleDoc(
  schoolId: string,
  id: string,
  data: Record<string, unknown>
): FeeSchedule {
  const sourceRaw =
    data.source && typeof data.source === "object"
      ? (data.source as Record<string, unknown>)
      : {};

  const standardsRaw = Array.isArray(data.standards) ? data.standards : [];
  const standards: FeeSchedule["standards"] = standardsRaw
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item, idx) => ({
      id: String(item.id ?? `standard-${idx + 1}`),
      name: String(item.name ?? ""),
      baseStandard: String(item.baseStandard ?? item.name ?? ""),
      stream: typeof item.stream === "string" && item.stream.trim() ? item.stream : null,
      order: typeof item.order === "number" ? item.order : idx,
      fees: Array.isArray(item.fees)
        ? item.fees.map((f) => (typeof f === "number" && Number.isFinite(f) ? f : null))
        : [],
    }))
    .sort((a, b) => a.order - b.order);

  const years = Array.isArray(data.years)
    ? data.years.filter((y): y is string => typeof y === "string")
    : [];

  const notes = Array.isArray(data.notes)
    ? data.notes.filter((n): n is string => typeof n === "string")
    : [];

  const dismissedFootnoteSuggestions = Array.isArray(
    data.dismissedFootnoteSuggestions
  )
    ? data.dismissedFootnoteSuggestions.filter(
        (id): id is string => typeof id === "string"
      )
    : [];

  const createdAt = serializeTimestamp(data.createdAt) ?? new Date(0).toISOString();
  const updatedAt = serializeTimestamp(data.updatedAt) ?? createdAt;

  return {
    id,
    schoolId: typeof data.schoolId === "string" ? data.schoolId : schoolId,
    board: (data.board as FeeSchedule["board"]) ?? "Other",
    medium: (data.medium as FeeSchedule["medium"]) ?? "Other",
    stream: typeof data.stream === "string" && data.stream.trim() ? data.stream.trim() : null,
    years,
    standards,
    source: {
      type: (sourceRaw.type as FeeSchedule["source"]["type"]) ?? "FRC",
      url: typeof sourceRaw.url === "string" ? sourceRaw.url : undefined,
      retrievedAt:
        typeof sourceRaw.retrievedAt === "string"
          ? sourceRaw.retrievedAt
          : createdAt,
    },
    status: data.status === "draft" ? "draft" : "published",
    duplicatedFromId:
      typeof data.duplicatedFromId === "string" && data.duplicatedFromId.trim()
        ? data.duplicatedFromId.trim()
        : undefined,
    notes,
    dismissedFootnoteSuggestions,
    createdAt,
    updatedAt,
  };
}

function sortFeeSchedules(schedules: FeeSchedule[]): FeeSchedule[] {
  return [...schedules].sort((a, b) => {
    const byBoard = a.board.localeCompare(b.board);
    if (byBoard !== 0) return byBoard;
    const byMedium = a.medium.localeCompare(b.medium);
    if (byMedium !== 0) return byMedium;
    return (a.stream ?? "").localeCompare(b.stream ?? "");
  });
}

export async function getSchoolByIdForAdmin(schoolId: string): Promise<{
  school: School;
  feeSchedules: FeeSchedule[];
} | null> {
  if (!db || !isValidFirestoreDocId(schoolId)) return null;

  try {
    const schoolRef = db.collection("schools").doc(schoolId);
    const [schoolSnap, feeSnap] = await Promise.all([
      schoolRef.get(),
      schoolRef.collection("feeSchedules").get(),
    ]);

    if (!schoolSnap.exists) return null;

    const school = normalizeSchoolDoc(
      schoolSnap.id,
      (schoolSnap.data() ?? {}) as Record<string, unknown>
    );

    const feeSchedules = sortFeeSchedules(
      feeSnap.docs.map((doc) =>
        normalizeFeeScheduleDoc(
          schoolId,
          doc.id,
          (doc.data() ?? {}) as Record<string, unknown>
        )
      )
    );

    return { school, feeSchedules };
  } catch (err) {
    console.warn(`[ShalaCheck] Failed to load school "${schoolId}":`, err);
    return null;
  }
}

export interface ParentReportRefs {
  byYear: Record<string, string[]>;
  byStandardId: Record<string, string[]>;
}

export function extractParentReportRefs(
  reportDocs: Array<{ id: string; data: Record<string, unknown> }>,
  scheduleId: string
): ParentReportRefs {
  const byYear: Record<string, string[]> = {};
  const byStandardId: Record<string, string[]> = {};

  const pushUnique = (map: Record<string, string[]>, key: string, reportId: string) => {
    if (!key) return;
    const list = map[key] ?? (map[key] = []);
    if (!list.includes(reportId)) list.push(reportId);
  };

  for (const doc of reportDocs) {
    const data = doc.data;
    // If the report explicitly targets another schedule, ignore it
    if (typeof data.scheduleId === "string" && data.scheduleId !== scheduleId) {
      continue;
    }

    if (typeof data.year === "string") pushUnique(byYear, data.year.trim(), doc.id);
    if (typeof data.academicYear === "string") {
      pushUnique(byYear, data.academicYear.trim(), doc.id);
    }
    if (Array.isArray(data.years)) {
      for (const y of data.years) {
        if (typeof y === "string") pushUnique(byYear, y.trim(), doc.id);
      }
    }

    if (typeof data.standardId === "string") {
      pushUnique(byStandardId, data.standardId.trim(), doc.id);
    }
    if (typeof data.standard === "string") {
      pushUnique(byStandardId, data.standard.trim(), doc.id);
    }
    if (Array.isArray(data.standardIds)) {
      for (const s of data.standardIds) {
        if (typeof s === "string") pushUnique(byStandardId, s.trim(), doc.id);
      }
    }
  }

  return { byYear, byStandardId };
}

export function extractScheduleParentReportIds(
  reportDocs: Array<{ id: string; data: Record<string, unknown> }>,
  schedule: Pick<FeeSchedule, "id" | "years" | "standards">
): string[] {
  const yearSet = new Set(schedule.years);
  const stdIdSet = new Set(schedule.standards.map((s) => s.id));
  const matched = new Set<string>();

  for (const doc of reportDocs) {
    const data = doc.data;
    if (typeof data.scheduleId === "string" && data.scheduleId.trim()) {
      if (data.scheduleId.trim() === schedule.id) {
        matched.add(doc.id);
      }
      continue;
    }

    // Legacy reports without explicit scheduleId match by year or standard
    const refsYear =
      (typeof data.year === "string" && yearSet.has(data.year.trim())) ||
      (typeof data.academicYear === "string" &&
        yearSet.has(data.academicYear.trim())) ||
      (Array.isArray(data.years) &&
        data.years.some((y) => typeof y === "string" && yearSet.has(y.trim())));

    const refsStd =
      (typeof data.standardId === "string" &&
        stdIdSet.has(data.standardId.trim())) ||
      (typeof data.standard === "string" &&
        stdIdSet.has(data.standard.trim())) ||
      (Array.isArray(data.standardIds) &&
        data.standardIds.some(
          (s) => typeof s === "string" && stdIdSet.has(s.trim())
        ));

    if (refsYear || refsStd) {
      matched.add(doc.id);
    }
  }

  return Array.from(matched);
}

export async function getParentReportIdsBySchedule(
  schoolId: string,
  schedules: FeeSchedule[]
): Promise<Record<string, string[]>> {
  const map: Record<string, string[]> = {};
  if (!db || !isValidFirestoreDocId(schoolId) || schedules.length === 0) {
    return map;
  }

  try {
    const snap = await db
      .collection("schools")
      .doc(schoolId)
      .collection("parentReports")
      .get();

    const reportDocs = snap.docs.map((doc) => ({
      id: doc.id,
      data: (doc.data() ?? {}) as Record<string, unknown>,
    }));

    for (const schedule of schedules) {
      const ids = extractScheduleParentReportIds(reportDocs, schedule);
      if (ids.length > 0) {
        map[schedule.id] = ids;
      }
    }
    return map;
  } catch (err) {
    console.warn(
      `[ShalaCheck] Failed to load parent reports for "${schoolId}":`,
      err
    );
    return map;
  }
}

export async function getParentReportRefsForSchedule(
  schoolId: string,
  scheduleId: string
): Promise<ParentReportRefs> {
  if (
    !db ||
    !isValidFirestoreDocId(schoolId) ||
    !isValidFirestoreDocId(scheduleId)
  ) {
    return { byYear: {}, byStandardId: {} };
  }

  try {
    const snap = await db
      .collection("schools")
      .doc(schoolId)
      .collection("parentReports")
      .get();

    return extractParentReportRefs(
      snap.docs.map((doc) => ({
        id: doc.id,
        data: (doc.data() ?? {}) as Record<string, unknown>,
      })),
      scheduleId
    );
  } catch (err) {
    console.warn(
      `[ShalaCheck] Failed to inspect parent report refs for "${schoolId}":`,
      err
    );
    return { byYear: {}, byStandardId: {} };
  }
}

export async function getFeeScheduleByIdForAdmin(
  schoolId: string,
  scheduleId: string
): Promise<{ school: School; schedule: FeeSchedule } | null> {
  if (
    !db ||
    !isValidFirestoreDocId(schoolId) ||
    !isValidFirestoreDocId(scheduleId)
  ) {
    return null;
  }

  try {
    const schoolRef = db.collection("schools").doc(schoolId);
    const [schoolSnap, scheduleSnap] = await Promise.all([
      schoolRef.get(),
      schoolRef.collection("feeSchedules").doc(scheduleId).get(),
    ]);

    if (!schoolSnap.exists || !scheduleSnap.exists) return null;

    return {
      school: normalizeSchoolDoc(
        schoolSnap.id,
        (schoolSnap.data() ?? {}) as Record<string, unknown>
      ),
      schedule: normalizeFeeScheduleDoc(
        schoolId,
        scheduleSnap.id,
        (scheduleSnap.data() ?? {}) as Record<string, unknown>
      ),
    };
  } catch (err) {
    console.warn(
      `[ShalaCheck] Failed to load schedule "${scheduleId}" for school "${schoolId}":`,
      err
    );
    return null;
  }
}