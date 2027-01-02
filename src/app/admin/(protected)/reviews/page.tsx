// src/app/admin/(protected)/reviews/page.tsx
import {
  getAllReviewsForAdmin,
  getModerationAlertsForAdmin,
  getModerationTicketsForAdmin,
} from "@/lib/data/reviews";
import { isAdminDbConfigured } from "@/lib/data/schools";
import { ReviewsModerationQueue } from "@/components/admin/reviews-moderation-queue";

export default async function AdminReviewsPage() {
  const dbConfigured = isAdminDbConfigured();
  const [reviews, alerts, tickets] = dbConfigured
    ? await Promise.all([
        getAllReviewsForAdmin(),
        getModerationAlertsForAdmin(),
        getModerationTicketsForAdmin(),
      ])
    : [[], [], []];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-1 border-b border-border pb-4">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Review Moderation Queue
        </h1>
        <p className="text-sm text-muted-foreground">
          Inspect pending and flagged parent reviews, coordinated campaign
          alerts, and school-flagged moderation tickets. Publish approved
          reviews, post verified school responses, request clarification, or
          reject with a reason category. Every decision writes an entry to the
          audit log.
        </p>
      </header>

      {!dbConfigured ? (
        <div className="rounded-lg border border-border bg-card p-6 space-y-1">
          <h2 className="text-sm font-semibold text-foreground">
            Firestore is not connected yet
          </h2>
          <p className="text-sm text-muted-foreground">
            Configure Firebase Admin credentials from{" "}
            <code className="font-mono">.env.example</code> to moderate
            submitted school reviews.
          </p>
        </div>
      ) : (
        <ReviewsModerationQueue
          initialReviews={reviews}
          initialAlerts={alerts}
          initialTickets={tickets}
        />
      )}
    </div>
  );
}
