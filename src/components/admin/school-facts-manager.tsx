"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  History,
  RotateCcw,
  Save,
} from "lucide-react";
import {
  upsertSchoolFactsAction,
  type UpsertSchoolFactsConflict,
} from "@/app/admin/actions/school-facts-actions";
import {
  ACADEMIC_YEAR_REGEX,
  FACT_SOURCE_LABELS,
  FACT_SOURCE_OPTIONS,
  normalizeActivities,
  resolvePtrFromInputs,
} from "@/lib/schemas/school-facts";
import {
  ALL_FACT_FIELD_CONFIGS,
  DATA_FIELD_KEYS,
  FACT_EDITOR_SECTIONS,
  findCrossSourceConflicts,
  isDataFieldKey,
  validateSingleNumericField,
  validateSingleUrl,
  type CrossSourceConflictOption,
} from "@/lib/schemas/school-facts-editor";
import type {
  FactSource,
  NotApplicableFieldKey,
  PreservedAlternateValue,
  SchoolFactFieldKey,
  SchoolFactsFields,
  SchoolFactsRecord,
  SchoolFactsVersionSnapshot,
} from "@/types";
import { FactsFieldRow } from "./facts/facts-field-row";
import {
  FactsConflictPanel,
  type ConflictFieldChoice,
} from "./facts/facts-conflict-panel";
import { FactsPastePanel } from "./facts/facts-paste-panel";

type SavedFactWithVersions = SchoolFactsRecord & {
  versions: SchoolFactsVersionSnapshot[];
};

interface SchoolFactsManagerProps {
  schoolId: string;
  initialRecords: SavedFactWithVersions[];
  dbConfigured: boolean;
}

interface EditorDraft {
  academicYear: string;
  source: FactSource;
  sourceUrl: string;
  retrievedAt: string;
  lastVerifiedAt: string;
  values: Partial<Record<SchoolFactFieldKey, string>>;
  fieldSources: Partial<Record<SchoolFactFieldKey, FactSource>>;
  fieldSourceUrls: Partial<Record<SchoolFactFieldKey, string>>;
  notApplicable: Partial<Record<NotApplicableFieldKey, boolean>>;
  preservedAlternates: Partial<
    Record<SchoolFactFieldKey, PreservedAlternateValue[]>
  >;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function parseOptionalNum(raw: string | undefined): number | undefined {
  if (!raw) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : undefined;
}

function valueToRawString(
  val: SchoolFactsFields[SchoolFactFieldKey]
): string {
  if (val === undefined || val === null) return "";
  if (typeof val === "boolean") return val ? "true" : "false";
  if (Array.isArray(val)) return val.join(", ");
  return String(val);
}

function recordToDraft(rec: SchoolFactsRecord): EditorDraft {
  const values: Partial<Record<SchoolFactFieldKey, string>> = {};
  const fieldSources: Partial<Record<SchoolFactFieldKey, FactSource>> = {};
  const fieldSourceUrls: Partial<Record<SchoolFactFieldKey, string>> = {};

  for (const key of DATA_FIELD_KEYS) {
    const raw = valueToRawString(rec.fields[key]);
    if (raw !== "") values[key] = raw;
    if (rec.fieldSources?.[key]) fieldSources[key] = rec.fieldSources[key];
    if (rec.fieldSourceUrls?.[key]) {
      fieldSourceUrls[key] = rec.fieldSourceUrls[key];
    }
  }

  return {
    academicYear: rec.academicYear,
    source: rec.source,
    sourceUrl: rec.sourceUrl ?? "",
    retrievedAt: rec.retrievedAt.slice(0, 10),
    lastVerifiedAt: (rec.lastVerifiedAt ?? rec.retrievedAt).slice(0, 10),
    values,
    fieldSources,
    fieldSourceUrls,
    notApplicable: { ...(rec.notApplicable ?? {}) },
    preservedAlternates: structuredClone(rec.preservedAlternates ?? {}),
  };
}

function emptyDraft(academicYear: string, source: FactSource): EditorDraft {
  const today = todayIso();
  return {
    academicYear,
    source,
    sourceUrl: "",
    retrievedAt: today,
    lastVerifiedAt: today,
    values: {},
    fieldSources: {},
    fieldSourceUrls: {},
    notApplicable: {},
    preservedAlternates: {},
  };
}

function serializeDraft(draft: EditorDraft): string {
  return JSON.stringify({
    academicYear: draft.academicYear.trim(),
    source: draft.source,
    sourceUrl: draft.sourceUrl.trim(),
    retrievedAt: draft.retrievedAt.trim(),
    lastVerifiedAt: draft.lastVerifiedAt.trim(),
    values: Object.fromEntries(
      DATA_FIELD_KEYS.map((k) => [k, (draft.values[k] ?? "").trim()]).filter(
        ([, v]) => v !== ""
      )
    ),
    fieldSources: Object.fromEntries(
      DATA_FIELD_KEYS.map((k) => [k, draft.fieldSources[k]]).filter(
        ([, v]) => v !== undefined
      )
    ),
    fieldSourceUrls: Object.fromEntries(
      DATA_FIELD_KEYS.map((k) => [
        k,
        (draft.fieldSourceUrls[k] ?? "").trim(),
      ]).filter(([, v]) => v !== "")
    ),
    notApplicable: Object.fromEntries(
      Object.entries(draft.notApplicable).filter(([, v]) => v === true)
    ),
    preservedAlternates: draft.preservedAlternates,
  });
}

function draftToFieldsPayload(draft: EditorDraft): SchoolFactsFields {
  const fields: SchoolFactsFields = {};
  for (const cfg of ALL_FACT_FIELD_CONFIGS) {
    if (!isDataFieldKey(cfg.key)) continue;
    if (draft.notApplicable[cfg.key]) continue;
    const raw = (draft.values[cfg.key] ?? "").trim();
    if (!raw) continue;

    if (cfg.kind === "boolean") {
      if (raw === "true") (fields as Record<string, unknown>)[cfg.key] = true;
      else if (raw === "false") {
        (fields as Record<string, unknown>)[cfg.key] = false;
      }
    } else if (cfg.kind === "coed") {
      if (raw === "coed" || raw === "boys" || raw === "girls") {
        fields.coed = raw;
      }
    } else if (cfg.kind === "activities") {
      const normalized = normalizeActivities(
        raw
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean)
      );
      if (normalized) fields.activities = normalized;
    } else {
      const num = parseOptionalNum(raw);
      if (num !== undefined) {
        (fields as Record<string, unknown>)[cfg.key] = num;
      }
    }
  }
  return fields;
}

