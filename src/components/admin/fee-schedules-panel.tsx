"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  FileSpreadsheet,
  Loader2,
  Plus,
  Table2,
  Trash2,
} from "lucide-react";
import { deleteFeeSchedule } from "@/app/admin/actions/school-actions";
import {
  FEE_SOURCE_TYPE_LABELS,
  formatScheduleLabel,
} from "@/lib/schemas/fee-schedule";
import type { FeeSchedule } from "@/types";

interface FeeSchedulesPanelProps {
  schoolId: string;
  initialSchedules: FeeSchedule[];
  disabled?: boolean;
  onCountChange?: (count: number) => void;
}

function summarizeYears(years: string[]): string {
  if (years.length === 0) return "Years pending CSV import";
  if (years.length === 1) return years[0]!;
  return `${years[0]} to ${years[years.length - 1]} (${years.length} yrs)`;
}

export function FeeSchedulesPanel({
  schoolId,
  initialSchedules,
  disabled = false,
  onCountChange,
}: FeeSchedulesPanelProps) {
  const router = useRouter();
  const [schedules, setSchedules] = useState<FeeSchedule[]>(initialSchedules);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  async function handleDelete(scheduleId: string) {
    setError(null);
    setDeletingId(scheduleId);
    try {
      const res = await deleteFeeSchedule(schoolId, scheduleId);
      if (!res.ok) {
        setError(res.error ?? "Could not remove fee schedule.");
        return;
      }
      const nextSchedules = schedules.filter((item) => item.id !== scheduleId);
      setSchedules(nextSchedules);
      onCountChange?.(nextSchedules.length);
      router.refresh();
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="rounded-lg border border-border bg-card">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3.5">
        <div>
          <h2 className="text-sm font-semibold text-foreground">
            Fee Schedules
          </h2>
          <p className="text-xs text-muted-foreground">
            One schedule per board, medium, and optional stream combination.
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href={`/admin/schools/${schoolId}/fees`}
            className="inline-flex h-8 items-center rounded-lg border border-border bg-background px-3 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0"
          >
            Manage all
          </Link>
          <Link
            href={`/admin/schools/${schoolId}/fees/new`}
            aria-disabled={disabled}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0 ${
              disabled ? "pointer-events-none opacity-50" : ""
            }`}
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>New schedule</span>
          </Link>
        </div>
      </div>

      <div className="space-y-4 p-5">
        {error && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-xs text-destructive"
          >
            <AlertCircle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
            <span>{error}</span>
          </div>
        )}

        {schedules.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center">
            <p className="text-sm font-medium text-foreground">
              No fee schedules yet
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Define a schedule identity first (board, medium, optional stream,
              and academic years).
            </p>
            <Link
              href={`/admin/schools/${schoolId}/fees/new`}
              className={`mt-4 inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap shrink-0 ${
                disabled ? "pointer-events-none opacity-50" : ""
              }`}
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Create first schedule</span>
            </Link>
          </div>
        ) : (
          <div className="divide-y divide-border rounded-lg border border-border">
            {schedules.map((schedule) => (
              <div
                key={schedule.id}
                className="flex flex-col gap-3 px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/admin/schools/${schoolId}/fees/${schedule.id}`}
                      className="text-sm font-semibold text-foreground hover:underline underline-offset-4"
                    >
                      {formatScheduleLabel(
                        schedule.board,
                        schedule.medium,
                        schedule.stream
                      )}
                    </Link>
                    {schedule.stream && (
                      <span className="rounded border border-border bg-muted px-1.5 py-0.5 text-[11px] font-medium text-muted-foreground">
                        {schedule.stream}
                      </span>
                    )}
                    {schedule.status === "draft" && (
                      <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[11px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                        Draft
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground tabular-nums">
                    <span>{summarizeYears(schedule.years)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {schedule.standards.length} standard
                      {schedule.standards.length === 1 ? "" : "s"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {FEE_SOURCE_TYPE_LABELS[schedule.source.type] ??
                        schedule.source.type}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <Link
                    href={`/admin/schools/${schoolId}/fees/${schedule.id}/import`}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-xs text-muted-foreground transition-colors hover:bg-muted hover:text-foreground whitespace-nowrap shrink-0"
                  >
                    <FileSpreadsheet className="size-3.5" aria-hidden="true" />
                    <span>CSV</span>
                  </Link>
                  <Link
                    href={`/admin/schools/${schoolId}/fees/${schedule.id}`}
                    className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
                  >
                    <Table2 className="size-3.5" aria-hidden="true" />
                    <span>Matrix</span>
                  </Link>
                  <button
                    type="button"
                    onClick={() => handleDelete(schedule.id)}
                    disabled={disabled || deletingId === schedule.id}
                    aria-label={`Delete ${formatScheduleLabel(
                      schedule.board,
                      schedule.medium,
                      schedule.stream
                    )} schedule`}
                    className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive disabled:opacity-50 cursor-pointer"
                  >
                    {deletingId === schedule.id ? (
                      <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Trash2 className="size-3.5" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
