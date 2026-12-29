"use client";

import {
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type KeyboardEvent,
} from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  GripVertical,
  Loader2,
  Pencil,
  Plus,
  Save,
  Trash2,
  X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  appendScheduleFootnote,
  respondToFootnoteSuggestion,
  saveFeeScheduleMatrix,
} from "@/app/admin/actions/school-actions";
import type { ParentReportRefs } from "@/lib/data/schools";
import {
  MAX_SCHEDULE_STANDARDS,
  MAX_SCHEDULE_YEARS,
  STREAM_PRESET_OPTIONS,
  formatCanonicalYear,
  formatScheduleLabel,
  validateFeeCellInput,
} from "@/lib/schemas/fee-schedule";
import { slugifyStandardToken } from "@/lib/fees/csv-parser";
import {
  getVisibleFootnoteSuggestions,
  type FootnoteSuggestion,
} from "@/lib/fees/footnote-suggestions";
import type { FeeSchedule, StandardFee } from "@/types";
import { FeeGroupingPreview } from "./fee-grouping-preview";
import { FootnoteSuggestionsPanel } from "./footnote-suggestions-panel";
import { MatrixConflictDialog } from "./matrix-conflict-dialog";
import { ValidationSummaryPanel } from "./validation-summary-panel";

interface FeeMatrixEditorProps {
  schoolId: string;
  initialSchedule: FeeSchedule;
  reportRefs: ParentReportRefs;
  dbConfigured: boolean;
}

const BASE_STANDARD_OPTIONS = [
  "Playgroup",
  "Nursery",
  "Jr. KG",
  "Sr. KG",
  ...Array.from({ length: 12 }, (_, idx) => `Class ${idx + 1}`),
  "Custom",
] as const;

type ConfirmAction =
  | { type: "delete_standard"; standard: StandardFee }
  | { type: "remove_year"; year: string; colIndex: number; nonNullCount: number };

function buildCellDrafts(
  standards: StandardFee[],
  yearsLength: number
): Record<string, string> {
  const drafts: Record<string, string> = {};
  for (const std of standards) {
    for (let c = 0; c < yearsLength; c++) {
      const val = std.fees[c];
      drafts[`${std.id}::${c}`] =
        val === null || val === undefined ? "" : String(val);
    }
  }
  return drafts;
}

function getNextYearLabel(years: string[]): string {
  if (years.length === 0) return formatCanonicalYear(2025);
  const last = years[years.length - 1]!;
  const startYear = Number(last.slice(0, 4));
  if (!Number.isInteger(startYear)) return formatCanonicalYear(2025);
  return formatCanonicalYear(startYear + 1);
}

function makeSnapshot(
  years: string[],
  standards: StandardFee[],
  notes: string[]
): string {
  return JSON.stringify({
    years,
    standards: standards.map((s, idx) => ({
      id: s.id,
      name: s.name,
      baseStandard: s.baseStandard,
      stream: s.stream,
      order: idx,
      fees: s.fees,
    })),
    notes,
  });
}

