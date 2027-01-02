"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Circle,
  ExternalLink,
  EyeOff,
  Loader2,
  RefreshCw,
  Rocket,
  Save,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  createSchool,
  publishSchool,
  suggestUniqueSlug,
  unpublishSchool,
  updateSchool,
} from "@/app/admin/actions/school-actions";
import {
  BOARD_OPTIONS,
  CLAIM_STATUS_OPTIONS,
  MEDIUM_OPTIONS,
  normalizeSchoolFormToPayload,
  schoolFormSchema,
  type SchoolFormValues,
} from "@/lib/schemas/school";
import { evaluateSchoolCompleteness } from "@/lib/schools/completeness";
import { generateSchoolSlug } from "@/lib/schools/slug";
import type { FactCompleteness, FeeSchedule, School } from "@/types";
import { FeeSchedulesPanel } from "./fee-schedules-panel";

interface SchoolFormProps {
  mode: "create" | "edit";
  initialSchool?: School;
  initialFeeSchedules?: FeeSchedule[];
  factCompleteness?: FactCompleteness;
  dbConfigured: boolean;
}

const inputClass =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60";

const selectClass =
  "h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60";

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-xs text-destructive">
      {message}
    </p>
  );
}

export function SchoolForm({
  mode,
  initialSchool,
  initialFeeSchedules = [],
  factCompleteness,
  dbConfigured,
}: SchoolFormProps) {
  const router = useRouter();
  const [slugManuallyEdited, setSlugManuallyEdited] = useState(
    mode === "edit" && Boolean(initialSchool?.slug)
  );
  const [checkingSlug, setCheckingSlug] = useState(false);
  const [slugNotice, setSlugNotice] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [publishBusy, setPublishBusy] = useState(false);
  const [currentStatus, setCurrentStatus] = useState<School["status"]>(
    initialSchool?.status ?? "draft"
  );
  const [feeScheduleCount, setFeeScheduleCount] = useState(
    initialFeeSchedules.length
  );

  const defaultValues: SchoolFormValues = {
    name: initialSchool?.name ?? "",
    slug: initialSchool?.slug ?? "",
    board: initialSchool?.board ?? "CBSE",
    medium: initialSchool?.medium ?? "English",
    city: initialSchool?.location?.city ?? "",
    address: initialSchool?.address ?? "",
    udiseCode: initialSchool?.udiseCode ?? "",
    cbseAffiliationNo: initialSchool?.cbseAffiliationNo ?? "",
    claimStatus: initialSchool?.claimStatus ?? "unclaimed",
    frcNotApplicable: Boolean(initialSchool?.frcNotApplicable),
    frcNotApplicableReason: initialSchool?.frcNotApplicableReason ?? "",
    campusAreaSqm:
      initialSchool?.infrastructure?.campusAreaSqm !== undefined
        ? String(initialSchool.infrastructure.campusAreaSqm)
        : "",
    totalTeachers:
      initialSchool?.infrastructure?.totalTeachers !== undefined
        ? String(initialSchool.infrastructure.totalTeachers)
        : "",
    facilitiesText: initialSchool?.infrastructure?.facilities?.join(", ") ?? "",
    toiletsBoys:
      initialSchool?.infrastructure?.toiletsBoys !== undefined
        ? String(initialSchool.infrastructure.toiletsBoys)
        : "",
    toiletsGirls:
      initialSchool?.infrastructure?.toiletsGirls !== undefined
        ? String(initialSchool.infrastructure.toiletsGirls)
        : "",
    toiletsCWSN:
      initialSchool?.infrastructure?.toiletsCWSN !== undefined
        ? String(initialSchool.infrastructure.toiletsCWSN)
        : "",
    disclosureUrl: initialSchool?.infrastructure?.disclosureUrl ?? "",
    udiseUrl: initialSchool?.infrastructure?.udiseUrl ?? "",
    frcVerified: Boolean(initialSchool?.labels?.frcVerified),
    udiseVerified: Boolean(initialSchool?.labels?.udiseVerified),
    cbseDisclosureVerified: Boolean(
      initialSchool?.labels?.cbseDisclosureVerified
    ),
  };

  const {
    register,
    handleSubmit,
    setValue,
    setError,
    control,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<SchoolFormValues>({
    resolver: zodResolver(schoolFormSchema),
    defaultValues,
    mode: "onTouched",
  });

  const watched = useWatch({ control });
  const watchedName = watched.name ?? "";
  const watchedCity = watched.city ?? "";
  const watchedSlug = watched.slug ?? "";
  const watchedFrcNA = Boolean(watched.frcNotApplicable);

  // Auto-generate slug from name + city while admin hasn't overridden it
  useEffect(() => {
    if (slugManuallyEdited) return;
    const generated = generateSchoolSlug(watchedName, watchedCity);
    if (generated !== watchedSlug) {
      setValue("slug", generated, { shouldValidate: Boolean(generated) });
    }
  }, [watchedName, watchedCity, watchedSlug, slugManuallyEdited, setValue]);

  const liveCompleteness = useMemo(() => {
    const merged = {
      ...defaultValues,
      ...watched,
    } as SchoolFormValues;
    const payload = normalizeSchoolFormToPayload(merged);
    return evaluateSchoolCompleteness(payload, feeScheduleCount);
  }, [watched, feeScheduleCount]); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleRegenerateSlug() {
    setSlugNotice(null);
    setSlugManuallyEdited(false);

    const localSlug = generateSchoolSlug(watchedName, watchedCity);
    if (!localSlug) {
      setSlugNotice("Enter a school name and city first.");
      return;
    }

    if (!dbConfigured) {
      setValue("slug", localSlug, { shouldValidate: true, shouldDirty: true });
      return;
    }

    setCheckingSlug(true);
    try {
      const res = await suggestUniqueSlug(
        watchedName,
        watchedCity,
        mode === "edit" ? initialSchool?.id : undefined
      );
      if (res.ok && res.data) {
        setValue("slug", res.data.slug, {
          shouldValidate: true,
          shouldDirty: true,
        });
        if (res.data.collided) {
          setSlugNotice(
            `Slug collision resolved automatically to "${res.data.slug}".`
          );
        } else {
          setSlugNotice(`"${res.data.slug}" is available.`);
        }
      }
    } finally {
      setCheckingSlug(false);
    }
  }

  function applyFieldErrors(fieldErrors?: Record<string, string[] | undefined>) {
    if (!fieldErrors) return;
    for (const [key, messages] of Object.entries(fieldErrors)) {
      const message = messages?.[0];
      if (!message) continue;
      if (key in defaultValues) {
        setError(key as keyof SchoolFormValues, {
          type: "server",
          message,
        });
      }
    }
  }

  async function onSubmit(values: SchoolFormValues) {
    setServerError(null);
    setSuccessMessage(null);
    setSlugNotice(null);

    if (mode === "create") {
      const res = await createSchool(values, {
        autoSlug: !slugManuallyEdited,
      });

      if (!res.ok || !res.data) {
        applyFieldErrors(res.fieldErrors);
        setServerError(res.error ?? "Could not save draft school.");
        return;
      }

      router.replace(`/admin/schools/${res.data.id}/edit?saved=created`);
      router.refresh();
      return;
    }

    if (!initialSchool) return;

    const res = await updateSchool(initialSchool.id, values, {
      autoSlug: !slugManuallyEdited,
    });
    if (!res.ok || !res.data) {
      applyFieldErrors(res.fieldErrors);
      setServerError(res.error ?? "Could not save changes.");
      return;
    }

    if (res.data.slug !== values.slug) {
      setValue("slug", res.data.slug, { shouldValidate: true });
      setSlugNotice(
        `Slug collision resolved automatically to "${res.data.slug}".`
      );
    }

    setSuccessMessage("School changes saved and logged to auditLog.");
    router.refresh();
  }

  async function handlePublish() {
    if (!initialSchool) return;
    setServerError(null);
    setSuccessMessage(null);

    if (isDirty) {
      setServerError(
        "Save your unsaved edits before publishing so the gate checks the latest data."
      );
      return;
    }

    setPublishBusy(true);
    try {
      const res = await publishSchool(initialSchool.id);
      if (!res.ok || !res.data) {
        setServerError(
          res.error ?? "School does not meet the publish requirements yet."
        );
        return;
      }
      setCurrentStatus("published");
      setSuccessMessage(
        "School published and public directory cache invalidated."
      );
      router.refresh();
    } finally {
      setPublishBusy(false);
    }
  }

  async function handleUnpublish() {
    if (!initialSchool) return;
    setServerError(null);
    setSuccessMessage(null);

    setPublishBusy(true);
    try {
      const res = await unpublishSchool(initialSchool.id);
      if (!res.ok) {
        setServerError(res.error ?? "Could not unpublish school.");
        return;
      }
      setCurrentStatus("draft");
      setSuccessMessage(
        "School returned to draft. Its public page now returns 404."
      );
      router.refresh();
    } finally {
      setPublishBusy(false);
    }
  }

  const slugReg = register("slug");

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
      {/* Main Form Column */}
      <div className="space-y-6">
        {!dbConfigured && (
          <div
            role="status"
            className="rounded-lg border border-border bg-muted/60 px-4 py-3 text-sm text-foreground"
          >
            <p className="font-medium">Firestore not connected</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Add your Firebase Admin credentials from{" "}
              <code className="font-mono">.env.example</code> before saving or
              publishing records.
            </p>
          </div>
        )}

        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive"
          >
            <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        {successMessage && (
          <div
            role="status"
            className="flex items-start gap-2.5 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900 dark:border-emerald-800/60 dark:bg-emerald-950/40 dark:text-emerald-200"
          >
            <CheckCircle2 className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <span>{successMessage}</span>
          </div>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-6" noValidate>
          {/* Section 1: Core Identity */}
          <section className="rounded-lg border border-border bg-card">
            <div className="border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">
                School Identity
              </h2>
              <p className="text-xs text-muted-foreground">
                Duplicate school names are allowed across different cities.
                Slugs must be unique.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="school-name"
                  className="text-sm font-medium text-foreground"
                >
                  School name <span className="text-destructive">*</span>
                </label>
                <input
                  id="school-name"
                  type="text"
                  placeholder="e.g. Navrachana International School"
                  disabled={isSubmitting}
                  className={inputClass}
                  {...register("name")}
                />
                <FieldError message={errors.name?.message} />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="school-city"
                  className="text-sm font-medium text-foreground"
                >
                  City <span className="text-destructive">*</span>
                </label>
                <input
                  id="school-city"
                  type="text"
                  placeholder="e.g. Vadodara"
                  disabled={isSubmitting}
                  className={inputClass}
                  {...register("city")}
                />
                <FieldError message={errors.city?.message} />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="school-slug"
                    className="text-sm font-medium text-foreground"
                  >
                    URL slug <span className="text-destructive">*</span>
                  </label>
                  <button
                    type="button"
                    onClick={handleRegenerateSlug}
                    disabled={checkingSlug || isSubmitting}
                    className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {checkingSlug ? (
                      <Loader2
                        className="size-3 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <RefreshCw className="size-3" aria-hidden="true" />
                    )}
                    <span>Auto-generate</span>
                  </button>
                </div>
                <input
                  id="school-slug"
                  type="text"
                  placeholder="navrachana-international-school-vadodara"
                  disabled={isSubmitting}
                  className={`${inputClass} font-mono text-xs`}
                  {...slugReg}
                  onChange={(e) => {
                    setSlugManuallyEdited(true);
                    setSlugNotice(null);
                    slugReg.onChange(e);
                  }}
                />
                <FieldError message={errors.slug?.message} />
                {slugNotice ? (
                  <p className="text-xs text-muted-foreground">{slugNotice}</p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {slugManuallyEdited
                      ? "Custom slug — duplicates are blocked at the database level."
                      : "Auto-generated from name + city. Collisions append -2 on save."}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="school-board"
                  className="text-sm font-medium text-foreground"
                >
                  Board <span className="text-destructive">*</span>
                </label>
                <select
                  id="school-board"
                  disabled={isSubmitting}
                  className={selectClass}
                  {...register("board")}
                >
                  {BOARD_OPTIONS.map((board) => (
                    <option key={board} value={board}>
                      {board}
                    </option>
                  ))}
                </select>
                <FieldError message={errors.board?.message} />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="school-medium"
                  className="text-sm font-medium text-foreground"
                >
                  Medium <span className="text-destructive">*</span>
                </label>
                <select
                  id="school-medium"
                  disabled={isSubmitting}
                  className={selectClass}
                  {...register("medium")}
                >
                  {MEDIUM_OPTIONS.map((medium) => (
                    <option key={medium} value={medium}>
                      {medium}
                    </option>
                  ))}
                </select>
                <FieldError message={errors.medium?.message} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="school-address"
                  className="text-sm font-medium text-foreground"
                >
                  Street address <span className="text-destructive">*</span>
                </label>
                <textarea
                  id="school-address"
                  rows={2}
                  placeholder="Full campus address including area and pincode"
                  disabled={isSubmitting}
                  className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60"
                  {...register("address")}
                />
                <FieldError message={errors.address?.message} />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="school-udise"
                  className="text-sm font-medium text-foreground"
                >
                  UDISE code
                </label>
                <input
                  id="school-udise"
                  type="text"
                  placeholder="e.g. 24190100101"
                  disabled={isSubmitting}
                  className={`${inputClass} font-mono text-xs`}
                  {...register("udiseCode")}
                />
                <FieldError message={errors.udiseCode?.message} />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="school-cbse"
                  className="text-sm font-medium text-foreground"
                >
                  CBSE affiliation no.
                </label>
                <input
                  id="school-cbse"
                  type="text"
                  placeholder="e.g. 430123"
                  disabled={isSubmitting}
                  className={`${inputClass} font-mono text-xs`}
                  {...register("cbseAffiliationNo")}
                />
                <FieldError message={errors.cbseAffiliationNo?.message} />
              </div>
            </div>
          </section>

          {/* Section 2: Infrastructure (required for publish gate) */}
          <section className="rounded-lg border border-border bg-card">
            <div className="border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">
                Infrastructure
              </h2>
              <p className="text-xs text-muted-foreground">
                At least one infrastructure field is required before publishing.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2">
              <div className="space-y-1.5">
                <label
                  htmlFor="infra-area"
                  className="text-sm font-medium text-foreground"
                >
                  Campus area (sqm)
                </label>
                <input
                  id="infra-area"
                  type="number"
                  min="0"
                  step="any"
                  placeholder="e.g. 8500"
                  disabled={isSubmitting}
                  className={`${inputClass} tabular-nums`}
                  {...register("campusAreaSqm")}
                />
                <FieldError message={errors.campusAreaSqm?.message} />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="infra-teachers"
                  className="text-sm font-medium text-foreground"
                >
                  Total teachers
                </label>
                <input
                  id="infra-teachers"
                  type="number"
                  min="0"
                  step="1"
                  placeholder="e.g. 48"
                  disabled={isSubmitting}
                  className={`${inputClass} tabular-nums`}
                  {...register("totalTeachers")}
                />
                <FieldError message={errors.totalTeachers?.message} />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <label
                  htmlFor="infra-facilities"
                  className="text-sm font-medium text-foreground"
                >
                  Facilities (comma-separated)
                </label>
                <input
                  id="infra-facilities"
                  type="text"
                  placeholder="Library, Science Lab, Computer Lab, Playground"
                  disabled={isSubmitting}
                  className={inputClass}
                  {...register("facilitiesText")}
                />
                <FieldError message={errors.facilitiesText?.message} />
              </div>

              <div className="grid grid-cols-3 gap-3 sm:col-span-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="infra-toilets-boys"
                    className="text-xs font-medium text-foreground"
                  >
                    Boys toilets
                  </label>
                  <input
                    id="infra-toilets-boys"
                    type="number"
                    min="0"
                    step="1"
                    disabled={isSubmitting}
                    className={`${inputClass} tabular-nums`}
                    {...register("toiletsBoys")}
                  />
                  <FieldError message={errors.toiletsBoys?.message} />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="infra-toilets-girls"
                    className="text-xs font-medium text-foreground"
                  >
                    Girls toilets
                  </label>
                  <input
                    id="infra-toilets-girls"
                    type="number"
                    min="0"
                    step="1"
                    disabled={isSubmitting}
                    className={`${inputClass} tabular-nums`}
                    {...register("toiletsGirls")}
                  />
                  <FieldError message={errors.toiletsGirls?.message} />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="infra-toilets-cwsn"
                    className="text-xs font-medium text-foreground"
                  >
                    CWSN toilets
                  </label>
                  <input
                    id="infra-toilets-cwsn"
                    type="number"
                    min="0"
                    step="1"
                    disabled={isSubmitting}
                    className={`${inputClass} tabular-nums`}
                    {...register("toiletsCWSN")}
                  />
                  <FieldError message={errors.toiletsCWSN?.message} />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="infra-disclosure-url"
                  className="text-sm font-medium text-foreground"
                >
                  Mandatory disclosure URL
                </label>
                <input
                  id="infra-disclosure-url"
                  type="url"
                  placeholder="https://school.edu/disclosure"
                  disabled={isSubmitting}
                  className={inputClass}
                  {...register("disclosureUrl")}
                />
                <FieldError message={errors.disclosureUrl?.message} />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="infra-udise-url"
                  className="text-sm font-medium text-foreground"
                >
                  UDISE profile URL
                </label>
                <input
                  id="infra-udise-url"
                  type="url"
                  placeholder="https://src.udiseplus.gov.in/..."
                  disabled={isSubmitting}
                  className={inputClass}
                  {...register("udiseUrl")}
                />
                <FieldError message={errors.udiseUrl?.message} />
              </div>
            </div>
          </section>

          {/* Section 3: FRC Exemption & Verification */}
          <section className="rounded-lg border border-border bg-card">
            <div className="border-b border-border px-5 py-3.5">
              <h2 className="text-sm font-semibold text-foreground">
                FRC Status &amp; Verification
              </h2>
              <p className="text-xs text-muted-foreground">
                If a school does not fall under FRC regulation, mark it not
                applicable and explain why.
              </p>
            </div>

            <div className="space-y-4 p-5">
              <label className="flex items-start gap-2.5 text-sm cursor-pointer">
                <input
                  type="checkbox"
                  disabled={isSubmitting}
                  className="mt-0.5 size-4 rounded border-input accent-primary"
                  {...register("frcNotApplicable")}
                />
                <span>
                  <span className="font-medium text-foreground">
                    FRC not applicable
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Allows publishing without a fee schedule when a reason is
                    provided.
                  </span>
                </span>
              </label>

              {watchedFrcNA && (
                <div className="space-y-1.5 pl-6">
                  <label
                    htmlFor="frc-reason"
                    className="text-sm font-medium text-foreground"
                  >
                    Reason <span className="text-destructive">*</span>
                  </label>
                  <textarea
                    id="frc-reason"
                    rows={2}
                    placeholder="e.g. Government-aided school outside private FRC fee regulation"
                    disabled={isSubmitting}
                    className="w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground outline-none transition-colors focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40 disabled:opacity-60"
                    {...register("frcNotApplicableReason")}
                  />
                  <FieldError
                    message={errors.frcNotApplicableReason?.message}
                  />
                </div>
              )}

              {mode === "edit" && (
                <div className="grid grid-cols-1 gap-4 border-t border-border pt-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label
                      htmlFor="claim-status"
                      className="text-sm font-medium text-foreground"
                    >
                      Claim status
                    </label>
                    <select
                      id="claim-status"
                      disabled={isSubmitting}
                      className={selectClass}
                      {...register("claimStatus")}
                    >
                      {CLAIM_STATUS_OPTIONS.map((status) => (
                        <option key={status} value={status}>
                          {status.charAt(0).toUpperCase() + status.slice(1)}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2 pt-1">
                    <p className="text-sm font-medium text-foreground">
                      Verification labels
                    </p>
                    <div className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="size-3.5 accent-primary"
                          {...register("frcVerified")}
                        />
                        <span>FRC verified</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="size-3.5 accent-primary"
                          {...register("udiseVerified")}
                        />
                        <span>UDISE verified</span>
                      </label>
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          className="size-3.5 accent-primary"
                          {...register("cbseDisclosureVerified")}
                        />
                        <span>Disclosure verified</span>
                      </label>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* Form Action Footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border bg-card px-5 py-3.5">
            <Link
              href="/admin/schools"
              className="text-sm font-medium text-muted-foreground transition-colors hover:text-foreground whitespace-nowrap shrink-0"
            >
              Back to schools
            </Link>

            <Button
              type="submit"
              disabled={isSubmitting || !dbConfigured}
              className="cursor-pointer whitespace-nowrap shrink-0"
            >
              {isSubmitting ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Save className="size-4" aria-hidden="true" />
              )}
              <span>
                {mode === "create"
                  ? isSubmitting
                    ? "Saving draft..."
                    : "Save as draft"
                  : isSubmitting
                    ? "Saving changes..."
                    : "Save changes"}
              </span>
            </Button>
          </div>
        </form>

        {/* Fee Schedules Panel (edit mode only, once school ID exists) */}
        {mode === "edit" && initialSchool && (
          <FeeSchedulesPanel
            schoolId={initialSchool.id}
            initialSchedules={initialFeeSchedules}
            disabled={!dbConfigured}
            onCountChange={setFeeScheduleCount}
          />
        )}
      </div>

      {/* Sidebar Column: Completeness & Publish Gate */}
      <aside className="space-y-4">
        <div className="rounded-lg border border-border bg-card p-5 xl:sticky xl:top-6">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">
              Publish Gate
            </h2>
            <span className="rounded-md border border-border bg-muted px-2 py-0.5 text-xs font-medium capitalize text-foreground">
              {currentStatus}
            </span>
          </div>

          <div className="mt-4">
            <div className="flex items-baseline justify-between text-xs">
              <span className="text-muted-foreground">Completeness</span>
              <span className="font-semibold text-foreground tabular-nums">
                {liveCompleteness.percentage}%
              </span>
            </div>
            <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full transition-all ${
                  liveCompleteness.canPublish
                    ? "bg-emerald-600 dark:bg-emerald-500"
                    : "bg-foreground/70"
                }`}
                style={{ width: `${liveCompleteness.percentage}%` }}
              />
            </div>
          </div>

          <ul className="mt-5 space-y-3 border-t border-border pt-4">
            {liveCompleteness.checks.map((check) => (
              <li key={check.id} className="flex items-start gap-2.5 text-xs">
                {check.passed ? (
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                ) : (
                  <Circle
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0">
                  <p
                    className={`font-medium ${
                      check.passed ? "text-foreground" : "text-muted-foreground"
                    }`}
                  >
                    {check.label}
                  </p>
                  <p className="mt-0.5 leading-relaxed text-muted-foreground break-words">
                    {check.detail}
                  </p>
                </div>
              </li>
            ))}
          </ul>

          {mode === "edit" && factCompleteness && initialSchool && (
            <div
              className={`mt-4 rounded-md border p-3 text-xs ${
                factCompleteness.isLow
                  ? "border-amber-300 bg-amber-50 text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-200"
                  : "border-border bg-muted/25 text-muted-foreground"
              }`}
            >
              <div className="flex items-start gap-2">
                {factCompleteness.isLow ? (
                  <AlertTriangle
                    className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400"
                    aria-hidden="true"
                  />
                ) : (
                  <CheckCircle2
                    className="mt-0.5 size-4 shrink-0 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                )}
                <div className="min-w-0 space-y-1">
                  <p className="font-medium text-foreground dark:text-inherit">
                    {factCompleteness.isLow
                      ? `Optional warning: Low facts completeness (${factCompleteness.percentage}%)`
                      : `Official facts: ${factCompleteness.percentage}% complete (${factCompleteness.filledCount}/${factCompleteness.totalCount})`}
                  </p>
                  {factCompleteness.isLow && (
                    <p className="leading-relaxed text-amber-900 dark:text-amber-200/90">
                      Does not block publishing. Missing:{" "}
                      {factCompleteness.missingFields.join(", ")}.
                    </p>
                  )}
                  <Link
                    href={`/admin/schools/${initialSchool.id}/facts`}
                    className="inline-block font-medium underline underline-offset-4 hover:opacity-80"
                  >
                    {factCompleteness.isLow
                      ? "Add school facts"
                      : "Manage school facts"}
                  </Link>
                </div>
              </div>
            </div>
          )}

          {mode === "create" ? (
            <p className="mt-5 border-t border-border pt-4 text-xs leading-relaxed text-muted-foreground">
              New schools are saved as <strong className="text-foreground">draft</strong>.
              Save the school first to add fee schedules and unlock publishing.
            </p>
          ) : (
            <div className="mt-5 space-y-2.5 border-t border-border pt-4">
              {currentStatus === "published" ? (
                <>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={publishBusy || !dbConfigured}
                    onClick={handleUnpublish}
                    className="w-full cursor-pointer"
                  >
                    {publishBusy ? (
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <EyeOff className="size-4" aria-hidden="true" />
                    )}
                    <span>Unpublish to draft</span>
                  </Button>

                  <Link
                    href={`/schools/${initialSchool?.slug}`}
                    className="inline-flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-border bg-background px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
                  >
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                    <span>View public page</span>
                  </Link>
                </>
              ) : (
                <>
                  <Button
                    type="button"
                    disabled={
                      !liveCompleteness.canPublish ||
                      publishBusy ||
                      !dbConfigured ||
                      isDirty
                    }
                    onClick={handlePublish}
                    className="w-full cursor-pointer"
                  >
                    {publishBusy ? (
                      <Loader2
                        className="size-4 animate-spin"
                        aria-hidden="true"
                      />
                    ) : (
                      <Rocket className="size-4" aria-hidden="true" />
                    )}
                    <span>Publish school</span>
                  </Button>
                  {isDirty && liveCompleteness.canPublish && (
                    <p className="text-xs text-muted-foreground">
                      Save your pending changes first to enable publishing.
                    </p>
                  )}
                  {!liveCompleteness.canPublish && (
                    <p className="text-xs text-muted-foreground">
                      Complete all checklist items above to unlock publishing.
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </div>
      </aside>
    </div>
  );
}
