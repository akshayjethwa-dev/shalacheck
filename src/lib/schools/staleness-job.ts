import "server-only";
import { FieldValue } from "firebase-admin/firestore";
import { db } from "@/lib/firebase/admin";
import { evaluateFactFreshness } from "@/lib/schools/freshness";

export interface StalenessScanSummary {
  checkedAt: string;
  factsScanned: number;
  factsMarkedStale: number;
  factsMarkedOutdated: number;
  factsUpdated: number;
  feesScanned: number;
  feesStale: number;
  feesOutdated: number;
}

export interface SchoolReverificationItem {
  schoolId: string;
  schoolName: string;
  schoolSlug: string;
  worstStatus: "stale" | "outdated";
  staleSourceCount: number;
  oldestAgeMonths: number;
  sources: Array<{
    kind: "facts" | "fees";
    label: string;
    status: "stale" | "outdated";
    verifiedLabel: string | null;
    ageMonths: number | null;
  }>;
}

/**
 * Evaluates all schoolFacts and feeSchedules docs for staleness:
 * - > 12 months: status = "stale" ("Stale")
 * - > 18 months: status = "outdated" ("May be outdated")
 * Persists staleness flags on schoolFacts (and feeSchedules) whenever changed
 * and records an auditLog summary.
 */
export async function runStalenessMarkJob(options?: {
  trigger?: "nightly_cron" | "manual_admin";
  actorUid?: string;
  now?: Date;
}): Promise<StalenessScanSummary> {
  const now = options?.now ?? new Date();
  const checkedAt = now.toISOString();

  if (!db) {
    return {
      checkedAt,
      factsScanned: 0,
      factsMarkedStale: 0,
      factsMarkedOutdated: 0,
      factsUpdated: 0,
      feesScanned: 0,
      feesStale: 0,
      feesOutdated: 0,
    };
  }

  const [factsSnap, feesSnap] = await Promise.all([
    db.collection("schoolFacts").get(),
    db.collection("feeSchedules").get(),
  ]);

  let factsMarkedStale = 0;
  let factsMarkedOutdated = 0;
  let factsUpdated = 0;
  let feesStale = 0;
  let feesOutdated = 0;

  let batch = db.batch();
  let batchOps = 0;

  const commitIfNeeded = async (force = false) => {
    if (batchOps === 0) return;
    if (force || batchOps >= 400) {
      await batch.commit();
      batch = db!.batch();
      batchOps = 0;
    }
  };

  for (const doc of factsSnap.docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    const retrievedAt =
      typeof data.retrievedAt === "string" ? data.retrievedAt : "";
    const lastVerifiedAt =
      typeof data.lastVerifiedAt === "string" ? data.lastVerifiedAt : undefined;

    const result = evaluateFactFreshness({
      retrievedAt,
      lastVerifiedAt,
      now,
    });

    if (result.status === "stale") factsMarkedStale++;
    if (result.status === "outdated") factsMarkedOutdated++;

    if (
      data.stalenessStatus !== result.status ||
      data.stalenessLabel !== result.badgeLabel
    ) {
      batch.set(
        doc.ref,
        {
          stalenessStatus: result.status,
          stalenessLabel: result.badgeLabel,
          stalenessCheckedAt: checkedAt,
        },
        { merge: true }
      );
      batchOps++;
      factsUpdated++;
      await commitIfNeeded();
    }
  }

  for (const doc of feesSnap.docs) {
    const data = (doc.data() ?? {}) as Record<string, unknown>;
    const src =
      data.source && typeof data.source === "object"
        ? (data.source as Record<string, unknown>)
        : {};
    const retrievedAt =
      typeof src.retrievedAt === "string" ? src.retrievedAt : "";
    const updatedAt =
      typeof data.updatedAt === "string" ? data.updatedAt : undefined;

    const result = evaluateFactFreshness({
      retrievedAt,
      lastVerifiedAt: updatedAt,
      now,
    });

    if (result.status === "stale") feesStale++;
    if (result.status === "outdated") feesOutdated++;

    if (
      data.stalenessStatus !== result.status ||
      data.stalenessLabel !== result.badgeLabel
    ) {
      batch.set(
        doc.ref,
        {
          stalenessStatus: result.status,
          stalenessLabel: result.badgeLabel,
          stalenessCheckedAt: checkedAt,
        },
        { merge: true }
      );
      batchOps++;
      await commitIfNeeded();
    }
  }

  await commitIfNeeded(true);

  await db.collection("auditLog").add({
    action: "nightly_staleness_scan",
    entityType: "stalenessJob",
    trigger: options?.trigger ?? "nightly_cron",
    actorUid: options?.actorUid ?? "system:nightly_cron",
    factsScanned: factsSnap.size,
    factsMarkedStale,
    factsMarkedOutdated,
    factsUpdated,
    feesScanned: feesSnap.size,
    feesStale,
    feesOutdated,
    createdAt: checkedAt,
    serverCreatedAt: FieldValue.serverTimestamp(),
  });

  return {
    checkedAt,
    factsScanned: factsSnap.size,
    factsMarkedStale,
    factsMarkedOutdated,
    factsUpdated,
    feesScanned: feesSnap.size,
    feesStale,
    feesOutdated,
  };
}

