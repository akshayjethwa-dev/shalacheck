"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

interface TrackedClaimLinkProps {
  href: string;
  schoolSlug?: string;
  source:
    | "profile_banner"
    | "fees_empty"
    | "facts_empty"
    | "header"
    | "footer"
    | "directory";
  className?: string;
  children: ReactNode;
}

export function TrackedClaimLink({
  href,
  schoolSlug,
  source,
  className,
  children,
}: TrackedClaimLinkProps) {
  return (
    <Link
      href={href}
      className={className}
      onClick={() =>
        trackAnalyticsEvent(
          "claim_click",
          {
            ...(schoolSlug ? { schoolSlug } : {}),
            source,
          },
          { dedupeKey: `claim:${source}:${schoolSlug ?? "global"}` }
        )
      }
    >
      {children}
    </Link>
  );
}
