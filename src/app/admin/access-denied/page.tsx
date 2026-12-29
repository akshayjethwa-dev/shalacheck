import { Suspense } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { ArrowLeft, ShieldAlert } from "lucide-react";
import { SignOutButton } from "@/components/admin/sign-out-button";
import { getOptionalAdminSession } from "@/lib/auth/verify-admin";

async function DeniedDetails() {
  const reqHeaders = await headers();
  const headerEmail = reqHeaders.get("x-denied-email");
  const sessionState = await getOptionalAdminSession();

  const email =
    headerEmail ||
    (sessionState.status === "forbidden" ? sessionState.email : null) ||
    (sessionState.status === "authenticated"
      ? sessionState.session.email
      : null);

  const isSignedIn =
    Boolean(headerEmail) ||
    sessionState.status === "forbidden" ||
    sessionState.status === "authenticated";

  return (
    <div className="w-full max-w-lg rounded-xl border border-border bg-card p-8">
      <div className="flex items-center gap-3 text-destructive">
        <ShieldAlert className="size-6 shrink-0" aria-hidden="true" />
        <span className="font-mono text-sm font-semibold tabular-nums">
          403
        </span>
      </div>

      <h1 className="mt-4 text-2xl font-semibold tracking-tight text-foreground">
        Access Denied
      </h1>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Your account is authenticated, but it does not currently have the{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
          admin
        </code>{" "}
        role required to open the ShalaCheck admin console.
      </p>

      {email && (
        <div className="mt-5 flex items-center justify-between border-y border-border py-3 text-sm">
          <span className="text-muted-foreground">Signed in as</span>
          <span className="font-medium text-foreground truncate ml-4">
            {email}
          </span>
        </div>
      )}

      <p className="mt-5 text-xs leading-relaxed text-muted-foreground">
        If you believe this is a mistake or your access was recently updated,
        contact a ShalaCheck owner to assign the{" "}
        <code className="font-mono text-foreground">role: &quot;admin&quot;</code>{" "}
        custom claim to your account.
      </p>

      <div className="mt-7 flex flex-wrap items-center gap-3">
        {isSignedIn ? (
          <SignOutButton
            label="Sign out & switch account"
            variant="default"
            size="default"
          />
        ) : (
          <Link
            href="/admin/login"
            className="inline-flex h-8 items-center justify-center rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap shrink-0"
          >
            Go to sign in
          </Link>
        )}

        <Link
          href="/"
          className="inline-flex h-8 items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-sm font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="size-3.5" aria-hidden="true" />
          <span>Public directory</span>
        </Link>
      </div>
    </div>
  );
}

export default function AccessDeniedPage() {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-muted/25 px-6 py-12">
      <Suspense
        fallback={
          <div className="h-72 w-full max-w-lg rounded-xl border border-border bg-card p-8" />
        }
      >
        <DeniedDetails />
      </Suspense>
    </main>
  );
}
