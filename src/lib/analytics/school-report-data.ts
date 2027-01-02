import "server-only";
import { db } from "@/lib/firebase/admin";
import { isValidFirestoreDocId } from "@/lib/schemas/school";
import {
  computeSchoolMonthlyReport,
  getMonthBoundsIso,
  type SchoolMonthlyReport,
  type SchoolReportEventInput,
  type SchoolReportReviewInput,
} from "./school-report";

export async function loadSchoolMonthlyReport(
  schoolId: string,
  month: string
): Promise<{
  schoolFound: boolean;
  dbConfigured: boolean;
  report: SchoolMonthlyReport | null;
}> {
  if (!db) {
    return { schoolFound: false, dbConfigured: false, report: null };
  }
  if (!isValidFirestoreDocId(schoolId)) {
    return { schoolFound: false, dbConfigured: true, report: null };
  }

  const schoolSnap = await db.collection("schools").doc(schoolId).get();
  if (!schoolSnap.exists) {
    return { schoolFound: false, dbConfigured: true, report: null };
  }

  const schoolData = (schoolSnap.data() ?? {}) as Record<string, unknown>;
  const schoolName = String(schoolData.name ?? "Unknown school");
  const schoolSlug = String(schoolData.slug ?? schoolId);
  const bounds = getMonthBoundsIso(month);

  const [eventsSnap, reviewsSnap] = await Promise.all([
    db
      .collection("analyticsEvents")
      .where("createdAt", ">=", bounds.fromIso)
      .where("createdAt", "<=", bounds.toIso)
      .limit(10_000)
      .get(),
    db
      .collection("schoolReviews")
      .where("schoolId", "==", schoolId)
      .where("status", "==", "verified")
      .get(),
  ]);

  const events: SchoolReportEventInput[] = eventsSnap.docs.map((doc) => {
    const d = (doc.data() ?? {}) as Record<string, unknown>;
    return {
      name: typeof d.name === "string" ? d.name : "",
      createdAt: typeof d.createdAt === "string" ? d.createdAt : "",
      props:
        d.props && typeof d.props === "object"
          ? (d.props as Record<string, unknown>)
          : undefined,
    };
  });

  // Never extract authorUid, submitterPhoneHash, emails, or free-text quotes.
  const verifiedReviews: SchoolReportReviewInput[] = reviewsSnap.docs.map((doc) => {
    const d = (doc.data() ?? {}) as Record<string, unknown>;
    const ratings =
      d.ratings && typeof d.ratings === "object"
        ? (d.ratings as Record<string, number | undefined>)
        : undefined;
    return {
      role: typeof d.role === "string" ? d.role : "parent",
      wouldRecommend:
        d.wouldRecommend === "yes" || d.wouldRecommend === "no"
          ? d.wouldRecommend
          : undefined,
      ratings,
    };
  });

  return {
    schoolFound: true,
    dbConfigured: true,
    report: computeSchoolMonthlyReport({
      schoolId,
      schoolName,
      schoolSlug,
      month: bounds.month,
      events,
      verifiedReviews,
    }),
  };
}
