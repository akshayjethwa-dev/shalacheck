"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Copy,
  Eye,
  Loader2,
  Lock,
  Pencil,
  Plus,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  deleteFeeSchedule,
  duplicateFeeSchedule,
  updateFeeScheduleIdentity,
} from "@/app/admin/actions/school-actions";
import { formatInrFee } from "@/lib/fees/grouping";
import {
  FEE_BOARD_OPTIONS,
  FEE_MEDIUM_OPTIONS,
  FEE_SOURCE_TYPE_LABELS,
  STREAM_PRESET_OPTIONS,
  formatScheduleLabel,
} from "@/lib/schemas/fee-schedule";
import type { FeeSchedule, School } from "@/types";

interface SchoolSchedulesManagerProps {
  school: Pick<School, "id" | "name" | "slug" | "status">;
  initialSchedules: FeeSchedule[];
  reportIdsByScheduleId: Record<string, string[]>;
  dbConfigured: boolean;
}

function formatYearRange(years: string[]): string {
  if (years.length === 0) return "Pending";
  if (years.length === 1) return years[0]!;
  return `${years[0]}–${years[years.length - 1]}`;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function deriveStreamFormValues(stream: string | null): {
  choice: (typeof STREAM_PRESET_OPTIONS)[number];
  custom: string;
} {
  if (!stream) return { choice: "None", custom: "" };
  const presets: readonly string[] = ["General", "Science", "Commerce", "Arts"];
  if (presets.includes(stream)) {
    return {
      choice: stream as (typeof STREAM_PRESET_OPTIONS)[number],
      custom: "",
    };
  }
  return { choice: "Custom", custom: stream };
}

export function SchoolSchedulesManager({
  school,
  initialSchedules,
  reportIdsByScheduleId,
  dbConfigured,
}: SchoolSchedulesManagerProps) {
  const router = useRouter();
  const isArchived = school.status === "archived";

  const [schedules, setSchedules] = useState<FeeSchedule[]>(initialSchedules);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Modals
  const [previewSchedule, setPreviewSchedule] = useState<FeeSchedule | null>(
    null
  );
  const [deleteTarget, setDeleteTarget] = useState<FeeSchedule | null>(null);
  const [identityTarget, setIdentityTarget] = useState<FeeSchedule | null>(
    null
  );

  // Change identity form state
  const [idBoard, setIdBoard] = useState<FeeSchedule["board"]>("CBSE");
  const [idMedium, setIdMedium] = useState<FeeSchedule["medium"]>("English");
  const [idStreamChoice, setIdStreamChoice] =
    useState<(typeof STREAM_PRESET_OPTIONS)[number]>("None");
  const [idCustomStream, setIdCustomStream] = useState("");
  const [idError, setIdError] = useState<string | null>(null);
  const [savingIdentity, setSavingIdentity] = useState(false);

  function openIdentityModal(schedule: FeeSchedule) {
    const streamState = deriveStreamFormValues(schedule.stream);
    setIdBoard(schedule.board);
    setIdMedium(schedule.medium);
    setIdStreamChoice(streamState.choice);
    setIdCustomStream(streamState.custom);
    setIdError(null);
    setIdentityTarget(schedule);
  }

  async function handleDuplicate(schedule: FeeSchedule) {
    setBannerError(null);
    setBannerSuccess(null);
    if (isArchived) {
      setBannerError(
        "Archived schools cannot have new schedules added. Un-archive the school first."
      );
      return;
    }

    setBusyId(schedule.id);
    try {
      const res = await duplicateFeeSchedule(school.id, schedule.id);
      if (!res.ok || !res.data?.schedule) {
        setBannerError(res.error ?? "Could not duplicate schedule.");
        return;
      }
      const copy = res.data.schedule;
      setSchedules((prev) => [...prev, copy]);
      setBannerSuccess(
        "Created a draft copy. Change its board, medium, or stream to avoid conflict and publish it."
      );
      openIdentityModal(copy);
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleSaveIdentity() {
    if (!identityTarget) return;
    setIdError(null);
    setSavingIdentity(true);
    try {
      const res = await updateFeeScheduleIdentity(school.id, identityTarget.id, {
        board: idBoard,
        medium: idMedium,
        streamChoice: idStreamChoice,
        customStream: idStreamChoice === "Custom" ? idCustomStream : undefined,
      });
      if (!res.ok || !res.data) {
        setIdError(res.error ?? "Could not update schedule identity.");
        return;
      }
      const updated = res.data;
      setSchedules((prev) =>
        prev.map((item) =>
          item.id === identityTarget.id
            ? {
                ...item,
                board: updated.board,
                medium: updated.medium,
                stream: updated.stream,
                status: updated.status,
                updatedAt: updated.updatedAt,
              }
            : item
        )
      );
      setIdentityTarget(null);
      setBannerSuccess(
        `Saved identity as ${formatScheduleLabel(
          updated.board,
          updated.medium,
          updated.stream
        )} and published schedule.`
      );
      router.refresh();
    } finally {
      setSavingIdentity(false);
    }
  }

  function requestDelete(schedule: FeeSchedule) {
    setBannerError(null);
    setBannerSuccess(null);
    const refs = reportIdsByScheduleId[schedule.id] ?? [];
    if (refs.length > 0) {
      setBannerError(
        `Cannot delete ${formatScheduleLabel(
          schedule.board,
          schedule.medium,
          schedule.stream
        )} because parent reports reference it: ${refs.join(", ")}. Delete or re-link those reports first.`
      );
      return;
    }
    setDeleteTarget(schedule);
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    const targetId = deleteTarget.id;
    setDeleteTarget(null);
    setBannerError(null);
    setBannerSuccess(null);
    setBusyId(targetId);
    try {
      const res = await deleteFeeSchedule(school.id, targetId);
      if (!res.ok) {
        setBannerError(res.error ?? "Could not delete fee schedule.");
        return;
      }
      setSchedules((prev) => prev.filter((item) => item.id !== targetId));
      setBannerSuccess("Schedule deleted. Other schedules were not affected.");
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      {isArchived && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
        >
          <Lock className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>
            This school is archived. Un-archive it from the{" "}
            <Link
              href={`/admin/schools/${school.id}/edit`}
              className="font-medium underline underline-offset-4"
            >
              school edit page
            </Link>{" "}
            before adding or duplicating fee schedules.
          </span>
        </div>
      )}

      {bannerError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
        >
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{bannerError}</span>
        </div>
      )}

      {bannerSuccess && (
        <div
          role="status"
          className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{bannerSuccess}</span>
        </div>
      )}

      {/* Schedules Table */}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {schedules.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <h2 className="text-sm font-semibold text-foreground">
              No fee schedules yet
            </h2>
            <p className="mx-auto max-w-md text-xs leading-relaxed text-muted-foreground">
              Add one schedule per board, medium, and optional stream (for
              example, CBSE English General and CBSE English Science, or a
              separate GSEB Gujarati schedule).
            </p>
            {isArchived ? (
              <Button type="button" size="sm" disabled>
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Add schedule</span>
              </Button>
            ) : (
              <Link
                href={`/admin/schools/${school.id}/fees/new`}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 whitespace-nowrap shrink-0"
              >
                <Plus className="size-3.5" aria-hidden="true" />
                <span>Add schedule</span>
              </Link>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-muted/40 font-medium text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 whitespace-nowrap">Board</th>
                  <th className="px-3 py-3 whitespace-nowrap">Medium</th>
                  <th className="px-3 py-3 whitespace-nowrap">Stream</th>
                  <th className="px-3 py-3 whitespace-nowrap">Year range</th>
                  <th className="px-3 py-3 text-right whitespace-nowrap">
                    Standards count
                  </th>
                  <th className="px-3 py-3 whitespace-nowrap">Source type</th>
                  <th className="px-3 py-3 whitespace-nowrap">Last updated</th>
                  <th className="px-4 py-3 text-right whitespace-nowrap">
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {schedules.map((schedule) => {
                  const isDraft = schedule.status === "draft";
                  const isBusy = busyId === schedule.id;
                  const reportIds = reportIdsByScheduleId[schedule.id] ?? [];
                  const hasReports = reportIds.length > 0;

                  return (
                    <tr key={schedule.id} className="hover:bg-muted/20">
                      <td className="px-4 py-3 font-medium text-foreground whitespace-nowrap">
                        <div className="flex items-center gap-2">
                          <span>{schedule.board}</span>
                          {isDraft && (
                            <span className="rounded border border-amber-300 bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-300">
                              Draft
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-foreground whitespace-nowrap">
                        {schedule.medium}
                      </td>
                      <td className="px-3 py-3 text-muted-foreground whitespace-nowrap">
                        {schedule.stream ?? "None"}
                      </td>
                      <td className="px-3 py-3 font-mono text-foreground whitespace-nowrap tabular-nums">
                        {formatYearRange(schedule.years)}
                      </td>
                      <td className="px-3 py-3 text-right font-mono text-foreground whitespace-nowrap tabular-nums">
                        {schedule.standards.length}
                      </td>
                      <td className="px-3 py-3 text-muted-foreground whitespace-nowrap">
                        {FEE_SOURCE_TYPE_LABELS[schedule.source.type] ??
                          schedule.source.type}
                      </td>
                      <td className="px-3 py-3 text-muted-foreground whitespace-nowrap tabular-nums">
                        {formatShortDate(schedule.updatedAt)}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center justify-end gap-1">
                          {isDraft && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={!dbConfigured || isBusy}
                              onClick={() => openIdentityModal(schedule)}
                              className="h-7 px-2 text-xs text-amber-800 border-amber-300 hover:bg-amber-50 dark:text-amber-300 dark:border-amber-800 dark:hover:bg-amber-950/40 cursor-pointer whitespace-nowrap shrink-0"
                            >
                              <span>Change identity</span>
                            </Button>
                          )}

                          <Link
                            href={`/admin/schools/${school.id}/fees/${schedule.id}`}
                            className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-xs font-medium text-foreground transition-colors hover:bg-muted whitespace-nowrap shrink-0"
                          >
                            <Pencil className="size-3" aria-hidden="true" />
                            <span>Edit</span>
                          </Link>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!dbConfigured || isArchived || isBusy}
                            onClick={() => void handleDuplicate(schedule)}
                            title={
                              isArchived
                                ? "Un-archive school to duplicate schedules"
                                : "Create a draft duplicate copy"
                            }
                            className="h-7 px-2 text-xs cursor-pointer whitespace-nowrap shrink-0"
                          >
                            {isBusy ? (
                              <Loader2
                                className="size-3 animate-spin"
                                aria-hidden="true"
                              />
                            ) : (
                              <Copy className="size-3" aria-hidden="true" />
                            )}
                            <span>Duplicate</span>
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => setPreviewSchedule(schedule)}
                            className="h-7 px-2 text-xs cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Eye className="size-3" aria-hidden="true" />
                            <span>Preview</span>
                          </Button>

                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={!dbConfigured || isBusy}
                            onClick={() => requestDelete(schedule)}
                            title={
                              hasReports
                                ? `Locked — referenced by parent report(s): ${reportIds.join(", ")}`
                                : "Delete schedule"
                            }
                            className="h-7 px-2 text-xs text-destructive hover:bg-destructive/10 hover:text-destructive cursor-pointer whitespace-nowrap shrink-0"
                          >
                            <Trash2 className="size-3" aria-hidden="true" />
                            <span>Delete</span>
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Public Render Preview Modal */}
      {previewSchedule && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="schedule-preview-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="flex max-h-[85vh] w-full max-w-4xl flex-col rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <div>
                <h2
                  id="schedule-preview-title"
                  className="text-sm font-semibold text-foreground"
                >
                  Public page preview —{" "}
                  {formatScheduleLabel(
                    previewSchedule.board,
                    previewSchedule.medium,
                    previewSchedule.stream
                  )}
                </h2>
                <p className="text-xs text-muted-foreground">
                  {school.name}
                  {previewSchedule.status === "draft"
                    ? " · Draft duplicate (hidden from the public page until identity is changed)"
                    : " · Rendered as parents will see it"}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewSchedule(null)}
                aria-label="Close schedule preview"
                className="inline-flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="overflow-y-auto p-5 space-y-3">
              {previewSchedule.status === "draft" && (
                <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200">
                  This copy is saved as a <strong>draft</strong> and is not
                  shown publicly until you change its board, medium, or stream.
                </div>
              )}

              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-base font-semibold text-foreground">
                  {formatScheduleLabel(
                    previewSchedule.board,
                    previewSchedule.medium,
                    previewSchedule.stream
                  )}
                </h3>
                <p className="text-xs text-muted-foreground">
                  Source:{" "}
                  {FEE_SOURCE_TYPE_LABELS[previewSchedule.source.type] ??
                    previewSchedule.source.type}
                </p>
              </div>

              {previewSchedule.years.length > 0 &&
              previewSchedule.standards.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-border bg-background">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                      <tr>
                        <th className="sticky left-0 bg-muted/40 px-4 py-3 font-medium whitespace-nowrap">
                          Standard
                        </th>
                        {previewSchedule.years.map((year) => (
                          <th
                            key={year}
                            className="px-3 py-3 text-right font-mono font-medium whitespace-nowrap tabular-nums"
                          >
                            {year}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {previewSchedule.standards.map((std) => (
                        <tr key={std.id}>
                          <td className="sticky left-0 bg-background px-4 py-2.5 font-medium text-foreground whitespace-nowrap">
                            {std.name}
                          </td>
                          {previewSchedule.years.map((year, colIdx) => (
                            <td
                              key={`${std.id}-${year}`}
                              className="px-3 py-2.5 text-right font-mono text-foreground whitespace-nowrap tabular-nums"
                            >
                              {formatInrFee(std.fees[colIdx] ?? null)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-xs text-muted-foreground">
                  Fee entries have not been added for this schedule yet.
                </p>
              )}

              {previewSchedule.notes.length > 0 && (
                <ul className="space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground list-disc">
                  {previewSchedule.notes.map((note, idx) => (
                    <li key={`${previewSchedule.id}-preview-note-${idx}`}>
                      {note}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="flex justify-end border-t border-border px-5 py-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setPreviewSchedule(null)}
                className="cursor-pointer"
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Change Identity Modal (for draft duplicates) */}
      {identityTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="change-identity-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <div>
                <h2
                  id="change-identity-title"
                  className="text-sm font-semibold text-foreground"
                >
                  Change schedule identity
                </h2>
                <p className="text-xs text-muted-foreground">
                  Pick a unique board, medium, and stream to publish this draft
                  copy.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setIdentityTarget(null)}
                aria-label="Close change identity dialog"
                className="inline-flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-sm">
              {idError && (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                >
                  {idError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="dup-board"
                  className="text-xs font-medium text-foreground"
                >
                  Board
                </label>
                <select
                  id="dup-board"
                  value={idBoard}
                  onChange={(e) => {
                    setIdBoard(e.target.value as FeeSchedule["board"]);
                    setIdError(null);
                  }}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {FEE_BOARD_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dup-medium"
                  className="text-xs font-medium text-foreground"
                >
                  Medium
                </label>
                <select
                  id="dup-medium"
                  value={idMedium}
                  onChange={(e) => {
                    setIdMedium(e.target.value as FeeSchedule["medium"]);
                    setIdError(null);
                  }}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {FEE_MEDIUM_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="dup-stream"
                  className="text-xs font-medium text-foreground"
                >
                  Stream
                </label>
                <select
                  id="dup-stream"
                  value={idStreamChoice}
                  onChange={(e) => {
                    setIdStreamChoice(
                      e.target.value as (typeof STREAM_PRESET_OPTIONS)[number]
                    );
                    setIdError(null);
                  }}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {STREAM_PRESET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {idStreamChoice === "Custom" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="dup-custom-stream"
                    className="text-xs font-medium text-foreground"
                  >
                    Custom stream
                  </label>
                  <input
                    id="dup-custom-stream"
                    type="text"
                    value={idCustomStream}
                    onChange={(e) => {
                      setIdCustomStream(e.target.value);
                      setIdError(null);
                    }}
                    placeholder="e.g. Vocational"
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  />
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setIdentityTarget(null)}
                className="cursor-pointer"
              >
                Keep as draft
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={savingIdentity}
                onClick={() => void handleSaveIdentity()}
                className="cursor-pointer"
              >
                {savingIdentity && (
                  <Loader2
                    className="size-3.5 animate-spin"
                    aria-hidden="true"
                  />
                )}
                <span>Save &amp; publish</span>
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {deleteTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-schedule-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-xl space-y-4">
            <h2
              id="delete-schedule-title"
              className="text-sm font-semibold text-foreground"
            >
              Delete{" "}
              {formatScheduleLabel(
                deleteTarget.board,
                deleteTarget.medium,
                deleteTarget.stream
              )}
              ?
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              This removes only this schedule and its {deleteTarget.standards.length}{" "}
              standard{deleteTarget.standards.length === 1 ? "" : "s"}. Other
              schedules for {school.name} will not be affected.
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setDeleteTarget(null)}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => void confirmDelete()}
                className="cursor-pointer"
              >
                Delete schedule
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
