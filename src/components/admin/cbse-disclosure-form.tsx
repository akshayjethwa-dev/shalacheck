"use client";

import { useState } from "react";
import Link from "next/link";
import { CheckCircle2, ExternalLink, Loader2, Save, XCircle } from "lucide-react";
import { upsertSchoolFactsAction } from "@/app/admin/actions/school-facts-actions";
import type {
  CbseBoardResultYear,
  FeeSchedule,
  SchoolFactsRecord,
} from "@/types";

interface CbseDisclosureFormProps {
  schoolId: string;
  schoolName: string;
  existingRecords: SchoolFactsRecord[];
  feeSchedules: FeeSchedule[];
  defaultDisclosureUrl?: string;
  dbConfigured: boolean;
}

function parseOptionalInt(raw: string): number | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? Math.trunc(n) : undefined;
}

function parseOptionalNum(raw: string): number | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

function defaultThreeYearRows(
  existing?: CbseBoardResultYear[]
): Array<{ year: string; class10PassPct: string; class12PassPct: string }> {
  const currentYear = 2025;
  const seeded = [0, 1, 2].map((offset) => {
    const start = currentYear - offset;
    const label = `${start}-${String((start + 1) % 100).padStart(2, "0")}`;
    return { year: label, class10PassPct: "", class12PassPct: "" };
  });

  if (!existing || existing.length === 0) return seeded;
  return [0, 1, 2].map((idx) => {
    const row = existing[idx];
    if (!row) return seeded[idx]!;
    return {
      year: row.year,
      class10PassPct:
        row.class10PassPct !== undefined ? String(row.class10PassPct) : "",
      class12PassPct:
        row.class12PassPct !== undefined ? String(row.class12PassPct) : "",
    };
  });
}

