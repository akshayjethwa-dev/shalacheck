"use client";

import { useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  RotateCcw,
  XCircle,
} from "lucide-react";
import { updateDataFlagStatusAction } from "@/app/admin/actions/flag-actions";
import type { DataFlagRecord, DataFlagStatus } from "@/lib/flags/data-flag";

interface FlagsInboxProps {
  initialFlags: DataFlagRecord[];
}

const FILTERS: Array<{ value: DataFlagStatus | "all"; label: string }> = [
  { value: "open", label: "Open" },
  { value: "resolved", label: "Resolved" },
  { value: "dismissed", label: "Dismissed" },
  { value: "all", label: "All" },
];

export function FlagsInbox({ initialFlags }: FlagsInboxProps) {
  const [flags, setFlags] = useState<DataFlagRecord[]>(initialFlags);
  const [filter, setFilter] = useState<DataFlagStatus | "all">("open");
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const visible =
    filter === "all" ? flags : flags.filter((f) => f.status === filter);

  const openCount = flags.filter((f) => f.status === "open").length;

  async function handleAction(flagId: string, nextStatus: DataFlagStatus) {
    setBusyId(flagId);
    setError(null);
    const resolutionNote = notes[flagId]?.trim() || undefined;

    try {
      const res = await updateDataFlagStatusAction({
        flagId,
        status: nextStatus,
        resolutionNote,
      });
      if (!res.ok || !res.data) {
        setError(res.error ?? "Could not update flag ticket.");
        return;
      }

      setFlags((prev) =>
        prev.map((item) =>
          item.id === flagId
            ? {
                ...item,
                status: nextStatus,
                resolutionNote: resolutionNote ?? item.resolutionNote ?? null,
                resolvedAt: res.data!.resolvedAt,
              }
            : item
        )
      );
    } catch {
      setError("Unexpected error while updating flag ticket.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Filter data flags by status"
          className="flex flex-wrap items-center gap-1.5"
        >
          {FILTERS.map((f) => {
            const count =
              f.value === "all"
                ? flags.length
                : flags.filter((x) => x.status === f.value).length;
            const active = filter === f.value;
            return (
              <button
                key={f.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(f.value)}
                className={`inline-flex h-8 items-center gap-1.5 rounded-md border px-3 text-xs font-medium transition-colors ${
                  active
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                }`}
              >
                <span>{f.label}</span>
                <span className="tabular-nums opacity-75">({count})</span>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-muted-foreground">
          {openCount} open {openCount === 1 ? "ticket" : "tickets"} · Flags
          never alter public data directly.
        </p>
      </div>

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-2.5 text-sm text-destructive"
        >
          {error}
        </div>
      )}

      {visible.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border bg-card px-6 py-12 text-center text-sm text-muted-foreground">
          No {filter === "all" ? "" : filter} data flag tickets found.
        </div>
      ) : (
        <div className="space-y-4">
          {visible.map((flag) => {
            const isBusy = busyId === flag.id;
            const dateLabel = flag.createdAt.slice(0, 10);
            const editFactsHref = `/admin/schools/${flag.schoolId}/facts`;
            const editCbseHref = `/admin/schools/${flag.schoolId}/cbse-disclosure`;
            const editFeesHref = `/admin/schools/${flag.schoolId}/fees`;

            return (
              <article
                key={flag.id}
                className="rounded-lg border border-border bg-card p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border pb-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-sm font-semibold text-foreground">
                        {flag.schoolName || flag.schoolSlug}
                      </h2>
                      <span
                        className={`rounded border px-2 py-0.5 text-[11px] font-medium capitalize ${
                          flag.status === "open"
                            ? "border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-300"
                            : flag.status === "resolved"
                              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                              : "border-border bg-muted text-muted-foreground"
                        }`}
                      >
                        {flag.status}
                      </span>
                      <span className="rounded border border-border bg-muted/40 px-2 py-0.5 font-mono text-[10px] uppercase text-muted-foreground">
                        {flag.section}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      Ticket <span className="font-mono">{flag.id}</span> ·{" "}
                      Submitted {dateLabel}
                      {flag.blockRef ? ` · ${flag.blockRef}` : ""}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {flag.section === "fees" ? (
                      <Link
                        href={editFeesHref}
                        className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2.5 font-medium text-foreground hover:bg-muted"
                      >
                        Update fees
                        <ExternalLink className="size-3" aria-hidden="true" />
                      </Link>
                    ) : (
                      <>
                        <Link
                          href={editFactsHref}
                          className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2.5 font-medium text-foreground hover:bg-muted"
                        >
                          Update facts
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </Link>
                        <Link
                          href={editCbseHref}
                          className="inline-flex h-7 items-center gap-1 rounded border border-border bg-background px-2.5 font-medium text-foreground hover:bg-muted"
                        >
                          CBSE form
                          <ExternalLink className="size-3" aria-hidden="true" />
                        </Link>
                      </>
                    )}
                  </div>
                </div>

                <p className="whitespace-pre-line text-sm leading-relaxed text-foreground">
                  {flag.message}
                </p>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-muted-foreground">
                  {(flag.contact || flag.contactEmail) && (
                    <span>
                      Contact:{" "}
                      <span className="font-medium text-foreground">
                        {flag.contact || flag.contactEmail}
                      </span>
                    </span>
                  )}
                  {flag.evidence && (
                    <a
                      href={`/api/admin/flags/${encodeURIComponent(flag.id)}/evidence`}
                      className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
                    >
                      <Download className="size-3.5" aria-hidden="true" />
                      <span>
                        Download evidence ({flag.evidence.fileName},{" "}
                        {Math.max(1, Math.round(flag.evidence.sizeBytes / 1024))}{" "}
                        KB)
                      </span>
                    </a>
                  )}
                </div>

                {flag.resolutionNote && flag.status !== "open" && (
                  <p className="rounded-md bg-muted/40 px-3 py-2 text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      Resolution note:
                    </span>{" "}
                    {flag.resolutionNote}
                  </p>
                )}

                <div className="flex flex-wrap items-end justify-between gap-3 border-t border-border pt-3">
                  {flag.status === "open" ? (
                    <>
                      <input
                        type="text"
                        value={notes[flag.id] ?? ""}
                        onChange={(e) =>
                          setNotes((prev) => ({
                            ...prev,
                            [flag.id]: e.target.value,
                          }))
                        }
                        placeholder="Optional resolution note (logged to auditLog)"
                        aria-label={`Resolution note for ticket ${flag.id}`}
                        className="h-8 min-w-[240px] flex-1 rounded-md border border-border bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
                      />
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(flag.id, "dismissed")}
                          className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-3 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                        >
                          <XCircle className="size-3.5" aria-hidden="true" />
                          <span>Dismiss</span>
                        </button>
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleAction(flag.id, "resolved")}
                          className="inline-flex h-8 items-center gap-1 rounded-md bg-primary px-3 text-xs font-medium text-primary-foreground hover:bg-primary/90 disabled:opacity-50"
                        >
                          {isBusy ? (
                            <Loader2
                              className="size-3.5 animate-spin"
                              aria-hidden="true"
                            />
                          ) : (
                            <CheckCircle2
                              className="size-3.5"
                              aria-hidden="true"
                            />
                          )}
                          <span>Mark resolved</span>
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex w-full justify-end">
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => handleAction(flag.id, "open")}
                        className="inline-flex h-8 items-center gap-1 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                      >
                        <RotateCcw className="size-3.5" aria-hidden="true" />
                        <span>Reopen ticket</span>
                      </button>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
