"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";

export const SITE_TAGLINE =
  "Real fees. Verified data. Every school in Anand and Vallabh Vidyanagar.";

export const PRIMARY_NAV_ITEMS = [
  { label: "Schools", href: "/#directory", matchPrefix: "/schools" },
  { label: "Compare", href: "/compare", matchPrefix: "/compare" },
  { label: "Fit Finder", href: "/fit", matchPrefix: "/fit" },
  {
    label: "How we verify",
    href: "/how-we-verify",
    matchPrefix: "/how-we-verify",
  },
  {
    label: "Claim your school",
    href: "/claim",
    matchPrefix: "/claim",
  },
] as const;

function isActiveNavItem(pathname: string, href: string, matchPrefix: string) {
  if (href === "/#directory") {
    return pathname === "/" || pathname.startsWith("/schools/");
  }
  return pathname === matchPrefix || pathname.startsWith(`${matchPrefix}/`);
}

export function SiteHeader() {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <header className="sticky top-0 z-30 border-b border-border bg-background/95 backdrop-blur-sm">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-3">
        <div className="min-w-0 flex-1">
          <Link
            href="/"
            className="inline-flex items-baseline gap-2.5 text-foreground transition-opacity hover:opacity-85 whitespace-nowrap shrink-0"
          >
            <span className="font-display text-xl font-semibold tracking-tight">
              ShalaCheck
            </span>
          </Link>
          <p className="mt-0.5 text-xs leading-snug text-muted-foreground sm:text-[13px]">
            {SITE_TAGLINE}
          </p>
        </div>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-6 text-sm lg:flex shrink-0"
        >
          {PRIMARY_NAV_ITEMS.map((item) => {
            const active = isActiveNavItem(
              pathname,
              item.href,
              item.matchPrefix
            );
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? "font-medium text-foreground underline underline-offset-8 decoration-foreground/70"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <span aria-hidden="true" className="h-4 w-px bg-border" />
          <Link
            href="/admin"
            className="text-xs font-medium text-muted-foreground underline-offset-4 transition-colors hover:text-foreground hover:underline whitespace-nowrap shrink-0"
          >
            Admin
          </Link>
        </nav>

        <button
          type="button"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          aria-expanded={mobileOpen}
          onClick={() => setMobileOpen((open) => !open)}
          className="inline-flex h-9 w-9 shrink-0 items-center justify-center border border-border bg-background text-foreground transition-colors hover:bg-muted lg:hidden"
        >
          {mobileOpen ? (
            <X className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Menu className="h-4 w-4" aria-hidden="true" />
          )}
        </button>
      </div>

      {mobileOpen && (
        <nav
          aria-label="Mobile primary"
          className="border-t border-border bg-background px-6 py-4 lg:hidden"
        >
          <ul className="flex flex-col divide-y divide-border text-sm">
            {PRIMARY_NAV_ITEMS.map((item) => {
              const active = isActiveNavItem(
                pathname,
                item.href,
                item.matchPrefix
              );
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`block py-2.5 transition-colors ${
                      active
                        ? "font-medium text-foreground"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {item.label}
                  </Link>
                </li>
              );
            })}
            <li>
              <Link
                href="/admin"
                onClick={() => setMobileOpen(false)}
                className="block py-2.5 text-muted-foreground transition-colors hover:text-foreground"
              >
                Admin Console
              </Link>
            </li>
          </ul>
        </nav>
      )}
    </header>
  );
}
