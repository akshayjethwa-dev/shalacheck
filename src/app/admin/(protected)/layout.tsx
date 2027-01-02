// src/app/admin/(protected)/layout.tsx
import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { io } from "next/cache";
import { BarChart3, ExternalLink, Flag, LayoutDashboard, Upload } from "lucide-react";
import { SignOutButton } from "@/components/admin/sign-out-button";
import {
  AuthConfigError,
  ForbiddenError,
} from "@/lib/auth/constants";
import { verifyAdminSession } from "@/lib/auth/verify-admin";

async function ProtectedAdminGate({
  children,
}: {
  children: React.ReactNode;
}) {
  // Register a dynamic I/O signal before the session verification.
  // verifySessionCookie(..., true) reads Date.now() internally for
  // revocation checking, which Next.js 16 Cache Components forbids
  // during prerendering. `await io()` forces this component to
  // suspend and resolve at request time inside the parent Suspense
  // boundary, so the layout shell can still prerender.
  await io();

  let session;
  try {
    session = await verifyAdminSession();
  } catch (err) {
    if (err instanceof ForbiddenError) {
      redirect("/admin/access-denied");
    }
    if (err instanceof AuthConfigError) {
      redirect("/admin/login?reason=config_missing");
    }
    redirect("/admin/login");
  }

  return (
    <div className="flex min-h-screen w-full flex-col md:flex-row">
      <aside className="flex w-full flex-col justify-between border-b border-border bg-muted/25 p-5 md:w-60 md:shrink-0 md:border-r md:border-b-0">
        <div>
          <div className="flex items-center justify-between md:block">
            <Link
              href="/admin"
              className="text-base font-semibold tracking-tight text-foreground whitespace-nowrap shrink-0"
            >
              ShalaCheck
            </Link>
            <p className="text-xs text-muted-foreground md:mt-0.5">
              Admin Console
            </p>
          </div>

          <nav
            aria-label="Admin navigation"
            className="mt-6 flex flex-row gap-1 md:flex-col"
          >
            <Link
              href="/admin"
              className="inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-foreground whitespace-nowrap shrink-0"
            >
              <LayoutDashboard className="size-4 shrink-0" aria-hidden="true" />
              <span>Overview</span>
            </Link>
            <Link
              href="/admin/facts-import"
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0"
            >
              <Upload className="size-4 shrink-0" aria-hidden="true" />
              <span>UDISE+ Import</span>
            </Link>
            <Link
              href="/admin/metrics"
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0"
            >
              <BarChart3 className="size-4 shrink-0" aria-hidden="true" />
              <span>Metrics</span>
            </Link>
            <Link
              href="/admin/flags"
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0"
            >
              <Flag className="size-4 shrink-0" aria-hidden="true" />
              <span>Data Flags</span>
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0"
            >
              <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
              <span>Public Directory</span>
            </Link>
          </nav>
        </div>

        <div className="mt-6 hidden border-t border-border pt-4 md:block">
          <p className="truncate text-xs font-medium text-foreground">
            {session.displayName || session.email || "Administrator"}
          </p>
          {session.displayName && session.email && (
            <p className="truncate text-xs text-muted-foreground">
              {session.email}
            </p>
          )}
          <p className="mt-1 text-xs text-muted-foreground">Role · admin</p>
          <div className="mt-3">
            <SignOutButton label="Sign out" variant="outline" size="sm" className="w-full" />
          </div>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex items-center justify-between gap-4 border-b border-border bg-background px-6 py-3.5">
          <div className="flex items-center gap-2 text-sm text-muted-foreground min-w-0">
            <span className="truncate">ShalaCheck</span>
            <span aria-hidden="true">/</span>
            <span className="font-medium text-foreground whitespace-nowrap">
              Admin
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0 md:hidden">
            <SignOutButton label="Sign out" variant="outline" size="sm" />
          </div>

          <div className="hidden items-center gap-4 text-sm text-muted-foreground md:flex shrink-0">
            <span className="max-w-[240px] truncate">
              {session.email ?? "Administrator"}
            </span>
            <SignOutButton label="Sign out" variant="outline" size="sm" />
          </div>
        </header>

        <main className="flex-1 bg-background p-6 lg:p-8">{children}</main>
      </div>
    </div>
  );
}

export default function ProtectedAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-background text-sm text-muted-foreground">
          Verifying administrator session...
        </div>
      }
    >
      <ProtectedAdminGate>{children}</ProtectedAdminGate>
    </Suspense>
  );
}