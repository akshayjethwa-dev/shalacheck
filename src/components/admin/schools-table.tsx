"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Pencil,
  Plus,
  Search,
  X,
} from "lucide-react";
import { BOARD_OPTIONS, STATUS_OPTIONS } from "@/lib/schemas/school";
import type { AdminSchoolSummary } from "@/types";
import { FactCompletenessCell } from "./fact-completeness-cell";

interface SchoolsTableProps {
  schools: AdminSchoolSummary[];
  dbConfigured: boolean;
}

const STATUS_STYLES: Record<AdminSchoolSummary["status"], string> = {
  published:
    "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300",
  draft:
    "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/60 dark:bg-amber-950/50 dark:text-amber-300",
  archived:
    "border-border bg-muted text-muted-foreground",
};

const CLAIM_STYLES: Record<AdminSchoolSummary["claimStatus"], string> = {
  verified: "text-emerald-700 dark:text-emerald-400 font-medium",
  claimed: "text-foreground font-medium",
  unclaimed: "text-muted-foreground",
};

export function SchoolsTable({ schools, dbConfigured }: SchoolsTableProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [boardFilter, setBoardFilter] = useState<string>("all");
  const [cityFilter, setCityFilter] = useState<string>("all");
  const [factsFilter, setFactsFilter] = useState<string>("all");

  const cities = useMemo(() => {
    const unique = new Set<string>();
    for (const school of schools) {
      if (school.location?.city?.trim()) {
        unique.add(school.location.city.trim());
      }
    }
    return Array.from(unique).sort((a, b) => a.localeCompare(b));
  }, [schools]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return schools.filter((school) => {
      if (statusFilter !== "all" && school.status !== statusFilter) {
        return false;
      }
      if (boardFilter !== "all" && school.board !== boardFilter) {
        return false;
      }
      if (
        cityFilter !== "all" &&
        school.location?.city?.trim() !== cityFilter
      ) {
        return false;
      }
      if (factsFilter === "low" && !school.factCompleteness.isLow) {
        return false;
      }
      if (
        factsFilter === "incomplete" &&
        school.factCompleteness.percentage === 100
      ) {
        return false;
      }
      if (q && !school.name.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [schools, searchQuery, statusFilter, boardFilter, cityFilter, factsFilter]);

  const hasActiveFilters =
    searchQuery.trim() !== "" ||
    statusFilter !== "all" ||
    boardFilter !== "all" ||
    cityFilter !== "all" ||
    factsFilter !== "all";

  function clearFilters() {
    setSearchQuery("");
    setStatusFilter("all");
    setBoardFilter("all");
    setCityFilter("all");
    setFactsFilter("all");
  }

  return (
    <div className="space-y-4">
      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 rounded-lg border border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="relative flex-1 lg:max-w-sm">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by school name..."
            aria-label="Search schools by name"
            className="h-9 w-full rounded-lg border border-input bg-background pr-3 pl-9 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            aria-label="Filter by status"
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <option value="all">All statuses</option>
            {STATUS_OPTIONS.map((status) => (
              <option key={status} value={status}>
                {status.charAt(0).toUpperCase() + status.slice(1)}
              </option>
            ))}
          </select>

          <select
            value={boardFilter}
            onChange={(e) => setBoardFilter(e.target.value)}
            aria-label="Filter by board"
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <option value="all">All boards</option>
            {BOARD_OPTIONS.map((board) => (
              <option key={board} value={board}>
                {board}
              </option>
            ))}
          </select>

          <select
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            aria-label="Filter by city"
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <option value="all">All cities</option>
            {cities.map((city) => (
              <option key={city} value={city}>
                {city}
              </option>
            ))}
          </select>

          <select
            value={factsFilter}
            onChange={(e) => setFactsFilter(e.target.value)}
            aria-label="Filter by facts completeness"
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
          >
            <option value="all">All facts scores</option>
            <option value="low">Low facts (&lt; 40%)</option>
            <option value="incomplete">Incomplete facts (&lt; 100%)</option>
          </select>

          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex h-9 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0 cursor-pointer"
            >
              <X className="size-3.5" aria-hidden="true" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Results Summary */}
      <div className="flex items-center justify-between text-xs text-muted-foreground px-0.5">
        <span className="tabular-nums">
          Showing {filtered.length} of {schools.length} school
          {schools.length === 1 ? "" : "s"}
        </span>
      </div>

      {/* Data Table */}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {!dbConfigured ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-foreground">
              Firestore is not connected yet
            </p>
            <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-muted-foreground">
              Configure the Firebase Admin environment variables from{" "}
              <code className="rounded bg-muted px-1 py-0.5 font-mono text-foreground">
                .env.example
              </code>{" "}
              to load, create, and publish school records.
            </p>
          </div>
        ) : schools.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-foreground">
              No schools created yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Start by adding your first draft school record.
            </p>
            <Link
              href="/admin/schools/new"
              className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap shrink-0"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>Add school</span>
            </Link>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm font-medium text-foreground">
              No schools match your filters
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Try adjusting your search query or clearing active filters.
            </p>
            <button
              type="button"
              onClick={clearFilters}
              className="mt-4 inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted cursor-pointer"
            >
              Clear filters
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border bg-muted/35 text-xs font-medium text-muted-foreground">
                <tr>
                  <th className="px-5 py-3">School</th>
                  <th className="px-4 py-3">Board</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Claim status</th>
                  <th className="px-4 py-3">Profile</th>
                  <th className="px-4 py-3">Facts</th>
                  <th className="px-5 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((school) => (
                  <tr
                    key={school.id}
                    className="transition-colors hover:bg-muted/20"
                  >
                    <td className="px-5 py-3.5 min-w-[220px]">
                      <Link
                        href={`/admin/schools/${school.id}/edit`}
                        className="font-medium text-foreground hover:underline underline-offset-4"
                      >
                        {school.name}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-muted-foreground">
                        <span>{school.location?.city || "—"}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono truncate max-w-[200px]">
                          {school.slug}
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 text-muted-foreground whitespace-nowrap">
                      {school.board}
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span
                        className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium capitalize ${STATUS_STYLES[school.status]}`}
                      >
                        {school.status}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <span
                        className={`text-xs capitalize ${CLAIM_STYLES[school.claimStatus]}`}
                      >
                        {school.claimStatus}
                      </span>
                    </td>

                    <td className="px-4 py-3.5 min-w-[160px]">
                      <div className="flex items-center gap-2.5">
                        <div
                          className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"
                          aria-hidden="true"
                        >
                          <div
                            className={`h-full rounded-full transition-all ${
                              school.completeness.canPublish
                                ? "bg-emerald-600 dark:bg-emerald-500"
                                : "bg-foreground/70"
                            }`}
                            style={{
                              width: `${school.completeness.percentage}%`,
                            }}
                          />
                        </div>
                        <span className="text-xs font-medium text-foreground tabular-nums">
                          {school.completeness.percentage}%
                        </span>
                      </div>
                    </td>

                    <td className="px-4 py-3.5 min-w-[160px]">
                      <FactCompletenessCell
                        schoolId={school.id}
                        factCompleteness={school.factCompleteness}
                      />
                    </td>

                    <td className="px-5 py-3.5 text-right whitespace-nowrap">
                      <div className="inline-flex items-center justify-end gap-1.5">
                        {school.status === "published" && (
                          <Link
                            href={`/schools/${school.slug}`}
                            aria-label={`View public page for ${school.name}`}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0"
                          >
                            <ExternalLink
                              className="size-3.5"
                              aria-hidden="true"
                            />
                            <span className="hidden sm:inline">View</span>
                          </Link>
                        )}
                        <Link
                          href={`/admin/schools/${school.id}/facts`}
                          className="inline-flex h-7 items-center rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
                        >
                          Facts
                        </Link>
                        <Link
                          href={`/admin/schools/${school.id}/edit`}
                          className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          <span>Edit</span>
                        </Link>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
