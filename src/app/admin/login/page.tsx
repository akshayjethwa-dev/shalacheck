import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowLeft, ShieldCheck } from "lucide-react";
import { LoginForm } from "@/components/admin/login-form";
import { SignOutButton } from "@/components/admin/sign-out-button";
import { sanitizeAdminRedirect } from "@/lib/auth/constants";
import { getOptionalAdminSession } from "@/lib/auth/verify-admin";

type SearchParams = Promise<{
  next?: string | string[];
  reason?: string | string[];
}>;

function getSingleParam(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function getNoticeMessage(reason: string | undefined): string | null {
  switch (reason) {
    case "session_expired":
      return "Your session has expired or was revoked. Please sign in again.";
    case "config_missing":
      return "Server authentication credentials are not configured yet.";
    default:
      return null;
  }
}

async function LoginContent({ searchParams }: { searchParams: SearchParams }) {
  const params = await searchParams;
  const nextPath = sanitizeAdminRedirect(getSingleParam(params.next));
  const reason = getSingleParam(params.reason);
  const sessionState = await getOptionalAdminSession();

  if (sessionState.status === "authenticated") {
    redirect(nextPath);
  }

  return (
    <div className="flex w-full flex-col items-center">
      {sessionState.status === "forbidden" && (
        <div className="mb-6 w-full max-w-[400px] rounded-lg border border-border bg-muted/60 p-4 text-sm">
          <p className="font-medium text-foreground">
            Signed in without admin access
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {sessionState.email ? `${sessionState.email} ` : "Your current account "}
            does not have the required administrator role. Sign out below or
            sign in with an authorized account.
          </p>
          <div className="mt-3 flex items-center gap-3">
            <SignOutButton label="Sign out" variant="outline" size="sm" />
            <Link
              href="/admin/access-denied"
              className="text-xs font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground whitespace-nowrap shrink-0"
            >
              View details
            </Link>
          </div>
        </div>
      )}

      <LoginForm
        nextPath={nextPath}
        initialNotice={getNoticeMessage(reason)}
        serverConfigured={sessionState.status !== "unconfigured"}
      />
    </div>
  );
}

export default function AdminLoginPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <div className="grid min-h-screen w-full grid-cols-1 lg:grid-cols-2">
      <aside className="hidden flex-col justify-between border-r border-border bg-muted/35 p-10 lg:flex">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="text-base font-semibold tracking-tight text-foreground whitespace-nowrap shrink-0"
          >
            ShalaCheck
          </Link>
          <span className="text-xs text-muted-foreground">Admin Gate</span>
        </div>

        <div className="max-w-md space-y-6">
          <h2 className="text-3xl font-semibold tracking-tight text-foreground text-balance leading-tight">
            Verified school data starts with accountable access.
          </h2>
          <p className="text-sm leading-relaxed text-muted-foreground">
            Every publishing action, fee verification, and disclosure update is
            attributed to an authenticated administrator account and checked
            against live role claims on every request.
          </p>

          <dl className="divide-y divide-border border-t border-b border-border text-sm">
            <div className="flex items-center justify-between py-3">
              <dt className="text-muted-foreground">Authentication</dt>
              <dd className="font-medium text-foreground">
                Firebase Email &amp; Password
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-muted-foreground">Session boundary</dt>
              <dd className="font-medium text-foreground">
                HttpOnly server session cookie
              </dd>
            </div>
            <div className="flex items-center justify-between py-3">
              <dt className="text-muted-foreground">Role enforcement</dt>
              <dd className="font-medium text-foreground">
                Live custom claim check per request
              </dd>
            </div>
          </dl>
        </div>

        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
          <span>Protected area · Authorized administrators only</span>
        </div>
      </aside>

      <main className="flex flex-col justify-between bg-background px-6 py-8 sm:px-10 lg:px-16">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            <span>Back to ShalaCheck</span>
          </Link>
          <span className="text-xs text-muted-foreground lg:hidden">
            Admin Console
          </span>
        </div>

        <div className="my-auto flex w-full items-center justify-center py-12">
          <Suspense
            fallback={
              <div className="w-full max-w-[400px] space-y-4">
                <div className="h-4 w-32 rounded bg-muted" />
                <div className="h-8 w-64 rounded bg-muted" />
                <div className="h-10 w-full rounded-lg bg-muted" />
                <div className="h-10 w-full rounded-lg bg-muted" />
                <div className="h-10 w-full rounded-lg bg-muted" />
              </div>
            }
          >
            <LoginContent searchParams={searchParams} />
          </Suspense>
        </div>

        <footer className="text-xs text-muted-foreground">
          ShalaCheck · School Fee Transparency
        </footer>
      </main>
    </div>
  );
}