function findMatchingRecord(
  records: SavedFactWithVersions[],
  academicYear: string,
  source: FactSource
): SavedFactWithVersions | undefined {
  return records.find(
    (r) => r.academicYear === academicYear.trim() && r.source === source
  );
}

export function SchoolFactsManager({
  schoolId,
  initialRecords,
  dbConfigured,
}: SchoolFactsManagerProps) {
  const router = useRouter();
  const [records, setRecords] = useState<SavedFactWithVersions[]>(initialRecords);

  const initialRecord = initialRecords[0];
  const [draft, setDraft] = useState<EditorDraft>(() =>
    initialRecord ? recordToDraft(initialRecord) : emptyDraft("2025-26", "UDISE+")
  );
  const [baselineSerialized, setBaselineSerialized] = useState<string>(() =>
    serializeDraft(
      initialRecord
        ? recordToDraft(initialRecord)
        : emptyDraft("2025-26", "UDISE+")
    )
  );
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<string | null>(
    () => (initialRecord ? initialRecord.updatedAt : null)
  );

  const [pendingSwitch, setPendingSwitch] = useState<{
    label: string;
    apply: () => void;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [submitAttempted, setSubmitAttempted] = useState(false);
  const [serverFieldErrors, setServerFieldErrors] = useState<
    Record<string, string[]>
  >({});
  const [formError, setFormError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [conflict, setConflict] = useState<UpsertSchoolFactsConflict | null>(
    null
  );

  const currentSerialized = useMemo(() => serializeDraft(draft), [draft]);
  const isDirty = currentSerialized !== baselineSerialized;

  // Guard accidental navigation/tab close while unsaved changes exist
  useEffect(() => {
    if (!isDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [isDirty]);

  const loadDraftFromRecord = (rec: SchoolFactsRecord) => {
    const nextDraft = recordToDraft(rec);
    setDraft(nextDraft);
    setBaselineSerialized(serializeDraft(nextDraft));
    setExpectedUpdatedAt(rec.updatedAt);
    setSubmitAttempted(false);
    setServerFieldErrors({});
    setFormError(null);
    setWarnings([]);
    setSuccessMsg(null);
    setConflict(null);
    setPendingSwitch(null);
  };

  const loadBlankForTarget = (academicYear: string, source: FactSource) => {
    const nextDraft = emptyDraft(academicYear, source);
    setDraft(nextDraft);
    setBaselineSerialized(serializeDraft(nextDraft));
    setExpectedUpdatedAt(null);
    setSubmitAttempted(false);
    setServerFieldErrors({});
    setFormError(null);
    setWarnings([]);
    setSuccessMsg(null);
    setConflict(null);
    setPendingSwitch(null);
  };

  const requestSwitch = (label: string, apply: () => void) => {
    if (!isDirty) {
      apply();
      return;
    }
    setPendingSwitch({ label, apply });
  };

  const handleDiscardChanges = () => {
    const existing = findMatchingRecord(records, draft.academicYear, draft.source);
    if (existing) {
      loadDraftFromRecord(existing);
    } else {
      loadBlankForTarget(draft.academicYear, draft.source);
    }
  };

  const handleTargetChange = (nextYear: string, nextSource: FactSource) => {
    const matched = findMatchingRecord(records, nextYear, nextSource);
    const label = `${nextYear} · ${FACT_SOURCE_LABELS[nextSource]}`;
    requestSwitch(label, () => {
      if (matched) {
        loadDraftFromRecord(matched);
      } else {
        loadBlankForTarget(nextYear, nextSource);
      }
    });
  };

  // Client-side live inline validation
  const clientFieldErrors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (!ACADEMIC_YEAR_REGEX.test(draft.academicYear.trim())) {
      errs.academicYear = 'Use format "YYYY-YY" (e.g. "2025-26").';
    }
    if (!draft.retrievedAt.trim() || Number.isNaN(Date.parse(draft.retrievedAt))) {
      errs.retrievedAt = "Enter a valid retrieved date.";
    }
    if (
      draft.lastVerifiedAt.trim() &&
      Number.isNaN(Date.parse(draft.lastVerifiedAt))
    ) {
      errs.lastVerifiedAt = "Enter a valid last-verified date.";
    }
    const docUrlErr = validateSingleUrl(draft.sourceUrl);
    if (docUrlErr) errs.sourceUrl = docUrlErr;

    for (const cfg of ALL_FACT_FIELD_CONFIGS) {
      if (!isDataFieldKey(cfg.key)) continue;
      if (draft.notApplicable[cfg.key]) continue;
      const raw = draft.values[cfg.key] ?? "";
      if (
        cfg.kind === "int" ||
        cfg.kind === "decimal" ||
        cfg.kind === "pct" ||
        cfg.kind === "ptr" ||
        cfg.kind === "year"
      ) {
        const err = validateSingleNumericField(cfg.kind, raw);
        if (err) errs[`fields.${cfg.key}`] = err;
      }
      const fieldUrlErr = validateSingleUrl(draft.fieldSourceUrls[cfg.key] ?? "");
      if (fieldUrlErr) errs[`fieldSourceUrls.${cfg.key}`] = fieldUrlErr;
    }
    return errs;
  }, [draft]);

  const combinedFieldError = (key: string): string | undefined => {
    if (clientFieldErrors[key]) return clientFieldErrors[key];
    return serverFieldErrors[key]?.[0];
  };

  const inlineErrorCount = useMemo(() => {
    const allKeys = new Set([
      ...Object.keys(clientFieldErrors),
      ...Object.keys(serverFieldErrors),
    ]);
    return allKeys.size;
  }, [clientFieldErrors, serverFieldErrors]);

  // PTR live preview
  const ptrOutcome = useMemo(() => {
    return resolvePtrFromInputs({
      enrolmentTotal: draft.notApplicable.enrolmentTotal
        ? undefined
        : parseOptionalNum(draft.values.enrolmentTotal),
      teachersTotal: draft.notApplicable.teachersTotal
        ? undefined
        : parseOptionalNum(draft.values.teachersTotal),
      suppliedPtr: draft.notApplicable.ptr
        ? undefined
        : parseOptionalNum(draft.values.ptr),
    });
  }, [draft.values, draft.notApplicable]);

  // Cross-source conflicts for the current academic year
  const activeFieldsPreview = useMemo(() => draftToFieldsPayload(draft), [draft]);
  const crossSourceConflicts = useMemo(() => {
    const yearRecords = records.filter(
      (r) => r.academicYear === draft.academicYear.trim()
    );
    return findCrossSourceConflicts({
      academicYear: draft.academicYear.trim(),
      yearRecords,
      activeSource: draft.source,
      activeFields: activeFieldsPreview,
      activeFieldSources: draft.fieldSources,
      activeFieldSourceUrls: draft.fieldSourceUrls,
      activeDocSourceUrl: draft.sourceUrl,
      activeRetrievedAt: draft.retrievedAt,
      activePreservedAlternates: draft.preservedAlternates,
    });
  }, [records, draft, activeFieldsPreview]);

  const conflictKeys = Object.keys(
    crossSourceConflicts
  ) as SchoolFactFieldKey[];

  const availableYears = useMemo(() => {
    const set = new Set<string>(["2025-26", "2024-25", "2023-24"]);
    for (const r of records) {
      if (r.academicYear) set.add(r.academicYear);
    }
    if (draft.academicYear.trim()) set.add(draft.academicYear.trim());
    return Array.from(set).sort((a, b) => b.localeCompare(a, "en"));
  }, [records, draft.academicYear]);

  const updateFieldValue = (key: SchoolFactFieldKey, val: string) => {
    setDraft((prev) => {
      const nextValues = { ...prev.values };
      if (val === "") {
        delete nextValues[key];
      } else {
        nextValues[key] = val;
      }
      return { ...prev, values: nextValues };
    });
    setServerFieldErrors((prev) => {
      const next = { ...prev };
      delete next[`fields.${key}`];
      return next;
    });
    setSuccessMsg(null);
  };

  const updateFieldSource = (key: SchoolFactFieldKey, src: FactSource) => {
    setDraft((prev) => ({
      ...prev,
      fieldSources: { ...prev.fieldSources, [key]: src },
    }));
    setSuccessMsg(null);
  };

  const updateFieldSourceUrl = (key: SchoolFactFieldKey, url: string) => {
    setDraft((prev) => {
      const nextUrls = { ...prev.fieldSourceUrls };
      if (!url) {
        delete nextUrls[key];
      } else {
        nextUrls[key] = url;
      }
      return { ...prev, fieldSourceUrls: nextUrls };
    });
    setServerFieldErrors((prev) => {
      const next = { ...prev };
      delete next[`fieldSourceUrls.${key}`];
      return next;
    });
    setSuccessMsg(null);
  };

  const updateNotApplicable = (key: NotApplicableFieldKey, na: boolean) => {
    setDraft((prev) => {
      const nextNa = { ...prev.notApplicable };
      const nextValues = { ...prev.values };
      if (na) {
        nextNa[key] = true;
        // Clearing to undefined (never 0) when marked not applicable
        if (isDataFieldKey(key)) {
          delete nextValues[key];
        }
      } else {
        delete nextNa[key];
      }
      return { ...prev, notApplicable: nextNa, values: nextValues };
    });
    setSuccessMsg(null);
  };

  const handleSelectConflictPrimary = (
    key: SchoolFactFieldKey,
    chosen: CrossSourceConflictOption
  ) => {
    const allOptions = crossSourceConflicts[key] ?? [];
    setDraft((prev) => {
      const nonPrimary = allOptions
        .filter((opt) => opt.source !== chosen.source && opt.value !== undefined)
        .map((opt) => ({
          source: opt.source,
          value: opt.value,
          ...(opt.sourceUrl ? { sourceUrl: opt.sourceUrl } : {}),
          ...(opt.retrievedAt ? { retrievedAt: opt.retrievedAt } : {}),
        }));

      const nextPreserved = { ...prev.preservedAlternates };
      if (nonPrimary.length > 0) {
        nextPreserved[key] = nonPrimary;
      }

      const nextValues = { ...prev.values };
      const rawChosen = valueToRawString(chosen.value);
      if (rawChosen === "") {
        delete nextValues[key];
      } else {
        nextValues[key] = rawChosen;
      }

      const nextUrls = { ...prev.fieldSourceUrls };
      if (chosen.sourceUrl) {
        nextUrls[key] = chosen.sourceUrl;
      }

      const nextNa = { ...prev.notApplicable };
      delete nextNa[key];

      return {
        ...prev,
        values: nextValues,
        fieldSources: { ...prev.fieldSources, [key]: chosen.source },
        fieldSourceUrls: nextUrls,
        notApplicable: nextNa,
        preservedAlternates: nextPreserved,
      };
    });
    setSuccessMsg(null);
  };

  const handleApplyPasted = (
    matched: Partial<Record<SchoolFactFieldKey, string>>
  ) => {
    setDraft((prev) => {
      const nextValues = { ...prev.values };
      const nextNa = { ...prev.notApplicable };
      for (const [k, v] of Object.entries(matched)) {
        const fieldKey = k as SchoolFactFieldKey;
        if (v !== undefined && v !== "") {
          nextValues[fieldKey] = v;
          delete nextNa[fieldKey];
        }
      }
      return { ...prev, values: nextValues, notApplicable: nextNa };
    });
    setSuccessMsg(null);
  };

  const executeSave = async (
    draftToSave: EditorDraft,
    overrideExpectedUpdatedAt: string | null
  ) => {
    setSaving(true);
    setFormError(null);
    setSuccessMsg(null);
    setWarnings([]);
    setServerFieldErrors({});

    try {
      const fieldsPayload = draftToFieldsPayload(draftToSave);
      const fieldSourcesPayload: Partial<Record<SchoolFactFieldKey, FactSource>> =
        {};
      for (const key of Object.keys(fieldsPayload) as SchoolFactFieldKey[]) {
        fieldSourcesPayload[key] =
          draftToSave.fieldSources[key] ?? draftToSave.source;
      }

      // Preserve any existing alternate values if current primary differs
      const preservedPayload = structuredClone(draftToSave.preservedAlternates);
      for (const key of Object.keys(crossSourceConflicts) as SchoolFactFieldKey[]) {
        const options = crossSourceConflicts[key] ?? [];
        const activeSrc = fieldSourcesPayload[key] ?? draftToSave.source;
        const otherOpts = options.filter(
          (opt) => opt.source !== activeSrc && opt.value !== undefined
        );
        if (otherOpts.length > 0 && !preservedPayload[key]?.length) {
          preservedPayload[key] = otherOpts.map((opt) => ({
            source: opt.source,
            value: opt.value,
            ...(opt.sourceUrl ? { sourceUrl: opt.sourceUrl } : {}),
            ...(opt.retrievedAt ? { retrievedAt: opt.retrievedAt } : {}),
          }));
        }
      }

      const res = await upsertSchoolFactsAction({
        schoolId,
        academicYear: draftToSave.academicYear.trim(),
        source: draftToSave.source,
        sourceUrl: draftToSave.sourceUrl.trim(),
        retrievedAt: draftToSave.retrievedAt.trim(),
        lastVerifiedAt: draftToSave.lastVerifiedAt.trim(),
        expectedUpdatedAt: overrideExpectedUpdatedAt,
        fields: fieldsPayload,
        fieldSources: fieldSourcesPayload,
        fieldSourceUrls: draftToSave.fieldSourceUrls,
        preservedAlternates: preservedPayload as Record<
          string,
          Array<{
            source: FactSource;
            value: number | boolean | string | string[];
            sourceUrl?: string;
            retrievedAt?: string;
          }>
        >,
        notApplicable: draftToSave.notApplicable,
      });

      if (res.code === "CONFLICT" && res.conflict) {
        setConflict(res.conflict);
        setFormError(res.error ?? "Concurrent edit conflict detected.");
        return;
      }

      if (!res.ok || !res.data) {
        if (res.fieldErrors) {
          const normalizedErrors: Record<string, string[]> = {};
          for (const [k, v] of Object.entries(res.fieldErrors)) {
            if (v && v.length > 0) normalizedErrors[k] = v;
          }
          setServerFieldErrors(normalizedErrors);
        }
        setFormError(
          res.error ?? "Please fix the inline validation errors before saving."
        );
        return;
      }

      const savedRecord = res.data.record;
      const savedDraft = recordToDraft(savedRecord);
      setDraft(savedDraft);
      setBaselineSerialized(serializeDraft(savedDraft));
      setExpectedUpdatedAt(savedRecord.updatedAt);
      setConflict(null);
      setSubmitAttempted(false);
      setWarnings(res.data.warnings);
      setSuccessMsg(
        res.data.previousVersionArchived
          ? `Saved ${savedRecord.academicYear} · ${FACT_SOURCE_LABELS[savedRecord.source]} (v${savedRecord.version}; previous snapshot archived). Existing reviews were not affected.`
          : `Created ${savedRecord.academicYear} · ${FACT_SOURCE_LABELS[savedRecord.source]} (v${savedRecord.version}). Existing reviews were not affected.`
      );

      setRecords((prev) => {
        const exists = prev.some((r) => r.id === savedRecord.id);
        if (exists) {
          return prev.map((r) =>
            r.id === savedRecord.id
              ? { ...savedRecord, versions: r.versions }
              : r
          );
        }
        return [{ ...savedRecord, versions: [] }, ...prev].sort((a, b) =>
          b.academicYear.localeCompare(a.academicYear, "en")
        );
      });

      router.refresh();
    } catch {
      setFormError("Network error while saving school facts.");
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setSubmitAttempted(true);
    setSuccessMsg(null);

    if (Object.keys(clientFieldErrors).length > 0) {
      const firstKey = Object.keys(clientFieldErrors)[0]!;
      const rowKey = firstKey
        .replace(/^fields\./, "")
        .replace(/^fieldSourceUrls\./, "");
      const el = document.getElementById(`fact-row-${rowKey}`);
      el?.scrollIntoView({ behavior: "smooth", block: "center" });
      setFormError(
        `Fix ${Object.keys(clientFieldErrors).length} inline validation issue${
          Object.keys(clientFieldErrors).length === 1 ? "" : "s"
        } highlighted below before saving.`
      );
      return;
    }

    await executeSave(draft, expectedUpdatedAt);
  };

  const handleResolveConflictChoices = async (
    choices: Record<string, ConflictFieldChoice>
  ) => {
    if (!conflict) return;
    const server = conflict.serverRecord;
    const merged: EditorDraft = structuredClone(draft);

    if (choices.sourceUrl === "server") merged.sourceUrl = server.sourceUrl ?? "";
    if (choices.retrievedAt === "server") {
      merged.retrievedAt = server.retrievedAt.slice(0, 10);
    }
    if (choices.lastVerifiedAt === "server") {
      merged.lastVerifiedAt = (
        server.lastVerifiedAt ?? server.retrievedAt
      ).slice(0, 10);
    }

    for (const cfg of ALL_FACT_FIELD_CONFIGS) {
      if (cfg.kind === "na_only") {
        if (choices[`na:${cfg.key}`] === "server") {
          if (server.notApplicable?.[cfg.key]) {
            merged.notApplicable[cfg.key] = true;
          } else {
            delete merged.notApplicable[cfg.key];
          }
        }
        continue;
      }

      const key = cfg.key as SchoolFactFieldKey;
      if (choices[key] === "server") {
        const sRaw = valueToRawString(server.fields[key]);
        if (sRaw === "") {
          delete merged.values[key];
        } else {
          merged.values[key] = sRaw;
        }
        if (server.fieldSources?.[key]) {
          merged.fieldSources[key] = server.fieldSources[key];
        } else {
          delete merged.fieldSources[key];
        }
        if (server.fieldSourceUrls?.[key]) {
          merged.fieldSourceUrls[key] = server.fieldSourceUrls[key];
        } else {
          delete merged.fieldSourceUrls[key];
        }
        if (server.notApplicable?.[key]) {
          merged.notApplicable[key] = true;
        } else {
          delete merged.notApplicable[key];
        }
      }
    }

    setDraft(merged);
    await executeSave(merged, server.updatedAt);
  };

  const handleLoadServerFromConflict = () => {
    if (!conflict) return;
    const sRec = conflict.serverRecord;
    setRecords((prev) => {
      const exists = prev.some((r) => r.id === sRec.id);
      if (exists) {
        return prev.map((r) =>
          r.id === sRec.id ? { ...sRec, versions: r.versions } : r
        );
      }
      return [{ ...sRec, versions: [] }, ...prev];
    });
    loadDraftFromRecord(sRec);
  };

  const handleForceOverwrite = async () => {
    if (!conflict) return;
    await executeSave(draft, conflict.serverRecord.updatedAt);
  };

  return (
    <div className="space-y-6 pb-16">
      {!dbConfigured && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Firestore is not connected on this server. Configure Firebase Admin
          credentials in <code className="font-mono">.env.example</code> to save
          or load live <code className="font-mono">schoolFacts</code> documents.
        </div>
      )}

      {/* Existing saved documents */}
      <section className="rounded-lg border border-border bg-card">
        <div className="border-b border-border px-5 py-3.5">
          <h2 className="text-sm font-semibold text-foreground">
            Stored fact documents ({records.length})
          </h2>
          <p className="text-xs text-muted-foreground">
            Stored separately per source at{" "}
            <code className="font-mono">
              schoolFacts/{"{schoolId}_{academicYear}_{source}"}
            </code>
            . Editing facts never modifies parent reviews.
          </p>
        </div>

        {records.length === 0 ? (
          <p className="px-5 py-5 text-sm text-muted-foreground">
            No school facts documents stored yet. Enter values below and click
            Save.
          </p>
        ) : (
          <ul className="divide-y divide-border">
            {records.map((rec) => {
              const isActive =
                rec.academicYear === draft.academicYear.trim() &&
                rec.source === draft.source;
              return (
                <li
                  key={rec.id}
                  className={`px-5 py-3.5 space-y-2 ${isActive ? "bg-muted/30" : ""}`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="space-y-0.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-mono text-xs font-medium text-foreground">
                          {rec.academicYear} · {FACT_SOURCE_LABELS[rec.source]}
                        </p>
                        <span className="font-mono text-[10px] text-muted-foreground">
                          v{rec.version ?? 1}
                        </span>
                        {isActive && (
                          <span className="rounded border border-foreground/20 bg-background px-1.5 py-0.5 font-mono text-[10px] font-medium text-foreground">
                            Editing
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-muted-foreground">
                        Retrieved {rec.retrievedAt.slice(0, 10)}
                        {rec.lastVerifiedAt
                          ? ` · Verified ${rec.lastVerifiedAt.slice(0, 10)}`
                          : ""}{" "}
                        · Updated {rec.updatedAt.slice(0, 16).replace("T", " ")}Z
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        requestSwitch(
                          `${rec.academicYear} · ${FACT_SOURCE_LABELS[rec.source]}`,
                          () => loadDraftFromRecord(rec)
                        )
                      }
                      className="inline-flex h-8 items-center rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
                    >
                      {isActive ? "Reload from saved" : "Load into editor"}
                    </button>
                  </div>

                  {rec.ptrFlagged && (
                    <p className="flex items-center gap-1.5 text-xs text-amber-800">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      {rec.ptrFlagReason ?? "PTR flagged for admin review."}
                    </p>
                  )}

                  {rec.versions.length > 0 && (
                    <details className="group text-xs">
                      <summary className="inline-flex cursor-pointer items-center gap-1 text-muted-foreground hover:text-foreground">
                        <History className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>
                          Version history ({rec.versions.length} archived)
                        </span>
                        <ChevronDown
                          className="h-3 w-3 transition-transform group-open:rotate-180"
                          aria-hidden="true"
                        />
                      </summary>
                      <ul className="mt-2 space-y-1 border-l border-border pl-3 font-mono text-[11px] text-muted-foreground">
                        {rec.versions.map((v) => (
                          <li key={v.version}>
                            v{v.version} · archived {v.savedAt.slice(0, 19)}Z
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {/* Inline unsaved-switch confirmation banner (no window.confirm) */}
      {pendingSwitch && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950"
        >
          <p className="font-medium">
            You have unsaved changes. Discard them and switch to{" "}
            <span className="font-mono">{pendingSwitch.label}</span>?
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={pendingSwitch.apply}
              className="inline-flex h-7 items-center rounded-md bg-amber-900 px-3 font-medium text-white hover:bg-amber-950"
            >
              Discard &amp; switch
            </button>
            <button
              type="button"
              onClick={() => setPendingSwitch(null)}
              className="inline-flex h-7 items-center rounded-md border border-amber-300 bg-background px-3 font-medium text-amber-950 hover:bg-amber-100"
            >
              Keep editing
            </button>
          </div>
        </div>
      )}

      {/* Concurrent-edit conflict resolution panel */}
      {conflict && (
        <FactsConflictPanel
          conflict={conflict}
          busy={saving}
          onLoadServer={handleLoadServerFromConflict}
          onResolveWithChoices={handleResolveConflictChoices}
          onForceOverwrite={handleForceOverwrite}
          onDismiss={() => setConflict(null)}
        />
      )}

      {/* Paste helper */}
      <FactsPastePanel onApplyParsed={handleApplyPasted} />

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        {/* Sticky editor bar with unsaved indicator, section jump nav, and explicit Save */}
        <div className="sticky top-0 z-20 rounded-lg border border-border bg-card/95 backdrop-blur-sm shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-5 py-3">
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-xs font-medium text-foreground">
                {draft.academicYear} · {FACT_SOURCE_LABELS[draft.source]}
              </span>
              {isDirty ? (
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-900"
                >
                  <span
                    className="h-1.5 w-1.5 rounded-full bg-amber-600"
                    aria-hidden="true"
                  />
                  Unsaved changes
                </span>
              ) : (
                <span className="text-[11px] text-muted-foreground">
                  All changes saved
                </span>
              )}
              {conflictKeys.length > 0 && (
                <a
                  href={`#fact-row-${conflictKeys[0]}`}
                  className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-800 underline underline-offset-2"
                >
                  <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                  {conflictKeys.length} source conflict
                  {conflictKeys.length === 1 ? "" : "s"}
                </a>
              )}
              {(submitAttempted || Object.keys(serverFieldErrors).length > 0) &&
                inlineErrorCount > 0 && (
                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-destructive">
                    <AlertCircle className="h-3 w-3" aria-hidden="true" />
                    {inlineErrorCount} validation issue
                    {inlineErrorCount === 1 ? "" : "s"}
                  </span>
                )}
            </div>

            <div className="flex items-center gap-2">
              {isDirty && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleDiscardChanges}
                  className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  Discard
                </button>
              )}
              <button
                type="submit"
                disabled={saving || !dbConfigured}
                className="inline-flex h-8 items-center gap-1.5 rounded-md bg-primary px-3.5 text-xs font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
              >
                <Save className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{saving ? "Saving..." : "Save school facts"}</span>
              </button>
            </div>
          </div>

          <nav
            aria-label="Fact editor sections"
            className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-5 py-2 text-xs text-muted-foreground"
          >
            {FACT_EDITOR_SECTIONS.map((sec) => (
              <a
                key={sec.id}
                href={`#section-${sec.id}`}
                className="hover:text-foreground hover:underline underline-offset-4 whitespace-nowrap"
              >
                {sec.title}
              </a>
            ))}
          </nav>
        </div>

        {/* Record metadata card */}
        <section className="rounded-lg border border-border bg-card p-5 space-y-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Record scope &amp; verification metadata
            </h2>
            <p className="text-xs text-muted-foreground">
              Clearing any field sets it to{" "}
              <code className="font-mono">undefined</code>, never{" "}
              <code className="font-mono">0</code>.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">Academic year</span>
              <input
                type="text"
                list="academic-year-options"
                placeholder="2025-26"
                value={draft.academicYear}
                onChange={(e) => {
                  const val = e.target.value;
                  if (ACADEMIC_YEAR_REGEX.test(val.trim())) {
                    handleTargetChange(val.trim(), draft.source);
                  } else {
                    setDraft((prev) => ({ ...prev, academicYear: val }));
                  }
                }}
                aria-invalid={Boolean(combinedFieldError("academicYear"))}
                className={`h-9 w-full rounded-md border bg-background px-3 font-mono text-sm ${
                  combinedFieldError("academicYear")
                    ? "border-destructive"
                    : "border-input"
                }`}
              />
              <datalist id="academic-year-options">
                {availableYears.map((yr) => (
                  <option key={yr} value={yr} />
                ))}
              </datalist>
              {combinedFieldError("academicYear") && (
                <span className="block text-[11px] font-medium text-destructive">
                  {combinedFieldError("academicYear")}
                </span>
              )}
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">
                Document source
              </span>
              <select
                value={draft.source}
                onChange={(e) =>
                  handleTargetChange(
                    draft.academicYear.trim(),
                    e.target.value as FactSource
                  )
                }
                className="h-9 w-full rounded-md border border-input bg-background px-2.5 text-sm"
              >
                {FACT_SOURCE_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {FACT_SOURCE_LABELS[opt]}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">Retrieved date</span>
              <input
                type="date"
                value={draft.retrievedAt}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, retrievedAt: e.target.value }))
                }
                aria-invalid={Boolean(combinedFieldError("retrievedAt"))}
                className={`h-9 w-full rounded-md border bg-background px-2.5 text-sm ${
                  combinedFieldError("retrievedAt")
                    ? "border-destructive"
                    : "border-input"
                }`}
              />
              {combinedFieldError("retrievedAt") && (
                <span className="block text-[11px] font-medium text-destructive">
                  {combinedFieldError("retrievedAt")}
                </span>
              )}
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">
                Last verified date
              </span>
              <input
                type="date"
                value={draft.lastVerifiedAt}
                onChange={(e) =>
                  setDraft((prev) => ({
                    ...prev,
                    lastVerifiedAt: e.target.value,
                  }))
                }
                aria-invalid={Boolean(combinedFieldError("lastVerifiedAt"))}
                className={`h-9 w-full rounded-md border bg-background px-2.5 text-sm ${
                  combinedFieldError("lastVerifiedAt")
                    ? "border-destructive"
                    : "border-input"
                }`}
              />
              {combinedFieldError("lastVerifiedAt") && (
                <span className="block text-[11px] font-medium text-destructive">
                  {combinedFieldError("lastVerifiedAt")}
                </span>
              )}
            </label>

            <label className="block space-y-1 text-xs">
              <span className="font-medium text-foreground">
                Default source URL
              </span>
              <input
                type="url"
                placeholder="https://..."
                value={draft.sourceUrl}
                onChange={(e) =>
                  setDraft((prev) => ({ ...prev, sourceUrl: e.target.value }))
                }
                aria-invalid={Boolean(combinedFieldError("sourceUrl"))}
                className={`h-9 w-full rounded-md border bg-background px-2.5 text-sm ${
                  combinedFieldError("sourceUrl")
                    ? "border-destructive"
                    : "border-input"
                }`}
              />
              {combinedFieldError("sourceUrl") && (
                <span className="block text-[11px] font-medium text-destructive">
                  {combinedFieldError("sourceUrl")}
                </span>
              )}
            </label>
          </div>
        </section>

        {/* All 8 grouped sections */}
        {FACT_EDITOR_SECTIONS.map((section) => (
          <section
            key={section.id}
            id={`section-${section.id}`}
            className="scroll-mt-32 rounded-lg border border-border bg-card overflow-hidden"
          >
            <div className="border-b border-border bg-muted/20 px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">
                {section.title}
              </h2>
              <p className="text-xs text-muted-foreground">
                {section.description}
              </p>
            </div>

            {/* Desktop column headers */}
            <div className="hidden lg:grid lg:grid-cols-12 lg:gap-3 border-b border-border bg-muted/10 px-5 py-2 font-mono text-[10px] uppercase tracking-wider text-muted-foreground">
              <span className="lg:col-span-3">Field</span>
              <span className="lg:col-span-3">Value</span>
              <span className="lg:col-span-2">Source</span>
              <span className="lg:col-span-3">Source URL (optional)</span>
              <span className="lg:col-span-1 text-right">N/A</span>
            </div>

            <div className="divide-y divide-border">
              {section.fields.map((cfg) => {
                const isData = isDataFieldKey(cfg.key);
                const dataKey = isData ? (cfg.key as SchoolFactFieldKey) : null;

                let ptrPreviewText: string | undefined;
                let ptrPreviewFlagged = false;
                if (cfg.key === "ptr" && !draft.notApplicable.ptr) {
                  if (ptrOutcome.flagged) {
                    ptrPreviewText = ptrOutcome.reason;
                    ptrPreviewFlagged = true;
                  } else if (ptrOutcome.ptr !== undefined) {
                    ptrPreviewText = `Will store ${ptrOutcome.ptr}:1 (${
                      ptrOutcome.computed ? "auto-computed" : "source-tagged"
                    })`;
                  }
                }

                return (
                  <FactsFieldRow
                    key={cfg.key}
                    config={cfg}
                    value={dataKey ? (draft.values[dataKey] ?? "") : ""}
                    source={
                      dataKey
                        ? (draft.fieldSources[dataKey] ?? draft.source)
                        : draft.source
                    }
                    sourceUrl={
                      dataKey ? (draft.fieldSourceUrls[dataKey] ?? "") : ""
                    }
                    notApplicable={Boolean(draft.notApplicable[cfg.key])}
                    inlineError={
                      dataKey
                        ? combinedFieldError(`fields.${dataKey}`)
                        : undefined
                    }
                    urlError={
                      dataKey
                        ? combinedFieldError(`fieldSourceUrls.${dataKey}`)
                        : undefined
                    }
                    ptrPreviewText={ptrPreviewText}
                    ptrPreviewFlagged={ptrPreviewFlagged}
                    conflictOptions={
                      dataKey ? crossSourceConflicts[dataKey] : undefined
                    }
                    preservedAlternates={
                      dataKey ? draft.preservedAlternates[dataKey] : undefined
                    }
                    onValueChange={(val) => {
                      if (dataKey) updateFieldValue(dataKey, val);
                    }}
                    onClearValue={() => {
                      if (dataKey) updateFieldValue(dataKey, "");
                    }}
                    onSourceChange={(src) => {
                      if (dataKey) updateFieldSource(dataKey, src);
                    }}
                    onSourceUrlChange={(url) => {
                      if (dataKey) updateFieldSourceUrl(dataKey, url);
                    }}
                    onNotApplicableChange={(na) =>
                      updateNotApplicable(cfg.key, na)
                    }
                    onSelectConflictPrimary={(opt) => {
                      if (dataKey) handleSelectConflictPrimary(dataKey, opt);
                    }}
                  />
                );
              })}
            </div>
          </section>
        ))}

        {/* Status messages & bottom explicit save */}
        {formError && (
          <p
            role="alert"
            className="flex items-center gap-2 rounded-md border border-destructive/30 bg-destructive/10 px-4 py-3 text-xs font-medium text-destructive"
          >
            <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{formError}</span>
          </p>
        )}

        {warnings.length > 0 && (
          <div className="space-y-1 rounded-md border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900">
            {warnings.map((w) => (
              <p key={w}>{w}</p>
            ))}
          </div>
        )}

        {successMsg && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-md border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800"
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{successMsg}</span>
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-5 py-4">
          <p className="text-xs text-muted-foreground">
            {isDirty
              ? "You have unsaved changes — click Save school facts to persist them."
              : "No unsaved changes."}
          </p>
          <div className="flex items-center gap-2">
            {isDirty && (
              <button
                type="button"
                disabled={saving}
                onClick={handleDiscardChanges}
                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-muted disabled:opacity-50"
              >
                Discard changes
              </button>
            )}
            <button
              type="submit"
              disabled={saving || !dbConfigured}
              className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-primary px-4 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
            >
              <Save className="h-4 w-4" aria-hidden="true" />
              <span>{saving ? "Saving..." : "Save school facts"}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