/**
 * Returns schools that have at least one fact record or fee schedule older than
 * 12 months ("stale") or 18 months ("outdated" / "May be outdated"), ordered
 * with outdated schools first.
 */
export async function getSchoolsNeedingReverification(
  now?: Date
): Promise<SchoolReverificationItem[]> {
  if (!db) return [];
  const effectiveNow = now ?? new Date();

  try {
    const [schoolsSnap, factsSnap, feesSnap] = await Promise.all([
      db.collection("schools").get(),
      db.collection("schoolFacts").get(),
      db.collection("feeSchedules").get(),
    ]);

    const schoolMeta = new Map<string, { name: string; slug: string }>();
    for (const doc of schoolsSnap.docs) {
      const d = (doc.data() ?? {}) as Record<string, unknown>;
      schoolMeta.set(doc.id, {
        name: typeof d.name === "string" ? d.name : doc.id,
        slug: typeof d.slug === "string" ? d.slug : "",
      });
    }

    const bySchool = new Map<string, SchoolReverificationItem>();

    const addSource = (
      schoolId: string,
      entry: SchoolReverificationItem["sources"][number]
    ) => {
      const meta = schoolMeta.get(schoolId);
      if (!meta) return;
      const existing = bySchool.get(schoolId) ?? {
        schoolId,
        schoolName: meta.name,
        schoolSlug: meta.slug,
        worstStatus: entry.status,
        staleSourceCount: 0,
        oldestAgeMonths: 0,
        sources: [],
      };
      existing.sources.push(entry);
      existing.staleSourceCount += 1;
      if (entry.status === "outdated") {
        existing.worstStatus = "outdated";
      }
      if ((entry.ageMonths ?? 0) > existing.oldestAgeMonths) {
        existing.oldestAgeMonths = entry.ageMonths ?? 0;
      }
      bySchool.set(schoolId, existing);
    };

    for (const doc of factsSnap.docs) {
      const d = (doc.data() ?? {}) as Record<string, unknown>;
      const schoolId = typeof d.schoolId === "string" ? d.schoolId : "";
      if (!schoolId) continue;
      const res = evaluateFactFreshness({
        retrievedAt: typeof d.retrievedAt === "string" ? d.retrievedAt : "",
        lastVerifiedAt:
          typeof d.lastVerifiedAt === "string" ? d.lastVerifiedAt : undefined,
        now: effectiveNow,
      });
      if (res.status === "fresh") continue;
      const src = typeof d.source === "string" ? d.source : "Facts";
      const yr = typeof d.academicYear === "string" ? d.academicYear : "";
      addSource(schoolId, {
        kind: "facts",
        label: yr ? `${src} (${yr})` : src,
        status: res.status,
        verifiedLabel: res.verifiedLabel,
        ageMonths: res.ageMonths,
      });
    }

    for (const doc of feesSnap.docs) {
      const d = (doc.data() ?? {}) as Record<string, unknown>;
      const schoolId = typeof d.schoolId === "string" ? d.schoolId : "";
      if (!schoolId) continue;
      const srcObj =
        d.source && typeof d.source === "object"
          ? (d.source as Record<string, unknown>)
          : {};
      const res = evaluateFactFreshness({
        retrievedAt:
          typeof srcObj.retrievedAt === "string" ? srcObj.retrievedAt : "",
        lastVerifiedAt: typeof d.updatedAt === "string" ? d.updatedAt : undefined,
        now: effectiveNow,
      });
      if (res.status === "fresh") continue;
      const board = typeof d.board === "string" ? d.board : "";
      const type = typeof srcObj.type === "string" ? srcObj.type : "Fees";
      addSource(schoolId, {
        kind: "fees",
        label: board ? `${board} fees (${type})` : `Fees (${type})`,
        status: res.status,
        verifiedLabel: res.verifiedLabel,
        ageMonths: res.ageMonths,
      });
    }

    return Array.from(bySchool.values()).sort((a, b) => {
      if (a.worstStatus !== b.worstStatus) {
        return a.worstStatus === "outdated" ? -1 : 1;
      }
      if (b.oldestAgeMonths !== a.oldestAgeMonths) {
        return b.oldestAgeMonths - a.oldestAgeMonths;
      }
      return a.schoolName.localeCompare(b.schoolName);
    });
  } catch (err) {
    console.warn(
      "[ShalaCheck] Failed to compute schools needing re-verification:",
      err
    );
    return [];
  }
}
