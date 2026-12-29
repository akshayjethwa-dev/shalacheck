// src/app/admin/(protected)/claims/page.tsx
import { getAllClaimsForAdmin } from "@/lib/data/claims";
import { isAdminDbConfigured } from "@/lib/data/schools";
import { ClaimsInbox } from "@/components/admin/claims-inbox";

export default async function AdminClaimsPage() {
  const dbConfigured = isAdminDbConfigured();
  const claims = dbConfigured ? await getAllClaimsForAdmin() : [];

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="space-y-1 border-b border-border pb-4">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">
          Claims Inbox
        </h1>
        <p className="text-sm text-muted-foreground">
          Review school right-of-reply ownership claims. Approving sets the
          school to <span className="font-medium text-foreground">claimed</span>{" "}
          and allows uploading a separate{" "}
          <span className="font-mono text-xs text-foreground">
            SchoolSubmitted
          </span>{" "}
          fee circular alongside any FRC order.
        </p>
      </header>

      {!dbConfigured ? (
        <div className="rounded-lg border border-border bg-card p-6 space-y-1">
          <h2 className="text-sm font-semibold text-foreground">
            Firestore is not connected yet
          </h2>
          <p className="text-sm text-muted-foreground">
            Configure Firebase Admin credentials from{" "}
            <code className="font-mono">.env.example</code> to review and
            process school claims.
          </p>
        </div>
      ) : (
        <ClaimsInbox initialClaims={claims} />
      )}
    </div>
  );
}
