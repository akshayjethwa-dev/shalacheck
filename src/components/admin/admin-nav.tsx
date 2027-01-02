"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ExternalLink,
  LayoutDashboard,
  MessageSquareWarning,
  School,
  ShieldCheck,
} from "lucide-react";

export function AdminNav() {
  const pathname = usePathname();

  const isOverview = pathname === "/admin";
  const isSchools = pathname.startsWith("/admin/schools");
  const isClaims = pathname.startsWith("/admin/claims");
  const isReviews = pathname.startsWith("/admin/reviews");

  const linkClass = (active: boolean) =>
    active
      ? "inline-flex items-center gap-2 rounded-lg bg-accent px-3 py-2 text-sm font-medium text-foreground whitespace-nowrap shrink-0 transition-colors"
      : "inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted-foreground transition-colors hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0";

  return (
    <nav
      aria-label="Admin navigation"
      className="mt-6 flex flex-row gap-1 overflow-x-auto md:flex-col md:overflow-visible"
    >
      <Link href="/admin" className={linkClass(isOverview)}>
        <LayoutDashboard className="size-4 shrink-0" aria-hidden="true" />
        <span>Overview</span>
      </Link>
      <Link href="/admin/schools" className={linkClass(isSchools)}>
        <School className="size-4 shrink-0" aria-hidden="true" />
        <span>Schools</span>
      </Link>
      <Link href="/admin/claims" className={linkClass(isClaims)}>
        <ShieldCheck className="size-4 shrink-0" aria-hidden="true" />
        <span>Claims</span>
      </Link>
      <Link href="/admin/reviews" className={linkClass(isReviews)}>
        <MessageSquareWarning className="size-4 shrink-0" aria-hidden="true" />
        <span>Reviews</span>
      </Link>
      <Link href="/" className={linkClass(false)}>
        <ExternalLink className="size-4 shrink-0" aria-hidden="true" />
        <span>Public Directory</span>
      </Link>
    </nav>
  );
}
