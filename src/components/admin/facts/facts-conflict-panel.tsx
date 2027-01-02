"use client";

import { useState } from "react";
import { AlertTriangle, RefreshCw, X } from "lucide-react";
import type { UpsertSchoolFactsConflict } from "@/app/admin/actions/school-facts-actions";
import { FACT_SOURCE_LABELS } from "@/lib/schemas/school-facts";

export type ConflictFieldChoice = "server" | "local";

interface FactsConflictPanelProps {
  conflict: UpsertSchoolFactsConflict;
  busy: boolean;
  onLoadServer: () => void;
  onResolveWithChoices: (choices: Record<string, ConflictFieldChoice>) => void;
  onForceOverwrite: () => void;
  onDismiss: () => void;
}

export function FactsConflictPanel({
  conflict,
  busy,
  onLoadServer,
  onResolveWithChoices,
  onForceOverwrite,
  onDismiss,
}: FactsConflictPanelProps) {
  const [choices, setChoices] = useState<Record<string, ConflictFieldChoice>>(
    () =>
      Object.fromEntries(conflict.diffs.map((d) => [d.key, "local"]))
  );

  const setChoice = (key: string, choice: ConflictFieldChoice) => {
    setChoices((prev) => ({ ...prev, [key]: choice }));
  };

  return (
    <section
      role="alert"
      className="rounded-lg border-2 border-amber-400 bg-amber-50 p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 text-sm font-semibold text-amber-950">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Concurrent edit conflict detected</span>
          </h3>
          <p className="text-xs text-amber-900">
            Another session saved{" "}
            <span className="font-mono font-medium">
              {FACT_SOURCE_LABELS[conflict.serverRecord.source]} ·{" "}
              {conflict.serverRecord.academicYear} (v
              {conflict.serverRecord.version ?? 1})
            </span>{" "}
            at{" "}
            <span className="font-mono">
              {conflict.serverRecord.updatedAt.slice(0, 19)}Z
            </span>
            . Choose which value to keep for each field before saving again.
          </p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss conflict panel"
          className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-amber-300 bg-background text-amber-900 hover:bg-amber-100"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      {conflict.diffs.length === 0 ? (
        <p className="text-xs text-amber-900">
          No field values differ — only the record timestamp changed. Reload the
          latest server state or save to refresh your version.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-md border border-amber-300 bg-background">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-amber-200 bg-amber-100/60 font-mono text-[10px] uppercase tracking-wider text-amber-950">
              <tr>
                <th className="px-3 py-2">Field</th>
                <th className="px-3 py-2">Latest server</th>
                <th className="px-3 py-2">Your changes</th>
                <th className="px-3 py-2">Keep</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {conflict.diffs.map((diff) => {
                const picked = choices[diff.key] ?? "local";
                return (
                  <tr key={diff.key}>
                    <td className="px-3 py-2 font-medium text-foreground">
                      {diff.label}
                    </td>
                    <td className="px-3 py-2 font-mono text-muted-foreground">
                      {diff.serverValue}
                    </td>
                    <td className="px-3 py-2 font-mono text-foreground">
                      {diff.localValue}
                    </td>
                    <td className="px-3 py-2">
                      <div className="inline-flex rounded-md border border-border bg-muted/30 p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setChoice(diff.key, "server")}
                          className={`rounded px-2 py-0.5 font-medium transition-colors ${
                            picked === "server"
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Server
                        </button>
                        <button
                          type="button"
                          onClick={() => setChoice(diff.key, "local")}
                          className={`rounded px-2 py-0.5 font-medium transition-colors ${
                            picked === "local"
                              ? "bg-foreground text-background"
                              : "text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          Mine
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => onResolveWithChoices(choices)}
          className="inline-flex h-8 items-center gap-1.5 rounded-md bg-foreground px-3 text-xs font-medium text-background hover:opacity-90 disabled:opacity-50"
        >
          Apply choices &amp; save
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onLoadServer}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
        >
          <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
          Load latest server version
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={onForceOverwrite}
          className="inline-flex h-8 items-center rounded-md border border-amber-400 bg-amber-100 px-3 text-xs font-medium text-amber-950 hover:bg-amber-200 disabled:opacity-50"
        >
          Overwrite with all my edits
        </button>
      </div>
    </section>
  );
}