export function FeeMatrixEditor({
  schoolId,
  initialSchedule,
  reportRefs,
  dbConfigured,
}: FeeMatrixEditorProps) {
  const router = useRouter();
  const cellRefs = useRef<Map<string, HTMLInputElement>>(new Map());

  const [years, setYears] = useState<string[]>(initialSchedule.years);
  const [standards, setStandards] = useState<StandardFee[]>(
    initialSchedule.standards.map((s, idx) => ({
      ...s,
      order: idx,
      fees: Array.from(
        { length: initialSchedule.years.length },
        (_, c) => s.fees[c] ?? null
      ),
    }))
  );
  const [notesText, setNotesText] = useState(
    (initialSchedule.notes ?? []).join("\n")
  );
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState(
    initialSchedule.updatedAt
  );
  const [savedSchedule, setSavedSchedule] = useState<{
    years: string[];
    standards: StandardFee[];
    notes: string[];
  }>(() => ({
    years: initialSchedule.years,
    standards: initialSchedule.standards.map((s, idx) => ({
      ...s,
      order: idx,
      fees: Array.from(
        { length: initialSchedule.years.length },
        (_, c) => s.fees[c] ?? null
      ),
    })),
    notes: initialSchedule.notes ?? [],
  }));
  const [dismissedSuggestionIds, setDismissedSuggestionIds] = useState<string[]>(
    initialSchedule.dismissedFootnoteSuggestions ?? []
  );
  const [suggestionBusyId, setSuggestionBusyId] = useState<string | null>(null);
  const [busyWarningId, setBusyWarningId] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);
  const [savedSnapshot, setSavedSnapshot] = useState(() =>
    makeSnapshot(
      initialSchedule.years,
      initialSchedule.standards.map((s, idx) => ({
        ...s,
        order: idx,
        fees: Array.from(
          { length: initialSchedule.years.length },
          (_, c) => s.fees[c] ?? null
        ),
      })),
      initialSchedule.notes ?? []
    )
  );
  const scheduleLabel = formatScheduleLabel(
    initialSchedule.board,
    initialSchedule.medium,
    initialSchedule.stream
  );

  // Per-cell raw draft strings + validation errors (keyed by `${std.id}::${colIdx}`)
  const [cellDrafts, setCellDrafts] = useState<Record<string, string>>(() =>
    buildCellDrafts(initialSchedule.standards, initialSchedule.years.length)
  );
  const [cellErrors, setCellErrors] = useState<Record<string, string>>({});

  // Rename state (changes display name ONLY; id & baseStandard stay intact!)
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState("");

  // Drag & drop reorder state
  const [dragArmedRow, setDragArmedRow] = useState<number | null>(null);
  const [dragRowIndex, setDragRowIndex] = useState<number | null>(null);
  const [dragOverRowIndex, setDragOverRowIndex] = useState<number | null>(null);

  // Add standard modal state
  const [showAddModal, setShowAddModal] = useState(false);
  const [newBaseChoice, setNewBaseChoice] = useState<string>("Class 1");
  const [newCustomBase, setNewCustomBase] = useState("");
  const [newStreamChoice, setNewStreamChoice] =
    useState<(typeof STREAM_PRESET_OPTIONS)[number]>("None");
  const [newCustomStream, setNewCustomStream] = useState("");
  const [newDisplayName, setNewDisplayName] = useState("");
  const [addError, setAddError] = useState<string | null>(null);

  // In-app confirm & conflict modals
  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(
    null
  );
  const [conflictServerSchedule, setConflictServerSchedule] =
    useState<FeeSchedule | null>(null);

  const [saving, setSaving] = useState(false);
  const [bannerError, setBannerError] = useState<string | null>(null);
  const [bannerSuccess, setBannerSuccess] = useState<string | null>(null);

  const parsedNotes = useMemo(
    () =>
      notesText
        .split("\n")
        .map((n) => n.trim())
        .filter(Boolean),
    [notesText]
  );

  const currentSnapshot = useMemo(
    () => makeSnapshot(years, standards, parsedNotes),
    [years, standards, parsedNotes]
  );

  const isDirty = currentSnapshot !== savedSnapshot;
  const errorCount = Object.keys(cellErrors).length;

  const visibleSuggestions = useMemo(
    () =>
      getVisibleFootnoteSuggestions(
        savedSchedule.years,
        savedSchedule.standards,
        savedSchedule.notes,
        dismissedSuggestionIds
      ),
    [savedSchedule, dismissedSuggestionIds]
  );

  // Derived preview for Add Standard dialog
  const resolvedNewBase =
    newBaseChoice === "Custom" ? newCustomBase.trim() : newBaseChoice;
  const resolvedNewStream =
    newStreamChoice === "None"
      ? null
      : newStreamChoice === "Custom"
        ? newCustomStream.trim() || null
        : newStreamChoice;
  const autoNewDisplayName = resolvedNewBase
    ? resolvedNewStream
      ? `${resolvedNewBase} (${resolvedNewStream})`
      : resolvedNewBase
    : "";
  const effectiveNewDisplayName = newDisplayName.trim() || autoNewDisplayName;
  const resolvedNewSlug = useMemo(() => {
    const basePart = slugifyStandardToken(resolvedNewBase);
    const streamPart = resolvedNewStream
      ? slugifyStandardToken(resolvedNewStream)
      : "";
    if (!basePart) return "";
    return streamPart ? `${basePart}-${streamPart}` : basePart;
  }, [resolvedNewBase, resolvedNewStream]);

  function setCellRef(key: string, el: HTMLInputElement | null) {
    if (el) cellRefs.current.set(key, el);
    else cellRefs.current.delete(key);
  }

  function focusCell(rowIdx: number, colIdx: number) {
    if (rowIdx < 0 || rowIdx >= standards.length) return;
    if (colIdx < 0 || colIdx >= years.length) return;
    const std = standards[rowIdx]!;
    const key = `${std.id}::${colIdx}`;
    const el = cellRefs.current.get(key);
    if (el) {
      el.focus();
      el.select();
    }
  }

  // Strictly isolated single-cell change — never cascades to any other cell
  function handleCellChange(rowIdx: number, colIdx: number, raw: string) {
    const std = standards[rowIdx]!;
    const key = `${std.id}::${colIdx}`;

    setCellDrafts((prev) => ({ ...prev, [key]: raw }));
    setBannerSuccess(null);

    const validation = validateFeeCellInput(raw);
    if (!validation.ok) {
      setCellErrors((prev) => ({ ...prev, [key]: validation.error }));
      return;
    }

    setCellErrors((prev) => {
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });

    setStandards((prev) =>
      prev.map((item, r) => {
        if (r !== rowIdx) return item;
        const nextFees = [...item.fees];
        nextFees[colIdx] = validation.value;
        return { ...item, fees: nextFees };
      })
    );
  }

  function handleCellKeyDown(
    e: KeyboardEvent<HTMLInputElement>,
    rowIdx: number,
    colIdx: number
  ) {
    const totalRows = standards.length;
    const totalCols = years.length;
    const input = e.currentTarget;

    if (e.key === "Enter") {
      e.preventDefault();
      // Move down on Enter (same column)
      if (rowIdx + 1 < totalRows) {
        focusCell(rowIdx + 1, colIdx);
      }
      return;
    }

    if (e.key === "Tab") {
      e.preventDefault();
      if (e.shiftKey) {
        if (colIdx > 0) focusCell(rowIdx, colIdx - 1);
        else if (rowIdx > 0) focusCell(rowIdx - 1, totalCols - 1);
      } else {
        if (colIdx + 1 < totalCols) focusCell(rowIdx, colIdx + 1);
        else if (rowIdx + 1 < totalRows) focusCell(rowIdx + 1, 0);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      focusCell(rowIdx + 1, colIdx);
      return;
    }

    if (e.key === "ArrowUp") {
      e.preventDefault();
      focusCell(rowIdx - 1, colIdx);
      return;
    }

    if (
      e.key === "ArrowRight" &&
      input.selectionStart === input.value.length &&
      input.selectionEnd === input.value.length
    ) {
      e.preventDefault();
      focusCell(rowIdx, colIdx + 1);
      return;
    }

    if (
      e.key === "ArrowLeft" &&
      input.selectionStart === 0 &&
      input.selectionEnd === 0
    ) {
      e.preventDefault();
      focusCell(rowIdx, colIdx - 1);
    }
  }

  // Row rename — display name ONLY; id & baseStandard stay unchanged
  function commitRename(stdId: string) {
    const trimmed = renameDraft.trim();
    if (trimmed) {
      setStandards((prev) =>
        prev.map((s) => (s.id === stdId ? { ...s, name: trimmed } : s))
      );
      setBannerSuccess(null);
    }
    setRenamingId(null);
    setRenameDraft("");
  }

  // Drag & drop reorder
  function handleDragStart(e: DragEvent<HTMLTableRowElement>, rowIdx: number) {
    setDragRowIndex(rowIdx);
    e.dataTransfer.effectAllowed = "move";
    e.dataTransfer.setData("text/plain", String(rowIdx));
  }

  function handleDragOver(e: DragEvent<HTMLTableRowElement>, rowIdx: number) {
    e.preventDefault();
    if (dragRowIndex !== null && dragRowIndex !== rowIdx) {
      setDragOverRowIndex(rowIdx);
    }
  }

  function handleDrop(e: DragEvent<HTMLTableRowElement>, targetIdx: number) {
    e.preventDefault();
    if (dragRowIndex === null || dragRowIndex === targetIdx) {
      setDragRowIndex(null);
      setDragOverRowIndex(null);
      return;
    }

    setStandards((prev) => {
      const next = [...prev];
      const [moved] = next.splice(dragRowIndex, 1);
      next.splice(targetIdx, 0, moved!);
      return next.map((std, idx) => ({ ...std, order: idx }));
    });
    setDragRowIndex(null);
    setDragOverRowIndex(null);
    setBannerSuccess(null);
  }

  // Column add (at right end, appends null to every row)
  function handleAddYearColumn() {
    setBannerError(null);
    setBannerSuccess(null);
    if (years.length >= MAX_SCHEDULE_YEARS) {
      setBannerError(`Maximum ${MAX_SCHEDULE_YEARS} academic years allowed per schedule.`);
      return;
    }
    const nextYear = getNextYearLabel(years);
    const nextColIndex = years.length;
    setYears((prev) => [...prev, nextYear]);
    setStandards((prev) =>
      prev.map((std) => ({ ...std, fees: [...std.fees, null] }))
    );
    setCellDrafts((prev) => {
      const updated = { ...prev };
      for (const std of standards) {
        updated[`${std.id}::${nextColIndex}`] = "";
      }
      return updated;
    });
  }

  // Column remove (blocked by parent reports; confirms if any data exists)
  function requestRemoveYear(colIndex: number) {
    const year = years[colIndex]!;
    setBannerError(null);
    setBannerSuccess(null);

    const refs = reportRefs.byYear[year] ?? [];
    if (refs.length > 0) {
      setBannerError(
        `Cannot remove year ${year} because parent reports reference it: ${refs.join(", ")}.`
      );
      return;
    }

    const nonNullCount = standards.reduce(
      (count, std) => count + (std.fees[colIndex] !== null ? 1 : 0),
      0
    );

    if (nonNullCount > 0) {
      setConfirmAction({ type: "remove_year", year, colIndex, nonNullCount });
      return;
    }

    executeRemoveYear(colIndex);
  }

  function executeRemoveYear(colIndex: number) {
    const nextYears = years.filter((_, idx) => idx !== colIndex);
    const nextStandards = standards.map((std) => ({
      ...std,
      fees: std.fees.filter((_, idx) => idx !== colIndex),
    }));

    setYears(nextYears);
    setStandards(nextStandards);
    setCellDrafts(buildCellDrafts(nextStandards, nextYears.length));
    setCellErrors({});
    setConfirmAction(null);
    setBannerSuccess(null);
  }

  // Standard delete (blocked by parent reports; confirms via modal)
  function requestDeleteStandard(std: StandardFee) {
    setBannerError(null);
    setBannerSuccess(null);

    const refs = reportRefs.byStandardId[std.id] ?? [];
    if (refs.length > 0) {
      setBannerError(
        `Cannot delete ${std.name} because parent reports reference it: ${refs.join(", ")}.`
      );
      return;
    }

    setConfirmAction({ type: "delete_standard", standard: std });
  }

  function executeDeleteStandard(stdId: string) {
    const nextStandards = standards
      .filter((s) => s.id !== stdId)
      .map((s, idx) => ({ ...s, order: idx }));
    setStandards(nextStandards);
    setCellDrafts((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${stdId}::`)) delete next[key];
      }
      return next;
    });
    setCellErrors((prev) => {
      const next = { ...prev };
      for (const key of Object.keys(next)) {
        if (key.startsWith(`${stdId}::`)) delete next[key];
      }
      return next;
    });
    setConfirmAction(null);
    setBannerSuccess(null);
  }

  // Add standard row
  function handleConfirmAddStandard() {
    setAddError(null);
    if (standards.length >= MAX_SCHEDULE_STANDARDS) {
      setAddError(`Maximum ${MAX_SCHEDULE_STANDARDS} standards allowed per schedule.`);
      return;
    }
    if (!resolvedNewBase) {
      setAddError("Select a base standard or enter a custom base name.");
      return;
    }
    if (!resolvedNewSlug) {
      setAddError("Could not generate a valid slug from the standard name.");
      return;
    }
    if (standards.some((s) => s.id === resolvedNewSlug)) {
      setAddError(
        `A standard with slug "${resolvedNewSlug}" already exists in this schedule.`
      );
      return;
    }

    const created: StandardFee = {
      id: resolvedNewSlug,
      name: effectiveNewDisplayName,
      baseStandard: resolvedNewBase,
      stream: resolvedNewStream,
      order: standards.length,
      fees: Array.from({ length: years.length }, () => null),
    };

    setStandards((prev) => [...prev, created]);
    setCellDrafts((prev) => {
      const next = { ...prev };
      for (let c = 0; c < years.length; c++) {
        next[`${created.id}::${c}`] = "";
      }
      return next;
    });

    setShowAddModal(false);
    setNewCustomBase("");
    setNewStreamChoice("None");
    setNewCustomStream("");
    setNewDisplayName("");
    setBannerSuccess(null);
  }

  async function saveMatrix(options?: {
    overrideUpdatedAt?: string;
    forceOverwrite?: boolean;
    customPayload?: {
      years: string[];
      standards: StandardFee[];
      notes: string[];
    };
  }) {
    setBannerError(null);
    setBannerSuccess(null);

    if (errorCount > 0 && !options?.customPayload) {
      setBannerError("Fix the highlighted invalid cell values before saving.");
      return;
    }

    const nextYears = options?.customPayload?.years ?? years;
    const nextStandards = options?.customPayload?.standards ?? standards;
    const nextNotes = options?.customPayload?.notes ?? parsedNotes;

    setSaving(true);
    try {
      const res = await saveFeeScheduleMatrix(schoolId, initialSchedule.id, {
        years: nextYears,
        standards: nextStandards.map((s, idx) => ({ ...s, order: idx })),
        notes: nextNotes,
        expectedUpdatedAt: options?.overrideUpdatedAt ?? expectedUpdatedAt,
        forceOverwrite: Boolean(options?.forceOverwrite),
      });

      if (!res.ok) {
        if (res.code === "CONFLICT" && res.data?.serverSchedule) {
          setConflictServerSchedule(res.data.serverSchedule);
          return;
        }
        setBannerError(res.error ?? "Could not save changes.");
        return;
      }

      const newUpdatedAt = res.data!.updatedAt;
      const committedStandards = nextStandards.map((s, idx) => ({
        ...s,
        order: idx,
      }));
      setYears(nextYears);
      setStandards(committedStandards);
      setNotesText(nextNotes.join("\n"));
      setCellDrafts(buildCellDrafts(committedStandards, nextYears.length));
      setCellErrors({});
      setExpectedUpdatedAt(newUpdatedAt);
      setSavedSchedule({
        years: nextYears,
        standards: committedStandards,
        notes: nextNotes,
      });
      if (Array.isArray(res.data?.dismissedFootnoteSuggestions)) {
        setDismissedSuggestionIds(res.data.dismissedFootnoteSuggestions);
      }
      setSavedSnapshot(makeSnapshot(nextYears, committedStandards, nextNotes));
      setConflictServerSchedule(null);
      setJustSaved(true);
      setBannerSuccess("Matrix saved and logged to auditLog.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function handleRespondSuggestion(
    suggestion: FootnoteSuggestion,
    action: "accept" | "dismiss"
  ) {
    setBannerError(null);
    setBannerSuccess(null);
    setSuggestionBusyId(suggestion.id);
    try {
      const res = await respondToFootnoteSuggestion(
        schoolId,
        initialSchedule.id,
        { action, suggestionId: suggestion.id }
      );
      if (!res.ok) {
        setBannerError(res.error ?? "Could not update footnote suggestion.");
        return;
      }
      const nextNotes = res.data!.notes;
      const nextDismissed = res.data!.dismissedFootnoteSuggestions;
      setNotesText(nextNotes.join("\n"));
      setDismissedSuggestionIds(nextDismissed);
      setExpectedUpdatedAt(res.data!.updatedAt);
      setSavedSchedule((prev) => ({ ...prev, notes: nextNotes }));
      setSavedSnapshot(
        makeSnapshot(savedSchedule.years, savedSchedule.standards, nextNotes)
      );
      setBannerSuccess(
        action === "accept"
          ? "Footnote appended to schedule notes and logged to auditLog."
          : "Suggestion dismissed. It will not re-appear unless the data changes."
      );
      router.refresh();
    } finally {
      setSuggestionBusyId(null);
    }
  }

  async function handleAddWarningFootnote(warningId: string, footnote: string) {
    setBannerError(null);
    setBannerSuccess(null);
    setBusyWarningId(warningId);
    try {
      const res = await appendScheduleFootnote(schoolId, initialSchedule.id, {
        footnote,
      });
      if (!res.ok) {
        setBannerError(res.error ?? "Could not add footnote.");
        return;
      }
      const nextNotes = res.data!.notes;
      setNotesText(nextNotes.join("\n"));
      setExpectedUpdatedAt(res.data!.updatedAt);
      setSavedSchedule((prev) => ({ ...prev, notes: nextNotes }));
      setSavedSnapshot(
        makeSnapshot(savedSchedule.years, savedSchedule.standards, nextNotes)
      );
      setBannerSuccess("Footnote appended to schedule notes and logged to auditLog.");
      router.refresh();
    } finally {
      setBusyWarningId(null);
    }
  }

  function handleRemoveSavedColumn(savedColIndex: number) {
    const targetYear = savedSchedule.years[savedColIndex];
    if (!targetYear) return;
    const currentColIndex = years.indexOf(targetYear);
    if (currentColIndex === -1) {
      setBannerError(
        `Column ${targetYear} has already been removed from your unsaved matrix. Save changes to update warnings.`
      );
      return;
    }
    requestRemoveYear(currentColIndex);
  }

  function handleKeepTheirs() {
    if (!conflictServerSchedule) return;
    const s = conflictServerSchedule;
    const normalizedStds = s.standards.map((std, idx) => ({
      ...std,
      order: idx,
      fees: Array.from({ length: s.years.length }, (_, c) => std.fees[c] ?? null),
    }));
    const serverNotes = s.notes ?? [];
    setYears(s.years);
    setStandards(normalizedStds);
    setNotesText(serverNotes.join("\n"));
    setCellDrafts(buildCellDrafts(normalizedStds, s.years.length));
    setCellErrors({});
    setExpectedUpdatedAt(s.updatedAt);
    setSavedSchedule({
      years: s.years,
      standards: normalizedStds,
      notes: serverNotes,
    });
    setDismissedSuggestionIds(s.dismissedFootnoteSuggestions ?? []);
    setSavedSnapshot(makeSnapshot(s.years, normalizedStds, serverNotes));
    setConflictServerSchedule(null);
    setJustSaved(false);
    setBannerSuccess("Reloaded the latest saved version.");
  }

  return (
    <div className="space-y-4">
      {/* Sticky Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          {errorCount > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-2.5 py-1 font-medium text-destructive">
              <AlertCircle className="size-3.5" aria-hidden="true" />
              <span>
                {errorCount} invalid cell{errorCount === 1 ? "" : "s"}
              </span>
            </span>
          ) : isDirty ? (
            <span className="inline-flex items-center gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2.5 py-1 font-medium text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300">
              <span className="size-1.5 rounded-full bg-amber-500" aria-hidden="true" />
              <span>Unsaved changes</span>
            </span>
          ) : (
            <span className="inline-flex items-center gap-1.5 text-muted-foreground">
              <CheckCircle2 className="size-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <span>All changes saved</span>
            </span>
          )}

          <span className="text-muted-foreground tabular-nums">
            {standards.length}/{MAX_SCHEDULE_STANDARDS} standards · {years.length}/
            {MAX_SCHEDULE_YEARS} years
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={standards.length >= MAX_SCHEDULE_STANDARDS}
            onClick={() => {
              setAddError(null);
              setShowAddModal(true);
            }}
            className="cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Add standard</span>
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={years.length >= MAX_SCHEDULE_YEARS}
            onClick={handleAddYearColumn}
            className="cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="size-3.5" aria-hidden="true" />
            <span>Add year ({getNextYearLabel(years)})</span>
          </Button>

          <Button
            type="button"
            size="sm"
            disabled={!dbConfigured || !isDirty || errorCount > 0 || saving}
            onClick={() => void saveMatrix()}
            className="cursor-pointer whitespace-nowrap shrink-0"
          >
            {saving ? (
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Save className="size-3.5" aria-hidden="true" />
            )}
            <span>{saving ? "Saving..." : "Save changes"}</span>
          </Button>
        </div>
      </div>

      {/* Feedback Banners */}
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

      {/* Automatic Footnote Suggestions (appears after save / when active) */}
      <FootnoteSuggestionsPanel
        suggestions={visibleSuggestions}
        busyId={suggestionBusyId}
        hasUnsavedChanges={isDirty}
        dbConfigured={dbConfigured}
        justSaved={justSaved}
        onAccept={(suggestion) =>
          void handleRespondSuggestion(suggestion, "accept")
        }
        onDismiss={(suggestion) =>
          void handleRespondSuggestion(suggestion, "dismiss")
        }
      />

      {/* Editable Grid */}
      <div className="overflow-hidden rounded-lg border border-border bg-card">
        {standards.length === 0 ? (
          <div className="px-6 py-12 text-center space-y-3">
            <p className="text-sm font-medium text-foreground">
              No standards in this schedule yet
            </p>
            <p className="text-xs text-muted-foreground">
              Add standards manually above or import them via CSV.
            </p>
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setAddError(null);
                setShowAddModal(true);
              }}
              className="cursor-pointer"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>Add first standard</span>
            </Button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead className="border-b border-border bg-muted/40">
                <tr>
                  <th className="sticky left-0 z-10 min-w-[250px] border-r border-border bg-muted/40 px-3 py-2.5 font-semibold text-foreground">
                    Standard
                  </th>
                  {years.map((year, colIdx) => {
                    const hasReportRefs =
                      (reportRefs.byYear[year] ?? []).length > 0;
                    return (
                      <th
                        key={year}
                        className="min-w-[126px] border-r border-border/60 px-2.5 py-2 text-right font-mono font-semibold text-foreground whitespace-nowrap tabular-nums last:border-r-0"
                      >
                        <div className="flex items-center justify-end gap-1.5">
                          <span>{year}</span>
                          <button
                            type="button"
                            onClick={() => requestRemoveYear(colIdx)}
                            title={
                              hasReportRefs
                                ? `Locked — referenced by parent report(s): ${(reportRefs.byYear[year] ?? []).join(", ")}`
                                : `Remove ${year} column`
                            }
                            aria-label={`Remove year column ${year}`}
                            className="inline-flex size-5 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                          >
                            <X className="size-3" aria-hidden="true" />
                          </button>
                        </div>
                      </th>
                    );
                  })}
                </tr>
              </thead>

              <tbody className="divide-y divide-border">
                {standards.map((std, rowIdx) => {
                  const isDragging = dragRowIndex === rowIdx;
                  const isDragOver = dragOverRowIndex === rowIdx;
                  const isRenaming = renamingId === std.id;
                  const hasReportRefs =
                    (reportRefs.byStandardId[std.id] ?? []).length > 0;

                  return (
                    <tr
                      key={std.id}
                      draggable={dragArmedRow === rowIdx && !isRenaming}
                      onDragStart={(e) => handleDragStart(e, rowIdx)}
                      onDragOver={(e) => handleDragOver(e, rowIdx)}
                      onDragLeave={() => setDragOverRowIndex(null)}
                      onDrop={(e) => handleDrop(e, rowIdx)}
                      onDragEnd={() => {
                        setDragArmedRow(null);
                        setDragRowIndex(null);
                        setDragOverRowIndex(null);
                      }}
                      className={`transition-colors ${
                        isDragging
                          ? "opacity-40"
                          : isDragOver
                            ? "border-t-2 border-t-primary bg-muted/30"
                            : "hover:bg-muted/10"
                      }`}
                    >
                      {/* Sticky Standard Row Header */}
                      <td className="sticky left-0 z-10 border-r border-border bg-card px-2 py-2">
                        <div className="flex items-start gap-1.5">
                          <span
                            title="Drag to reorder"
                            onMouseDown={() => setDragArmedRow(rowIdx)}
                            onMouseUp={() => setDragArmedRow(null)}
                            className="mt-0.5 inline-flex cursor-grab items-center text-muted-foreground hover:text-foreground active:cursor-grabbing"
                          >
                            <GripVertical className="size-4" aria-hidden="true" />
                          </span>

                          <div className="min-w-0 flex-1">
                            {isRenaming ? (
                              <div className="flex items-center gap-1">
                                <input
                                  type="text"
                                  autoFocus
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      commitRename(std.id);
                                    } else if (e.key === "Escape") {
                                      setRenamingId(null);
                                      setRenameDraft("");
                                    }
                                  }}
                                  aria-label={`Rename ${std.name}`}
                                  className="h-7 w-full rounded border border-ring bg-background px-2 text-xs text-foreground outline-none"
                                />
                                <button
                                  type="button"
                                  onClick={() => commitRename(std.id)}
                                  aria-label="Save display name"
                                  className="inline-flex size-6 items-center justify-center rounded bg-primary text-primary-foreground cursor-pointer"
                                >
                                  <Check className="size-3" aria-hidden="true" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1">
                                <span className="truncate font-medium text-foreground">
                                  {std.name}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRenamingId(std.id);
                                    setRenameDraft(std.name);
                                  }}
                                  aria-label={`Rename display name for ${std.name}`}
                                  className="inline-flex size-5 items-center justify-center rounded text-muted-foreground opacity-70 transition-opacity hover:bg-muted hover:text-foreground hover:opacity-100 cursor-pointer"
                                >
                                  <Pencil className="size-3" aria-hidden="true" />
                                </button>
                              </div>
                            )}

                            <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[10px] text-muted-foreground">
                              <span className="font-mono">{std.id}</span>
                              {std.stream && (
                                <span className="rounded border border-border bg-muted px-1 py-px text-[10px] text-foreground">
                                  {std.stream}
                                </span>
                              )}
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={() => requestDeleteStandard(std)}
                            title={
                              hasReportRefs
                                ? `Locked — referenced by parent report(s): ${(reportRefs.byStandardId[std.id] ?? []).join(", ")}`
                                : `Delete ${std.name}`
                            }
                            aria-label={`Delete standard ${std.name}`}
                            className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-destructive/10 hover:text-destructive cursor-pointer"
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </td>

                      {/* Editable Fee Cells */}
                      {years.map((year, colIdx) => {
                        const cellKey = `${std.id}::${colIdx}`;
                        const draft = cellDrafts[cellKey] ?? "";
                        const err = cellErrors[cellKey];

                        return (
                          <td
                            key={cellKey}
                            className={`border-r border-border/60 p-1 align-top last:border-r-0 ${
                              err ? "bg-destructive/5" : ""
                            }`}
                          >
                            <input
                              ref={(el) => setCellRef(cellKey, el)}
                              type="text"
                              inputMode="decimal"
                              value={draft}
                              onChange={(e) =>
                                handleCellChange(rowIdx, colIdx, e.target.value)
                              }
                              onKeyDown={(e) =>
                                handleCellKeyDown(e, rowIdx, colIdx)
                              }
                              placeholder="—"
                              aria-label={`${std.name} fee for ${year}`}
                              aria-invalid={Boolean(err)}
                              className={`h-8 w-full rounded px-2 text-right font-mono text-xs tabular-nums outline-none transition-colors placeholder:text-muted-foreground/50 ${
                                err
                                  ? "border border-destructive bg-background text-destructive focus-visible:ring-2 focus-visible:ring-destructive/30"
                                  : "border border-transparent bg-transparent text-foreground hover:border-border focus:border-ring focus:bg-background focus:ring-2 focus:ring-ring/30"
                              }`}
                            />
                            {err && (
                              <p
                                role="alert"
                                className="mt-0.5 px-1 text-[10px] leading-tight text-destructive"
                              >
                                {err}
                              </p>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Footnotes Section */}
      <section className="rounded-lg border border-border bg-card p-4 space-y-2">
        <div className="flex items-center justify-between">
          <label
            htmlFor="schedule-footnotes"
            className="text-xs font-semibold text-foreground"
          >
            Schedule footnotes (one per line)
          </label>
          <span className="text-[11px] text-muted-foreground">
            Keyboard: Tab / Shift+Tab / Arrows / Enter moves down
          </span>
        </div>
        <textarea
          id="schedule-footnotes"
          rows={2}
          value={notesText}
          onChange={(e) => {
            setNotesText(e.target.value);
            setBannerSuccess(null);
          }}
          placeholder="Optional notes, e.g. Includes term fee; transport billed separately."
          className="w-full rounded-lg border border-input bg-background px-3 py-2 text-xs text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
        />
      </section>

      {/* Non-blocking Validation Summary (recomputes on every save) */}
      <ValidationSummaryPanel
        years={savedSchedule.years}
        standards={savedSchedule.standards}
        notes={savedSchedule.notes}
        source={initialSchedule.source}
        hasUnsavedChanges={isDirty}
        dbConfigured={dbConfigured}
        busyWarningId={busyWarningId}
        onAddFootnote={(warningId, footnote) =>
          void handleAddWarningFootnote(warningId, footnote)
        }
        onRemoveColumn={handleRemoveSavedColumn}
      />

      {/* Live Grouping Preview (recomputes on every save) */}
      <FeeGroupingPreview
        scheduleLabel={scheduleLabel}
        years={savedSchedule.years}
        standards={savedSchedule.standards}
        hasUnsavedChanges={isDirty}
      />

      {/* Add Standard Modal */}
      {showAddModal && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="add-std-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-md rounded-xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
              <h2
                id="add-std-title"
                className="text-sm font-semibold text-foreground"
              >
                Add Standard Row
              </h2>
              <button
                type="button"
                onClick={() => setShowAddModal(false)}
                aria-label="Close add standard modal"
                className="inline-flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted cursor-pointer"
              >
                <X className="size-4" aria-hidden="true" />
              </button>
            </div>

            <div className="space-y-4 p-5 text-sm">
              {addError && (
                <div
                  role="alert"
                  className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
                >
                  {addError}
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="add-std-base"
                  className="text-xs font-medium text-foreground"
                >
                  Base standard (for grouping)
                </label>
                <select
                  id="add-std-base"
                  value={newBaseChoice}
                  onChange={(e) => {
                    setNewBaseChoice(e.target.value);
                    setAddError(null);
                  }}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {BASE_STANDARD_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {newBaseChoice === "Custom" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="add-std-custom-base"
                    className="text-xs font-medium text-foreground"
                  >
                    Custom base name
                  </label>
                  <input
                    id="add-std-custom-base"
                    type="text"
                    value={newCustomBase}
                    onChange={(e) => setNewCustomBase(e.target.value)}
                    placeholder="e.g. Class 11 Vocational"
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="add-std-stream"
                  className="text-xs font-medium text-foreground"
                >
                  Stream (optional)
                </label>
                <select
                  id="add-std-stream"
                  value={newStreamChoice}
                  onChange={(e) =>
                    setNewStreamChoice(
                      e.target.value as (typeof STREAM_PRESET_OPTIONS)[number]
                    )
                  }
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                >
                  {STREAM_PRESET_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              </div>

              {newStreamChoice === "Custom" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="add-std-custom-stream"
                    className="text-xs font-medium text-foreground"
                  >
                    Custom stream
                  </label>
                  <input
                    id="add-std-custom-stream"
                    type="text"
                    value={newCustomStream}
                    onChange={(e) => setNewCustomStream(e.target.value)}
                    placeholder="e.g. Vocational"
                    className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="add-std-display"
                  className="text-xs font-medium text-foreground"
                >
                  Display name (editable later)
                </label>
                <input
                  id="add-std-display"
                  type="text"
                  value={newDisplayName}
                  onChange={(e) => setNewDisplayName(e.target.value)}
                  placeholder={autoNewDisplayName || "Display name"}
                  className="h-9 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40"
                />
              </div>

              <div className="rounded-md border border-border bg-muted/30 px-3 py-2 text-xs">
                <span className="text-muted-foreground">Auto-generated slug: </span>
                <span className="font-mono font-medium text-foreground">
                  {resolvedNewSlug || "—"}
                </span>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-border px-5 py-3">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowAddModal(false)}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={handleConfirmAddStandard}
                className="cursor-pointer"
              >
                Add row
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm Delete / Remove Column Modal */}
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="confirm-action-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
        >
          <div className="w-full max-w-sm rounded-xl border border-border bg-card p-5 shadow-xl space-y-4">
            <h2
              id="confirm-action-title"
              className="text-sm font-semibold text-foreground"
            >
              {confirmAction.type === "delete_standard"
                ? `Delete ${confirmAction.standard.name}?`
                : `Remove ${confirmAction.year} column?`}
            </h2>
            <p className="text-xs leading-relaxed text-muted-foreground">
              {confirmAction.type === "delete_standard"
                ? `This removes the row (${confirmAction.standard.id}) and all its fee entries from your unsaved matrix.`
                : `This column currently has ${confirmAction.nonNullCount} recorded fee value${confirmAction.nonNullCount === 1 ? "" : "s"}. Removing it will clear those values when you save.`}
            </p>
            <div className="flex items-center justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setConfirmAction(null)}
                className="cursor-pointer"
              >
                Cancel
              </Button>
              <Button
                type="button"
                variant="destructive"
                size="sm"
                onClick={() => {
                  if (confirmAction.type === "delete_standard") {
                    executeDeleteStandard(confirmAction.standard.id);
                  } else {
                    executeRemoveYear(confirmAction.colIndex);
                  }
                }}
                className="cursor-pointer"
              >
                {confirmAction.type === "delete_standard"
                  ? "Delete standard"
                  : "Remove column"}
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Concurrent Edit Conflict Resolution Dialog */}
      {conflictServerSchedule && (
        <MatrixConflictDialog
          localYears={years}
          localStandards={standards}
          localNotes={parsedNotes}
          serverSchedule={conflictServerSchedule}
          saving={saving}
          onClose={() => setConflictServerSchedule(null)}
          onKeepTheirs={handleKeepTheirs}
          onKeepMine={() =>
            void saveMatrix({
              overrideUpdatedAt: conflictServerSchedule.updatedAt,
              forceOverwrite: true,
            })
          }
          onApplyMerge={(merged) =>
            void saveMatrix({
              overrideUpdatedAt: conflictServerSchedule.updatedAt,
              forceOverwrite: true,
              customPayload: merged,
            })
          }
        />
      )}
    </div>
  );
}