export function CbseDisclosureForm({
  schoolId,
  schoolName,
  existingRecords,
  feeSchedules,
  defaultDisclosureUrl = "",
  dbConfigured,
}: CbseDisclosureFormProps) {
  const latestCbse = existingRecords.find((r) => r.source === "CBSE_DISCLOSURE");
  const initialYear = latestCbse?.academicYear ?? "2025-26";

  const [academicYear, setAcademicYear] = useState(initialYear);
  const [sourceUrl, setSourceUrl] = useState(
    latestCbse?.sourceUrl ?? defaultDisclosureUrl
  );
  const [lastVerifiedAt, setLastVerifiedAt] = useState(
    (latestCbse?.lastVerifiedAt ?? new Date().toISOString()).slice(0, 10)
  );
  const [expectedUpdatedAt, setExpectedUpdatedAt] = useState<string | null>(
    latestCbse?.updatedAt ?? null
  );

  // Infrastructure & mandatory facilities
  const [campusAreaSqm, setCampusAreaSqm] = useState(
    latestCbse?.fields.campusAreaSqm !== undefined
      ? String(latestCbse.fields.campusAreaSqm)
      : ""
  );
  const [classrooms, setClassrooms] = useState(
    latestCbse?.fields.classrooms !== undefined
      ? String(latestCbse.fields.classrooms)
      : ""
  );
  const [labs, setLabs] = useState(
    latestCbse?.fields.labs !== undefined ? String(latestCbse.fields.labs) : ""
  );
  const [library, setLibrary] = useState(
    latestCbse?.fields.library === true
      ? "yes"
      : latestCbse?.fields.library === false
        ? "no"
        : ""
  );
  const [internet, setInternet] = useState(
    latestCbse?.fields.internet === true
      ? "yes"
      : latestCbse?.fields.internet === false
        ? "no"
        : ""
  );
  const [toiletsBoys, setToiletsBoys] = useState(
    latestCbse?.fields.toiletsBoys !== undefined
      ? String(latestCbse.fields.toiletsBoys)
      : ""
  );
  const [toiletsGirls, setToiletsGirls] = useState(
    latestCbse?.fields.toiletsGirls !== undefined
      ? String(latestCbse.fields.toiletsGirls)
      : ""
  );
  const [toiletsCWSN, setToiletsCWSN] = useState(
    latestCbse?.fields.toiletsCWSN !== undefined
      ? String(latestCbse.fields.toiletsCWSN)
      : ""
  );
  const [inspectionVideoUrl, setInspectionVideoUrl] = useState(
    latestCbse?.cbseDisclosure?.inspectionVideoUrl ?? ""
  );

  // Aggregate teacher counts & percentages ONLY (no individual teacher names)
  const [teachersTotal, setTeachersTotal] = useState(
    latestCbse?.fields.teachersTotal !== undefined
      ? String(latestCbse.fields.teachersTotal)
      : ""
  );
  const [teachersPgt, setTeachersPgt] = useState(
    latestCbse?.cbseDisclosure?.teacherCountsByCategory?.pgt !== undefined
      ? String(latestCbse.cbseDisclosure.teacherCountsByCategory.pgt)
      : ""
  );
  const [teachersTgt, setTeachersTgt] = useState(
    latestCbse?.cbseDisclosure?.teacherCountsByCategory?.tgt !== undefined
      ? String(latestCbse.cbseDisclosure.teacherCountsByCategory.tgt)
      : ""
  );
  const [teachersPrt, setTeachersPrt] = useState(
    latestCbse?.cbseDisclosure?.teacherCountsByCategory?.prt !== undefined
      ? String(latestCbse.cbseDisclosure.teacherCountsByCategory.prt)
      : ""
  );
  const [teachersNtt, setTeachersNtt] = useState(
    latestCbse?.cbseDisclosure?.teacherCountsByCategory?.ntt !== undefined
      ? String(latestCbse.cbseDisclosure.teacherCountsByCategory.ntt)
      : ""
  );
  const [teachersTrainedPct, setTeachersTrainedPct] = useState(
    latestCbse?.fields.teachersTrainedPct !== undefined
      ? String(latestCbse.fields.teachersTrainedPct)
      : ""
  );
  const [teachersPostGradPct, setTeachersPostGradPct] = useState(
    latestCbse?.fields.teachersPostGradPct !== undefined
      ? String(latestCbse.fields.teachersPostGradPct)
      : ""
  );
  const [teacherSectionRatio, setTeacherSectionRatio] = useState(
    latestCbse?.cbseDisclosure?.teacherSectionRatio !== undefined
      ? String(latestCbse.cbseDisclosure.teacherSectionRatio)
      : ""
  );

  // Board results — last 3 years
  const [boardResults, setBoardResults] = useState(() =>
    defaultThreeYearRows(latestCbse?.cbseDisclosure?.boardResultsHistory)
  );

  // Fee structure disclosure note
  const [feeStructureNote, setFeeStructureNote] = useState(
    latestCbse?.cbseDisclosure?.feeStructureNote ?? ""
  );

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);

  function updateBoardRow(
    idx: number,
    key: "year" | "class10PassPct" | "class12PassPct",
    val: string
  ) {
    setBoardResults((prev) =>
      prev.map((row, i) => (i === idx ? { ...row, [key]: val } : row))
    );
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setSuccess(null);
    setWarnings([]);

    if (!sourceUrl.trim()) {
      setError(
        "Enter the school's official CBSE mandatory disclosure page URL."
      );
      return;
    }

    const historyClean: CbseBoardResultYear[] = boardResults
      .filter(
        (r) =>
          r.year.trim().length > 0 &&
          (r.class10PassPct.trim() !== "" || r.class12PassPct.trim() !== "")
      )
      .map((r) => ({
        year: r.year.trim(),
        ...(parseOptionalNum(r.class10PassPct) !== undefined
          ? { class10PassPct: parseOptionalNum(r.class10PassPct) }
          : {}),
        ...(parseOptionalNum(r.class12PassPct) !== undefined
          ? { class12PassPct: parseOptionalNum(r.class12PassPct) }
          : {}),
      }));

    // Derive latest Class 10 / 12 pass % for compatibility with existing Official/Facts views
    const latestRow = historyClean[0];
    const parsedPgt = parseOptionalInt(teachersPgt);
    const parsedTgt = parseOptionalInt(teachersTgt);
    const parsedPrt = parseOptionalInt(teachersPrt);
    const parsedNtt = parseOptionalInt(teachersNtt);
    const categoryTotal = [parsedPgt, parsedTgt, parsedPrt, parsedNtt].reduce<number>(
      (sum, v) => sum + (v ?? 0),
      0
    );
    const hasAnyCategory =
      parsedPgt !== undefined ||
      parsedTgt !== undefined ||
      parsedPrt !== undefined ||
      parsedNtt !== undefined;

    const totalTeachersVal =
      parseOptionalInt(teachersTotal) ?? (hasAnyCategory ? categoryTotal : undefined);

    setSaving(true);
    try {
      const nowIso = new Date().toISOString();
      const res = await upsertSchoolFactsAction({
        schoolId,
        academicYear: academicYear.trim(),
        source: "CBSE_DISCLOSURE",
        sourceUrl: sourceUrl.trim(),
        retrievedAt: nowIso,
        lastVerifiedAt: lastVerifiedAt.trim() || nowIso.slice(0, 10),
        expectedUpdatedAt: expectedUpdatedAt ?? undefined,
        fields: {
          campusAreaSqm: parseOptionalNum(campusAreaSqm),
          classrooms: parseOptionalInt(classrooms),
          labs: parseOptionalInt(labs),
          library:
            library === "yes" ? true : library === "no" ? false : undefined,
          internet:
            internet === "yes" ? true : internet === "no" ? false : undefined,
          toiletsBoys: parseOptionalInt(toiletsBoys),
          toiletsGirls: parseOptionalInt(toiletsGirls),
          toiletsCWSN: parseOptionalInt(toiletsCWSN),
          teachersTotal: totalTeachersVal,
          teachersTrainedPct: parseOptionalNum(teachersTrainedPct),
          teachersPostGradPct: parseOptionalNum(teachersPostGradPct),
          class10PassPct: latestRow?.class10PassPct,
          class12PassPct: latestRow?.class12PassPct,
        },
        cbseDisclosure: {
          inspectionVideoUrl: inspectionVideoUrl.trim() || undefined,
          teacherSectionRatio: parseOptionalNum(teacherSectionRatio),
          teacherCountsByCategory: hasAnyCategory
            ? {
                ...(parsedPgt !== undefined ? { pgt: parsedPgt } : {}),
                ...(parsedTgt !== undefined ? { tgt: parsedTgt } : {}),
                ...(parsedPrt !== undefined ? { prt: parsedPrt } : {}),
                ...(parsedNtt !== undefined ? { ntt: parsedNtt } : {}),
              }
            : undefined,
          boardResultsHistory: historyClean.length > 0 ? historyClean : undefined,
          feeStructureNote: feeStructureNote.trim() || undefined,
        },
      });

      if (!res.ok || !res.data) {
        setError(res.error ?? "Could not save CBSE disclosure record.");
        return;
      }

      setExpectedUpdatedAt(res.data.record.updatedAt);
      setWarnings(res.data.warnings);
      setSuccess(
        `Saved CBSE_DISCLOSURE record for ${schoolName} (${academicYear}, v${res.data.record.version}). Audit log written and Official Score recomputed.`
      );
    } catch {
      setError("Unexpected error while saving disclosure. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-4 py-3 text-xs">
        <span className="text-muted-foreground">
          Source is locked to{" "}
          <strong className="font-mono text-foreground">CBSE_DISCLOSURE</strong>.
          Teacher records store aggregate counts and qualification percentages
          only — never individual teacher names.
        </span>
        <span className="rounded border border-border bg-background px-2.5 py-1 font-mono font-medium text-foreground">
          CBSE_DISCLOSURE
        </span>
      </div>

      {/* Source & Year */}
      <section className="rounded-lg border border-border bg-card p-6 space-y-4">
        <h2 className="text-base font-semibold text-foreground">
          Disclosure source &amp; verification
        </h2>
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div className="space-y-1.5 md:col-span-2">
            <label
              htmlFor="cbse-source-url"
              className="block text-xs font-medium text-foreground"
            >
              School disclosure page URL <span className="text-destructive">*</span>
            </label>
            <input
              id="cbse-source-url"
              type="url"
              required
              value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)}
              placeholder="https://school.edu.in/mandatory-public-disclosure"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-academic-year"
              className="block text-xs font-medium text-foreground"
            >
              Academic year <span className="text-destructive">*</span>
            </label>
            <input
              id="cbse-academic-year"
              type="text"
              required
              pattern="\d{4}-\d{2}"
              value={academicYear}
              onChange={(e) => setAcademicYear(e.target.value)}
              placeholder="2025-26"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
            />
          </div>
        </div>
        <div className="max-w-xs space-y-1.5">
          <label
            htmlFor="cbse-verified-date"
            className="block text-xs font-medium text-foreground"
          >
            Last verified date
          </label>
          <input
            id="cbse-verified-date"
            type="date"
            value={lastVerifiedAt}
            onChange={(e) => setLastVerifiedAt(e.target.value)}
            className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </section>

      {/* Infrastructure */}
      <section className="rounded-lg border border-border bg-card p-6 space-y-4">
        <h2 className="text-base font-semibold text-foreground">
          Campus &amp; infrastructure
        </h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-campus-area"
              className="block text-xs font-medium text-foreground"
            >
              Campus area (sq m)
            </label>
            <input
              id="cbse-campus-area"
              type="number"
              min="0"
              step="any"
              value={campusAreaSqm}
              onChange={(e) => setCampusAreaSqm(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-classrooms"
              className="block text-xs font-medium text-foreground"
            >
              Classrooms
            </label>
            <input
              id="cbse-classrooms"
              type="number"
              min="0"
              step="1"
              value={classrooms}
              onChange={(e) => setClassrooms(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-labs"
              className="block text-xs font-medium text-foreground"
            >
              Labs
            </label>
            <input
              id="cbse-labs"
              type="number"
              min="0"
              step="1"
              value={labs}
              onChange={(e) => setLabs(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-library"
              className="block text-xs font-medium text-foreground"
            >
              Library
            </label>
            <select
              id="cbse-library"
              value={library}
              onChange={(e) => setLibrary(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="">Not specified</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-internet"
              className="block text-xs font-medium text-foreground"
            >
              Internet facility
            </label>
            <select
              id="cbse-internet"
              value={internet}
              onChange={(e) => setInternet(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm"
            >
              <option value="">Not specified</option>
              <option value="yes">Yes</option>
              <option value="no">No</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-toilets-boys"
              className="block text-xs font-medium text-foreground"
            >
              Toilets (boys)
            </label>
            <input
              id="cbse-toilets-boys"
              type="number"
              min="0"
              step="1"
              value={toiletsBoys}
              onChange={(e) => setToiletsBoys(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-toilets-girls"
              className="block text-xs font-medium text-foreground"
            >
              Toilets (girls)
            </label>
            <input
              id="cbse-toilets-girls"
              type="number"
              min="0"
              step="1"
              value={toiletsGirls}
              onChange={(e) => setToiletsGirls(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-toilets-cwsn"
              className="block text-xs font-medium text-foreground"
            >
              Toilets (CWSN)
            </label>
            <input
              id="cbse-toilets-cwsn"
              type="number"
              min="0"
              step="1"
              value={toiletsCWSN}
              onChange={(e) => setToiletsCWSN(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
        </div>
        <div className="space-y-1.5 pt-1">
          <label
            htmlFor="cbse-video-url"
            className="block text-xs font-medium text-foreground"
          >
            Inspection video URL
          </label>
          <input
            id="cbse-video-url"
            type="url"
            value={inspectionVideoUrl}
            onChange={(e) => setInspectionVideoUrl(e.target.value)}
            placeholder="https://youtube.com/watch?v=..."
            className="h-9 w-full max-w-xl rounded-md border border-border bg-background px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </section>

      {/* Aggregate teachers */}
      <section className="rounded-lg border border-border bg-card p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-foreground">
            Teaching staff (aggregate counts only)
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Privacy rule: record only counts by category and qualification
            percentages — do not enter individual teacher names.
          </p>
        </div>
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-pgt"
              className="block text-xs font-medium text-foreground"
            >
              PGT count
            </label>
            <input
              id="cbse-pgt"
              type="number"
              min="0"
              step="1"
              value={teachersPgt}
              onChange={(e) => setTeachersPgt(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-tgt"
              className="block text-xs font-medium text-foreground"
            >
              TGT count
            </label>
            <input
              id="cbse-tgt"
              type="number"
              min="0"
              step="1"
              value={teachersTgt}
              onChange={(e) => setTeachersTgt(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-prt"
              className="block text-xs font-medium text-foreground"
            >
              PRT count
            </label>
            <input
              id="cbse-prt"
              type="number"
              min="0"
              step="1"
              value={teachersPrt}
              onChange={(e) => setTeachersPrt(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-ntt"
              className="block text-xs font-medium text-foreground"
            >
              NTT / Pre-primary count
            </label>
            <input
              id="cbse-ntt"
              type="number"
              min="0"
              step="1"
              value={teachersNtt}
              onChange={(e) => setTeachersNtt(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-teachers-total"
              className="block text-xs font-medium text-foreground"
            >
              Total teachers
            </label>
            <input
              id="cbse-teachers-total"
              type="number"
              min="0"
              step="1"
              value={teachersTotal}
              onChange={(e) => setTeachersTotal(e.target.value)}
              placeholder="Auto-summed if blank"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-ratio"
              className="block text-xs font-medium text-foreground"
            >
              Teacher–section ratio
            </label>
            <input
              id="cbse-ratio"
              type="number"
              min="0"
              max="50"
              step="0.1"
              value={teacherSectionRatio}
              onChange={(e) => setTeacherSectionRatio(e.target.value)}
              placeholder="e.g. 1.5"
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-trained-pct"
              className="block text-xs font-medium text-foreground"
            >
              Trained teachers (%)
            </label>
            <input
              id="cbse-trained-pct"
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={teachersTrainedPct}
              onChange={(e) => setTeachersTrainedPct(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
          <div className="space-y-1.5">
            <label
              htmlFor="cbse-pg-pct"
              className="block text-xs font-medium text-foreground"
            >
              Post-grad teachers (%)
            </label>
            <input
              id="cbse-pg-pct"
              type="number"
              min="0"
              max="100"
              step="0.1"
              value={teachersPostGradPct}
              onChange={(e) => setTeachersPostGradPct(e.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-3 text-sm tabular-nums"
            />
          </div>
        </div>
      </section>

      {/* Board results last 3 years */}
      <section className="rounded-lg border border-border bg-card p-6 space-y-4">
        <h2 className="text-base font-semibold text-foreground">
          Board results (last 3 years)
        </h2>
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-border bg-muted/40 font-medium text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5">Academic year</th>
                <th className="px-4 py-2.5">Class 10 pass %</th>
                <th className="px-4 py-2.5">Class 12 pass %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {boardResults.map((row, idx) => (
                <tr key={idx}>
                  <td className="px-4 py-2">
                    <input
                      type="text"
                      aria-label={`Board result year row ${idx + 1}`}
                      value={row.year}
                      onChange={(e) => updateBoardRow(idx, "year", e.target.value)}
                      placeholder="2024-25"
                      className="h-8 w-32 rounded border border-border bg-background px-2.5 text-xs tabular-nums"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      aria-label={`Class 10 pass percentage for ${row.year}`}
                      value={row.class10PassPct}
                      onChange={(e) =>
                        updateBoardRow(idx, "class10PassPct", e.target.value)
                      }
                      placeholder="0–100"
                      className="h-8 w-28 rounded border border-border bg-background px-2.5 text-xs tabular-nums"
                    />
                  </td>
                  <td className="px-4 py-2">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="0.1"
                      aria-label={`Class 12 pass percentage for ${row.year}`}
                      value={row.class12PassPct}
                      onChange={(e) =>
                        updateBoardRow(idx, "class12PassPct", e.target.value)
                      }
                      placeholder="0–100"
                      className="h-8 w-28 rounded border border-border bg-background px-2.5 text-xs tabular-nums"
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Fee structure link + disclosure summary note */}
      <section className="rounded-lg border border-border bg-card p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-foreground">
              Fee structure
            </h2>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Standard-wise fee tables are managed separately under Fee Schedules
              to preserve FRC vs school-disclosure separation.
            </p>
          </div>
          <Link
            href={`/admin/schools/${schoolId}/fees/new`}
            className="inline-flex h-8 items-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted whitespace-nowrap shrink-0"
          >
            <span>Add / edit fee schedule</span>
            <ExternalLink className="size-3.5" aria-hidden="true" />
          </Link>
        </div>

        {feeSchedules.length > 0 ? (
          <ul className="divide-y divide-border rounded-md border border-border text-xs">
            {feeSchedules.map((sch) => (
              <li
                key={sch.id}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
              >
                <span className="font-medium text-foreground">
                  {sch.board} · {sch.medium}
                  {sch.stream ? ` · ${sch.stream}` : ""} ({sch.source.type})
                </span>
                <Link
                  href={`/admin/schools/${schoolId}/fees/${sch.id}`}
                  className="text-muted-foreground underline underline-offset-4 hover:text-foreground"
                >
                  Open schedule ({sch.standards.length} standards)
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">
            No fee schedules recorded yet for this school.
          </p>
        )}

        <div className="space-y-1.5">
          <label
            htmlFor="cbse-fee-note"
            className="block text-xs font-medium text-foreground"
          >
            Fee structure disclosure note (optional)
          </label>
          <textarea
            id="cbse-fee-note"
            rows={2}
            maxLength={1000}
            value={feeStructureNote}
            onChange={(e) => setFeeStructureNote(e.target.value)}
            placeholder="e.g. Tuition + annual fees as published in Appendix IX PDF dated April 2025."
            className="w-full rounded-md border border-border bg-background p-2.5 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
          />
        </div>
      </section>

      {error && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-4 py-3 text-sm text-destructive"
        >
          <XCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {success && (
        <div
          role="status"
          className="flex items-start gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
        >
          <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          <div className="space-y-1">
            <p>{success}</p>
            {warnings.length > 0 && (
              <p className="text-xs">{warnings.join(" · ")}</p>
            )}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3">
        <Link
          href={`/admin/schools/${schoolId}/facts`}
          className="inline-flex h-10 items-center rounded-lg border border-border bg-background px-4 text-sm font-medium text-foreground hover:bg-muted"
        >
          View all fact records
        </Link>
        <button
          type="submit"
          disabled={!dbConfigured || saving}
          className="inline-flex h-10 items-center gap-2 rounded-lg bg-primary px-5 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90 disabled:opacity-50"
        >
          {saving ? (
            <>
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              <span>Saving...</span>
            </>
          ) : (
            <>
              <Save className="size-4" aria-hidden="true" />
              <span>Save CBSE disclosure</span>
            </>
          )}
        </button>
      </div>
    </form>
  );
}
