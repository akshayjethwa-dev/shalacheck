import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { getSchoolByIdForAdmin, isAdminDbConfigured } from "@/lib/data/schools";
import { getAllReviewsForAdmin } from "@/lib/data/reviews";
import {
  SchoolResponsesManager,
  type SchoolResponseReviewItem,
} from "@/components/admin/school-responses-manager";

export default async function AdminSchoolResponsesPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const dbConfigured = isAdminDbConfigured();

  if (!dbConfigured) {
    return (
      <div className="mx-auto max-w-4xl space-y-4">
        <Link
          href={`/admin/schools/${id}/edit`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to school</span>
        </Link>
        <div className="border border-border bg-card p-6 space-y-1">
          <h1 className="text-lg font-semibold text-foreground">
            Firestore is not connected yet
          </h1>
          <p className="text-sm text-muted-foreground">
            Configure Firebase Admin credentials from{" "}
            <code className="font-mono">.env.example</code> to draft and publish
            school responses.
          </p>
        </div>
      </div>
    );
  }

  const [record, allReviews] = await Promise.all([
    getSchoolByIdForAdmin(id),
    getAllReviewsForAdmin(),
  ]);
  if (!record) notFound();

  // Strictly published reviews only, stripping authorUid before passing to UI.
  const publishedReviews: SchoolResponseReviewItem[] = allReviews
    .filter((r) => r.schoolId === record.school.id && r.status === "verified")
    .map((r) => ({
      id: r.id,
      role: r.role,
      childClassBand: r.childClassBand,
      yearsAtSchool: r.yearsAtSchool,
      wouldRecommend: r.wouldRecommend,
      ratings: r.ratings as Record<string, number | undefined>,
      worksWell: r.worksWell,
      couldBeBetter: r.couldBeBetter,
      submittedAt: r.submittedAt,
      ...(r.schoolResponse ? { schoolResponse: r.schoolResponse } : {}),
      ...(r.schoolRespondedAt
        ? { schoolRespondedAt: r.schoolRespondedAt }
        : {}),
      ...(r.schoolResponderRole
        ? { schoolResponderRole: r.schoolResponderRole }
        : {}),
    }));

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="space-y-2">
        <Link
          href={`/admin/schools/${record.school.id}/edit`}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Back to {record.school.name}</span>
        </Link>
        <div>
          <p className="text-xs font-medium text-muted-foreground">
            {record.school.name} · Claim status: {record.school.claimStatus}
          </p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight text-foreground">
            School Responses to Reviews
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Draft and publish one moderated response per published review.
            Reviewer text and ratings can never be edited, and reviewer identity
            is never shown.
          </p>
        </div>
      </div>

      <SchoolResponsesManager
        school={record.school}
        initialReviews={publishedReviews}
      />
    </div>
  );
}
