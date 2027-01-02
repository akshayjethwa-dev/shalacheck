"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Download, Paperclip, XCircle } from "lucide-react";
import {
  ALLOWED_SCHOOL_FACT_EVIDENCE_TYPES,
  MAX_SCHOOL_FACT_EVIDENCE_BYTES,
  isSchoolClaimed,
} from "@/lib/facts/school-submitted";
import {
  approveSchoolSubmittedFactsAction,
  rejectSchoolSubmittedFactsAction,
} from "@/app/admin/actions/school-submitted-facts-actions";
import type { School, SchoolFactsRecord } from "@/types";

interface SchoolSubmittedFactsManagerProps {
  school: School;
  initialSubmittedRecords: SchoolFactsRecord[];
}

function parseOptionalNum(raw: string): number | undefined {
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  return Number.isFinite(num) ? num : undefined;
}

export function SchoolSubmittedFactsManager({
  school,
  initialSubmittedRecords,
}: SchoolSubmittedFactsManagerProps) {
  const router = useRouter();
  const claimed = isSchoolClaimed(school.claimStatus);

  const [records, setRecords] = useState<SchoolFactsRecord[]>(
    initialSubmittedRecords
  );
  const [academicYear, setAcademicYear] = useState("2025-26");
  const [sourceUrl, setSourceUrl] = useState("");
  const [submittedNote, setSubmittedNote] = useState("");
  const [enrolmentTotal, setEnrolmentTotal] = useState("");
  const [teachersTotal, setTeachersTotal] = useState("");
  const [campusAreaSqm, setCampusAreaSqm] = useState("");
  const [classrooms, setClassrooms] = useState("");
  const [labs, setLabs] = useState("");
  const [computers, setComputers] = useState("");
  const [toiletsBoys, setToiletsBoys] = useState("");
  const [toiletsGirls, setToiletsGirls] = useState("");
  const [toiletsCWSN, setToiletsCWSN] = useState("");
  const [library, setLibrary] = useState<"" | "true" | "false">("");
  const [playground, setPlayground] = useState<"" | "true" | "false">("");
  const [internet, setInternet] = useState<"" | "true" | "false">("");
  const [ramps, setRamps] = useState<"" | "true" | "false">("");
  const [cctv, setCctv] = useState<"" | "true" | "false">("");
  const [evidenceFile, setEvidenceFile] = useState<File | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormError(null);
    const file = e.target.files?.[0] ?? null;
    if (!file) {
      setEvidenceFile(null);
      return;
    }
    if (file.size > MAX_SCHOOL_FACT_EVIDENCE_BYTES) {
      setFormError("Evidence file must be 450 KB or smaller.");
      e.target.value = "";
      return;
    }
    const allowed = new Set<string>(ALLOWED_SCHOOL_FACT_EVIDENCE_TYPES);
    if (!allowed.has(file.type)) {
      setFormError("Only PDF, PNG, JPEG, or WebP evidence files are accepted.");
      e.target.value = "";
      return;
    }
    setEvidenceFile(file);
  };

  const handleUploadSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (!evidenceFile) {
      setFormError("Please attach supporting evidence (PDF, PNG, JPG, or WebP).");
      return;
    }

    const fields: Record<string, unknown> = {};
    const numEntries: Array<[string, string]> = [
      ["enrolmentTotal", enrolmentTotal],
      ["teachersTotal", teachersTotal],
      ["campusAreaSqm", campusAreaSqm],
      ["classrooms", classrooms],
      ["labs", labs],
      ["computers", computers],
      ["toiletsBoys", toiletsBoys],
      ["toiletsGirls", toiletsGirls],
      ["toiletsCWSN", toiletsCWSN],
    ];
    for (const [key, raw] of numEntries) {
      const parsed = parseOptionalNum(raw);
      if (parsed !== undefined) fields[key] = parsed;
    }

    const boolEntries: Array<[string, "" | "true" | "false"]> = [
      ["library", library],
      ["playground", playground],
      ["internet", internet],
      ["ramps", ramps],
      ["cctv", cctv],
    ];
    for (const [key, raw] of boolEntries) {
      if (raw === "true") fields[key] = true;
      if (raw === "false") fields[key] = false;
    }

    if (Object.keys(fields).length === 0) {
      setFormError("Enter at least one fact value before submitting.");
      return;
    }

    const fd = new FormData();
    fd.append(
      "payload",
      JSON.stringify({
        academicYear: academicYear.trim(),
        sourceUrl: sourceUrl.trim() || undefined,
        submittedNote: submittedNote.trim() || undefined,
        fields,
      })
    );
    fd.append("evidence", evidenceFile);

    setSubmitting(true);
    try {
      const res = await fetch(
        `/api/admin/schools/${encodeURIComponent(school.id)}/submitted-facts`,
        { method: "POST", body: fd }
      );
      const data = (await res.json()) as {
        ok?: boolean;
        id?: string;
        error?: string;
      };
      if (!res.ok || !data.ok) {
        setFormError(data.error || "Could not submit school facts.");
        return;
      }

      setFormSuccess(
        `Submitted for ${academicYear.trim()} with status "Pending approval". Public UDISE+ and CBSE records remain untouched.`
      );
      setSourceUrl("");
      setSubmittedNote("");
      setEvidenceFile(null);
      router.refresh();
    } catch {
      setFormError("Network error while uploading submission.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (factId: string) => {
    setBusyId(factId);
    setActionError(null);
    const res = await approveSchoolSubmittedFactsAction(school.id, factId);
    setBusyId(null);
    if (!res.ok) {
      setActionError(res.error ?? "Could not approve record.");
      return;
    }
    setRecords((prev) =>
      prev.map((rec) =>
        rec.id === factId ? { ...rec, approvalStatus: "approved" } : rec
      )
    );
    router.refresh();
  };

  const handleReject = async (factId: string) => {
    if (rejectReason.trim().length < 5) {
      setActionError("Enter a brief rejection reason (at least 5 characters).");
      return;
    }
    setBusyId(factId);
    setActionError(null);
    const res = await rejectSchoolSubmittedFactsAction(
      school.id,
      factId,
      rejectReason
    );
    setBusyId(null);
    if (!res.ok) {
      setActionError(res.error ?? "Could not reject record.");
      return;
    }
    setRecords((prev) =>
      prev.map((rec) =>
        rec.id === factId
          ? {
              ...rec,
              approvalStatus: "rejected",
              rejectionNote: rejectReason.trim(),
            }
          : rec
      )
    );
    setRejectingId(null);
    setRejectReason("");
    router.refresh();
  };

  return (
    <div className="space-y-8">
      {!claimed ? (
        <section className="border border-border bg-card p-6 space-y-2">
          <h2 className="text-base font-semibold text-foreground">
            School is not claimed yet
          </h2>
          <p className="text-sm text-muted-foreground">
            Only claimed or verified schools can submit{" "}
            <code className="font-mono text-xs">SCHOOL_SUBMITTED</code> facts
            with evidence. Approve a claim for this school first before
            uploading school-provided disclosures.
          </p>
        </section>
      ) : (
        <form
          onSubmit={handleUploadSubmit}
          className="border border-border bg-card p-6 space-y-6"
        >
          <div className="border-b border-border pb-4">
            <h2 className="text-base font-semibold text-foreground">
              Upload school-submitted facts (with evidence)
            </h2>
            <p className="mt-1 text-xs text-muted-foreground">
              Saved with source locked to{" "}
              <code className="font-mono">SCHOOL_SUBMITTED</code> and status{" "}
              <strong>Pending approval</strong>. Never overwrites UDISE+ or CBSE
              disclosure records. Displayed publicly alongside official records
              only after admin approval.
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <label className="space-y-1">
              <span className="text-xs font-medium text-foreground">
                Academic year
              </span>
              <input
                type="text"
                required
                pattern="\d{4}-\d{2}"
                value={academicYear}
                onChange={(e) => setAcademicYear(e.target.value)}
                placeholder="2025-26"
                className="h-9 w-full border border-input bg-background px-3 font-mono text-sm text-foreground"
              />
            </label>
            <label className="space-y-1">
              <span className="text-xs font-medium text-foreground">
                Supporting page URL (optional)
              </span>
              <input
                type="url"
                value={sourceUrl}
                onChange={(e) => setSourceUrl(e.target.value)}
                placeholder="https://school.edu.in/disclosures"
                className="h-9 w-full border border-input bg-background px-3 text-sm text-foreground"
              />
            </label>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {[
              ["Total enrolment", enrolmentTotal, setEnrolmentTotal],
              ["Total teachers", teachersTotal, setTeachersTotal],
              ["Campus area (sq m)", campusAreaSqm, setCampusAreaSqm],
              ["Classrooms", classrooms, setClassrooms],
              ["Labs", labs, setLabs],
              ["Computers", computers, setComputers],
              ["Toilets (boys)", toiletsBoys, setToiletsBoys],
              ["Toilets (girls)", toiletsGirls, setToiletsGirls],
              ["Toilets (CWSN)", toiletsCWSN, setToiletsCWSN],
            ].map(([label, val, setter]) => (
              <label key={label as string} className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">
                  {label as string}
                </span>
                <input
                  type="number"
                  min={0}
                  step="any"
                  value={val as string}
                  onChange={(e) =>
                    (setter as (v: string) => void)(e.target.value)
                  }
                  className="h-9 w-full border border-input bg-background px-3 font-mono text-sm text-foreground tabular-nums"
                />
              </label>
            ))}
          </div>

          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {(
              [
                ["Library", library, setLibrary],
                ["Playground", playground, setPlayground],
                ["Internet", internet, setInternet],
                ["Ramps", ramps, setRamps],
                ["CCTV", cctv, setCctv],
              ] as const
            ).map(([label, val, setter]) => (
              <label key={label} className="space-y-1">
                <span className="text-xs font-medium text-muted-foreground">
                  {label}
                </span>
                <select
                  value={val}
                  onChange={(e) =>
                    setter(e.target.value as "" | "true" | "false")
                  }
                  className="h-9 w-full border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="">Not provided</option>
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              </label>
            ))}
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="school-fact-evidence"
              className="flex items-center gap-1.5 text-xs font-medium text-foreground"
            >
              <Paperclip className="size-3.5" aria-hidden="true" />
              <span>Evidence document (required · PDF/PNG/JPG/WebP, max 450 KB)</span>
            </label>
            <input
              id="school-fact-evidence"
              type="file"
              required
              accept=".pdf,.png,.jpg,.jpeg,.webp,application/pdf,image/png,image/jpeg,image/webp"
              onChange={handleFileChange}
              className="block w-full text-xs text-muted-foreground file:mr-3 file:border file:border-border file:bg-muted file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-foreground hover:file:bg-muted/80"
            />
            {evidenceFile && (
              <p className="text-xs text-foreground">
                Selected: {evidenceFile.name} (
                {Math.round(evidenceFile.size / 1024)} KB)
              </p>
            )}
          </div>

          <label className="block space-y-1">
            <span className="text-xs font-medium text-foreground">
              Submission note (optional)
            </span>
            <textarea
              rows={2}
              maxLength={500}
              value={submittedNote}
              onChange={(e) => setSubmittedNote(e.target.value)}
              placeholder="Summarize what changed or which letter/circular verifies these figures..."
              className="w-full border border-input bg-background px-3 py-2 text-sm text-foreground"
            />
          </label>

          {formError && (
            <p
              role="alert"
              className="border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
            >
              {formError}
            </p>
          )}
          {formSuccess && (
            <p
              role="status"
              className="border border-emerald-200 bg-emerald-50 px-3.5 py-2.5 text-xs text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              {formSuccess}
            </p>
          )}

          <div className="flex justify-end border-t border-border pt-4">
            <button
              type="submit"
              disabled={submitting}
              className="h-9 border border-foreground bg-foreground px-4 text-xs font-medium text-background transition-colors hover:bg-foreground/90 disabled:opacity-50"
            >
              {submitting ? "Uploading…" : "Submit for admin approval"}
            </button>
          </div>
        </form>
      )}

      {/* Queue of SCHOOL_SUBMITTED records */}
      <section className="border border-border bg-card">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-sm font-semibold text-foreground">
            School-submitted facts queue
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Only approved submissions appear on the public school page alongside
            UDISE+ and CBSE records.
          </p>
        </div>

        {actionError && (
          <p
            role="alert"
            className="mx-5 mt-4 border border-destructive/30 bg-destructive/10 px-3.5 py-2 text-xs text-destructive"
          >
            {actionError}
          </p>
        )}

        {records.length === 0 ? (
          <p className="px-5 py-8 text-center text-xs text-muted-foreground">
            No school-submitted facts uploaded for this school yet.
          </p>
        ) : (
          <div className="divide-y divide-border">
            {records.map((rec) => {
              const status = rec.approvalStatus ?? "approved";
              const fieldPairs = Object.entries(rec.fields).filter(
                ([, v]) => v !== undefined
              );
              const isBusy = busyId === rec.id;

              return (
                <article key={rec.id} className="p-5 space-y-3">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-foreground">
                        Academic year {rec.academicYear} ·{" "}
                        <span
                          className={
                            status === "approved"
                              ? "text-emerald-700 dark:text-emerald-400"
                              : status === "rejected"
                                ? "text-destructive"
                                : "text-amber-800 dark:text-amber-400"
                          }
                        >
                          {status === "approved"
                            ? "Approved (public)"
                            : status === "rejected"
                              ? "Rejected (hidden)"
                              : "Pending approval (hidden)"}
                        </span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Source: SCHOOL_SUBMITTED · Version {rec.version ?? 1}
                        {rec.submittedBy ? ` · Uploaded by ${rec.submittedBy}` : ""}
                      </p>
                    </div>

                    {rec.evidenceMeta && (
                      <a
                        href={`/api/admin/schools/${encodeURIComponent(school.id)}/submitted-facts/${encodeURIComponent(rec.id)}/evidence`}
                        className="inline-flex h-8 items-center gap-1.5 border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
                      >
                        <Download className="size-3.5" aria-hidden="true" />
                        <span>{rec.evidenceMeta.fileName}</span>
                      </a>
                    )}
                  </div>

                  {rec.submittedNote && (
                    <p className="text-xs text-foreground">{rec.submittedNote}</p>
                  )}

                  {rec.rejectionNote && status === "rejected" && (
                    <p className="text-xs text-destructive">
                      Rejection reason: {rec.rejectionNote}
                    </p>
                  )}

                  <dl className="grid grid-cols-2 gap-x-6 gap-y-1.5 border-t border-border pt-3 text-xs sm:grid-cols-4">
                    {fieldPairs.map(([key, val]) => (
                      <div key={key}>
                        <dt className="text-muted-foreground">{key}</dt>
                        <dd className="font-mono font-medium text-foreground tabular-nums">
                          {typeof val === "boolean"
                            ? val
                              ? "Yes"
                              : "No"
                            : Array.isArray(val)
                              ? val.join(", ")
                              : String(val)}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    {status !== "approved" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleApprove(rec.id)}
                        className="inline-flex h-8 items-center gap-1.5 border border-foreground bg-foreground px-3 text-xs font-medium text-background hover:bg-foreground/90 disabled:opacity-50"
                      >
                        <CheckCircle2 className="size-3.5" aria-hidden="true" />
                        <span>Approve for public display</span>
                      </button>
                    )}
                    {status !== "rejected" && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          setRejectingId(rejectingId === rec.id ? null : rec.id);
                          setRejectReason("");
                          setActionError(null);
                        }}
                        className="inline-flex h-8 items-center gap-1.5 border border-destructive/40 bg-background px-3 text-xs font-medium text-destructive hover:bg-destructive/5 disabled:opacity-50"
                      >
                        <XCircle className="size-3.5" aria-hidden="true" />
                        <span>Reject</span>
                      </button>
                    )}
                  </div>

                  {rejectingId === rec.id && (
                    <div className="space-y-2 border border-border bg-muted/20 p-3">
                      <label className="block space-y-1">
                        <span className="text-xs font-medium text-foreground">
                          Reason for rejection
                        </span>
                        <input
                          type="text"
                          value={rejectReason}
                          onChange={(e) => setRejectReason(e.target.value)}
                          placeholder="e.g. Evidence scan is unreadable or outdated"
                          className="h-9 w-full border border-input bg-background px-3 text-xs text-foreground"
                        />
                      </label>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleReject(rec.id)}
                          className="h-8 border border-destructive bg-destructive px-3 text-xs font-medium text-white disabled:opacity-50"
                        >
                          Confirm reject
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingId(null)}
                          className="h-8 border border-border bg-background px-3 text-xs font-medium text-foreground"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
