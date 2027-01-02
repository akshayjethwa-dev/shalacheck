"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  PencilLine,
  RotateCcw,
  Search,
  Star,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  X,
} from "lucide-react";
import { REJECTION_REASON_LABELS } from "@/lib/reviews/moderation";
import {
  CHILD_CLASS_BANDS,
  HOMEWORK_LOAD_OPTIONS,
  MAX_REVIEW_TEXT_LENGTH,
  MIN_RATED_DIMENSIONS,
  MIN_REVIEW_TEXT_LENGTH,
  REVIEWER_ROLES,
  REVIEW_LANGUAGES,
  SCORED_RATING_DIMENSIONS,
  SUBMISSION_KIND_OPTIONS,
  TEACHER_CHANGES_OPTIONS,
  TOTAL_SCORED_DIMENSIONS,
  TRANSPORT_MODE_OPTIONS,
  YEARS_AT_SCHOOL_OPTIONS,
  countRatedDimensions,
  hasAnyOperationalExperience,
  structuredReviewSchema,
  type ChildClassBandValue,
  type ReviewLanguageValue,
  type ReviewerRoleValue,
  type ScoredRatingKey,
  type YearsAtSchoolValue,
} from "@/lib/schemas/review";
import { sanitizeOperationalExperience } from "@/lib/reviews/operational-aggregate";
import type {
  HomeworkLoad,
  OperationalExperience,
  OwnerEditableReview,
  ReviewerReviewRatings,
  ReviewerSubmittedSchoolSummary,
  ReviewRejectionReasonCategory,
  ReviewSubmissionKind,
  TeacherChangesLevel,
  TransportMode,
} from "@/types";
import type { ReviewableSchoolOption } from "@/components/public/write-review-flow";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

interface ReviewFormProps {
  schools: ReviewableSchoolOption[];
  initialSchoolSlug?: string;
  initialEditMode?: boolean;
  initialExistingReview?: OwnerEditableReview | null;
  initialSubmittedSummaries?: ReviewerSubmittedSchoolSummary[];
  onSessionExpired: () => void;
}

const DUPLICATE_PROMPT = "You already reviewed this school — edit your review?";
const DRAFT_STORAGE_PREFIX = "shalacheck_review_draft_v1";

interface ReviewDraftPayload {
  schoolSlug: string;
  submissionKind?: ReviewSubmissionKind;
  role: ReviewerRoleValue;
  childClassBand: ChildClassBandValue;
  yearsAtSchool: YearsAtSchoolValue;
  ratings: ReviewerReviewRatings;
  academicPressure?: number;
  operational?: OperationalExperience;
  wouldRecommend: "yes" | "no" | "";
  worksWell: string;
  couldBeBetter: string;
  language: ReviewLanguageValue;
  savedAt: string;
}

function getDraftStorageKey(editingReviewId: string | null): string {
  return editingReviewId
    ? `${DRAFT_STORAGE_PREFIX}:edit:${editingReviewId}`
    : `${DRAFT_STORAGE_PREFIX}:new`;
}

function readStoredDraft(key: string): ReviewDraftPayload | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReviewDraftPayload>;
    if (!parsed || typeof parsed !== "object") return null;
    const validRoles = new Set(["parent", "student", "alumni", "teacher"]);
    const validBands = new Set([
      "pre_primary",
      "primary",
      "middle",
      "secondary",
      "sr_secondary",
    ]);
    const validYears = new Set(["current", "left", "alumni"]);
    const validLangs = new Set(["en", "gu", "hi"]);
    const validRec = new Set(["yes", "no", ""]);

    return {
      schoolSlug: typeof parsed.schoolSlug === "string" ? parsed.schoolSlug : "",
      role: validRoles.has(String(parsed.role))
        ? (parsed.role as ReviewerRoleValue)
        : "parent",
      childClassBand: validBands.has(String(parsed.childClassBand))
        ? (parsed.childClassBand as ChildClassBandValue)
        : "primary",
      yearsAtSchool: validYears.has(String(parsed.yearsAtSchool))
        ? (parsed.yearsAtSchool as YearsAtSchoolValue)
        : "current",
      ratings:
        parsed.ratings && typeof parsed.ratings === "object"
          ? (parsed.ratings as ReviewerReviewRatings)
          : {},
      ...(typeof parsed.academicPressure === "number" &&
      parsed.academicPressure >= 1 &&
      parsed.academicPressure <= 5
        ? { academicPressure: parsed.academicPressure }
        : {}),
      submissionKind:
        parsed.submissionKind === "fee_report" ? "fee_report" : "review",
      ...(sanitizeOperationalExperience(parsed.operational)
        ? { operational: sanitizeOperationalExperience(parsed.operational) }
        : {}),
      wouldRecommend: validRec.has(String(parsed.wouldRecommend ?? ""))
        ? ((parsed.wouldRecommend ?? "") as "yes" | "no" | "")
        : "",
      worksWell: typeof parsed.worksWell === "string" ? parsed.worksWell : "",
      couldBeBetter:
        typeof parsed.couldBeBetter === "string" ? parsed.couldBeBetter : "",
      language: validLangs.has(String(parsed.language))
        ? (parsed.language as ReviewLanguageValue)
        : "en",
      savedAt:
        typeof parsed.savedAt === "string"
          ? parsed.savedAt
          : new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

function clearStoredDraft(key: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Ignore storage access errors
  }
}

function formatEditedDate(iso: string | undefined): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return date.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function OptionalStarRow({
  label,
  hint,
  value,
  onChange,
  lowLabel,
  highLabel,
}: {
  label: string;
  hint?: string;
  value: number | undefined;
  onChange: (next: number | undefined) => void;
  lowLabel?: string;
  highLabel?: string;
}) {
  return (
    <div className="space-y-2 border border-border bg-background p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-medium text-foreground">{label}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <span className="font-mono text-xs text-muted-foreground tabular-nums">
            {value ? `${value}/5` : "Not rated"}
          </span>
          {value !== undefined && (
            <button
              type="button"
              onClick={() => onChange(undefined)}
              className="text-[11px] font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div
        className="flex flex-wrap items-center gap-1.5"
        role="radiogroup"
        aria-label={label}
      >
        {[1, 2, 3, 4, 5].map((star) => {
          const active = value !== undefined && star <= value;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={value === star}
              aria-label={`${label}: ${star} out of 5`}
              onClick={() => onChange(value === star ? undefined : star)}
              className={`inline-flex h-9 w-9 items-center justify-center border transition-colors ${
                active
                  ? "border-foreground bg-foreground text-background"
                  : "border-border bg-background text-muted-foreground hover:border-foreground/50 hover:text-foreground"
              }`}
            >
              <Star
                className={`h-4 w-4 ${active ? "fill-current" : ""}`}
                aria-hidden="true"
              />
            </button>
          );
        })}
        {(lowLabel || highLabel) && (
          <span className="ml-2 text-[11px] text-muted-foreground">
            {lowLabel} · {highLabel}
          </span>
        )}
      </div>
    </div>
  );
}

export function ReviewForm({
  schools,
  initialSchoolSlug,
  initialEditMode = false,
  initialExistingReview = null,
  initialSubmittedSummaries = [],
  onSessionExpired,
}: ReviewFormProps) {
  const router = useRouter();

  const [submittedSummaries, setSubmittedSummaries] = useState<
    ReviewerSubmittedSchoolSummary[]
  >(initialSubmittedSummaries);

  const reviewedSlugSet = useMemo(
    () => new Set(submittedSummaries.map((item) => item.schoolSlug)),
    [submittedSummaries]
  );

  // School picker state
  const matchedInitialSlug = useMemo(() => {
    if (initialExistingReview?.schoolSlug) return initialExistingReview.schoolSlug;
    if (!initialSchoolSlug) return "";
    return schools.some((s) => s.slug === initialSchoolSlug)
      ? initialSchoolSlug
      : "";
  }, [initialExistingReview, initialSchoolSlug, schools]);

  const [schoolSlug, setSchoolSlug] = useState(matchedInitialSlug);
  const reviewStartTrackedRef = useRef<string | null>(null);

  useEffect(() => {
    const key = `${schoolSlug || "unselected"}:${initialEditMode ? "edit" : "new"}`;
    if (reviewStartTrackedRef.current === key) return;
    reviewStartTrackedRef.current = key;
    trackAnalyticsEvent(
      "review_start",
      {
        ...(schoolSlug ? { schoolSlug } : {}),
        isEdit: Boolean(initialEditMode),
      },
      { dedupeKey: `review_start:${key}` }
    );
  }, [schoolSlug, initialEditMode]);
  const [schoolQuery, setSchoolQuery] = useState("");
  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement>(null);

  // Editing existing review state
  const [editingReview, setEditingReview] = useState<OwnerEditableReview | null>(
    initialExistingReview
  );
  const [duplicateNotice, setDuplicateNotice] = useState<string | null>(
    initialExistingReview && (initialEditMode || matchedInitialSlug)
      ? DUPLICATE_PROMPT
      : null
  );
  const [loadingExisting, setLoadingExisting] = useState(false);

  // Structured review fields
  const [role, setRole] = useState<ReviewerRoleValue>(
    initialExistingReview?.role ?? "parent"
  );
  const [childClassBand, setChildClassBand] = useState<ChildClassBandValue>(
    initialExistingReview?.childClassBand ?? "primary"
  );
  const [yearsAtSchool, setYearsAtSchool] = useState<YearsAtSchoolValue>(
    initialExistingReview?.yearsAtSchool ?? "current"
  );
  const [submissionKind, setSubmissionKind] = useState<ReviewSubmissionKind>(
    initialExistingReview?.submissionKind ?? "review"
  );
  const [ratings, setRatings] = useState<ReviewerReviewRatings>(
    initialExistingReview?.ratings ?? {}
  );
  const [academicPressure, setAcademicPressure] = useState<number | undefined>(
    initialExistingReview?.academicPressure
  );
  const [operational, setOperational] = useState<OperationalExperience>(
    initialExistingReview?.operational ?? {}
  );
  const [commuteMinutesInput, setCommuteMinutesInput] = useState<string>(
    initialExistingReview?.operational?.commuteMinutes !== undefined
      ? String(initialExistingReview.operational.commuteMinutes)
      : ""
  );
  const [wouldRecommend, setWouldRecommend] = useState<"yes" | "no" | "">(
    initialExistingReview?.wouldRecommend ?? ""
  );
  const [worksWell, setWorksWell] = useState(
    initialExistingReview?.worksWell ?? ""
  );
  const [couldBeBetter, setCouldBeBetter] = useState(
    initialExistingReview?.couldBeBetter ?? ""
  );
  const [language, setLanguage] = useState<ReviewLanguageValue>(
    initialExistingReview?.language ?? "en"
  );

  // Submission / feedback state
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [completedResult, setCompletedResult] = useState<{
    mode: "created" | "updated";
    review: OwnerEditableReview;
    moderation?: {
      decision: "manual_review" | "reject";
      maskedProfanity?: boolean;
      requiresManualReview?: boolean;
      hasAllegationKeywords?: boolean;
      rejectionReasonCategory?: ReviewRejectionReasonCategory | null;
      rejectionNote?: string | null;
    };
  } | null>(null);

  // Soft-delete state
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deletedSchoolName, setDeletedSchoolName] = useState<string | null>(
    null
  );

  // Draft autosave state (never stores phone numbers, OTPs, or tokens)
  const draftKey = getDraftStorageKey(editingReview?.id ?? null);
  const [draftHydratedKey, setDraftHydratedKey] = useState<string | null>(null);
  const [draftRestoredAt, setDraftRestoredAt] = useState<string | null>(null);
  const [draftSavedAt, setDraftSavedAt] = useState<string | null>(null);

  const schoolSearchId = useId();
  const schoolListboxId = useId();
  const roleId = useId();
  const bandId = useId();
  const yearsId = useId();
  const langId = useId();
  const worksWellId = useId();
  const couldBeBetterId = useId();
  const commuteMinutesId = useId();
  const transportModeId = useId();

  // Restore saved draft from localStorage once per form mode/reviewId
  useEffect(() => {
    if (completedResult || deletedSchoolName) return;
    const key = draftKey;
    const timer = window.setTimeout(() => {
      const stored = readStoredDraft(key);
      if (stored) {
        if (!editingReview && stored.schoolSlug) {
          const validSchool = schools.some((s) => s.slug === stored.schoolSlug);
          if (validSchool && !initialSchoolSlug) {
            setSchoolSlug(stored.schoolSlug);
          }
        }
        setRole(stored.role);
        setChildClassBand(stored.childClassBand);
        setYearsAtSchool(stored.yearsAtSchool);
        setSubmissionKind(stored.submissionKind ?? "review");
        setRatings(stored.ratings);
        setAcademicPressure(stored.academicPressure);
        const restoredOp = sanitizeOperationalExperience(stored.operational) ?? {};
        setOperational(restoredOp);
        setCommuteMinutesInput(
          restoredOp.commuteMinutes !== undefined
            ? String(restoredOp.commuteMinutes)
            : ""
        );
        setWouldRecommend(stored.wouldRecommend);
        setWorksWell(stored.worksWell);
        setCouldBeBetter(stored.couldBeBetter);
        setLanguage(stored.language);
        setDraftRestoredAt(stored.savedAt);
        setDraftSavedAt(stored.savedAt);
      } else {
        setDraftRestoredAt(null);
      }
      setDraftHydratedKey(key);
    }, 0);
    return () => window.clearTimeout(timer);
  }, [
    draftKey,
    completedResult,
    deletedSchoolName,
    editingReview,
    schools,
    initialSchoolSlug,
  ]);

  // Debounced autosave to localStorage
  useEffect(() => {
    if (draftHydratedKey !== draftKey || completedResult || deletedSchoolName) {
      return;
    }

    const hasNewContent =
      Boolean(schoolSlug) ||
      submissionKind !== "review" ||
      Object.keys(ratings).length > 0 ||
      academicPressure !== undefined ||
      hasAnyOperationalExperience(operational) ||
      wouldRecommend !== "" ||
      worksWell.trim().length > 0 ||
      couldBeBetter.trim().length > 0 ||
      role !== "parent" ||
      childClassBand !== "primary" ||
      yearsAtSchool !== "current" ||
      language !== "en";

    const hasEditChanges = editingReview
      ? role !== editingReview.role ||
        submissionKind !== (editingReview.submissionKind ?? "review") ||
        childClassBand !== editingReview.childClassBand ||
        yearsAtSchool !== editingReview.yearsAtSchool ||
        academicPressure !== editingReview.academicPressure ||
        JSON.stringify(operational) !==
          JSON.stringify(editingReview.operational ?? {}) ||
        wouldRecommend !== editingReview.wouldRecommend ||
        worksWell !== editingReview.worksWell ||
        couldBeBetter !== editingReview.couldBeBetter ||
        language !== editingReview.language ||
        JSON.stringify(ratings) !== JSON.stringify(editingReview.ratings ?? {})
      : false;

    if (editingReview ? !hasEditChanges : !hasNewContent) {
      return;
    }

    const timer = window.setTimeout(() => {
      const savedAt = new Date().toISOString();
      const cleanedOp = sanitizeOperationalExperience(operational);
      const payload: ReviewDraftPayload = {
        schoolSlug,
        submissionKind,
        role,
        childClassBand,
        yearsAtSchool,
        ratings,
        ...(academicPressure !== undefined ? { academicPressure } : {}),
        ...(cleanedOp ? { operational: cleanedOp } : {}),
        wouldRecommend,
        worksWell,
        couldBeBetter,
        language,
        savedAt,
      };
      try {
        window.localStorage.setItem(draftKey, JSON.stringify(payload));
        setDraftSavedAt(savedAt);
      } catch {
        // Ignore quota / privacy mode errors
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [
    draftKey,
    draftHydratedKey,
    completedResult,
    deletedSchoolName,
    editingReview,
    schoolSlug,
    submissionKind,
    role,
    childClassBand,
    yearsAtSchool,
    ratings,
    academicPressure,
    operational,
    wouldRecommend,
    worksWell,
    couldBeBetter,
    language,
  ]);

  // Close dropdown on outside click
  useEffect(() => {
    const onPointerDown = (event: MouseEvent) => {
      if (
        pickerRef.current &&
        !pickerRef.current.contains(event.target as Node)
      ) {
        setPickerOpen(false);
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    return () => document.removeEventListener("mousedown", onPointerDown);
  }, []);

  const selectedSchool = useMemo(
    () => schools.find((s) => s.slug === schoolSlug) ?? null,
    [schools, schoolSlug]
  );

  const filteredSchools = useMemo(() => {
    const q = schoolQuery.trim().toLowerCase();
    if (!q) return schools;
    return schools.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.city.toLowerCase().includes(q) ||
        s.board.toLowerCase().includes(q) ||
        s.medium.toLowerCase().includes(q)
    );
  }, [schools, schoolQuery]);

  const ratedCount = countRatedDimensions(ratings);
  const allEightRated = ratedCount === TOTAL_SCORED_DIMENSIONS;
  const worksWellLen = worksWell.trim().length;
  const couldBeBetterLen = couldBeBetter.trim().length;

  const populateFromReview = (review: OwnerEditableReview) => {
    setEditingReview(review);
    setSchoolSlug(review.schoolSlug);
    setSubmissionKind(review.submissionKind ?? "review");
    setRole(review.role);
    setChildClassBand(review.childClassBand);
    setYearsAtSchool(review.yearsAtSchool);
    setRatings(review.ratings ?? {});
    setAcademicPressure(review.academicPressure);
    const nextOp = review.operational ?? {};
    setOperational(nextOp);
    setCommuteMinutesInput(
      nextOp.commuteMinutes !== undefined ? String(nextOp.commuteMinutes) : ""
    );
    setWouldRecommend(review.wouldRecommend);
    setWorksWell(review.worksWell ?? "");
    setCouldBeBetter(review.couldBeBetter ?? "");
    setLanguage(review.language ?? "en");
    setErrorMessage(null);
    setFieldErrors({});
    setConfirmingDelete(false);
    setDeletedSchoolName(null);
  };

  const discardCurrentDraft = () => {
    clearStoredDraft(draftKey);
    setDraftRestoredAt(null);
    setDraftSavedAt(null);
    if (editingReview) {
      populateFromReview(editingReview);
    } else {
      setSubmissionKind("review");
      setRole("parent");
      setChildClassBand("primary");
      setYearsAtSchool("current");
      setRatings({});
      setAcademicPressure(undefined);
      setOperational({});
      setCommuteMinutesInput("");
      setWouldRecommend("");
      setWorksWell("");
      setCouldBeBetter("");
      setLanguage("en");
      setErrorMessage(null);
      setFieldErrors({});
    }
  };

  const resetFormForNewSchool = (nextSlug = "") => {
    setCompletedResult(null);
    setDeletedSchoolName(null);
    setConfirmingDelete(false);
    setEditingReview(null);
    setDuplicateNotice(null);
    setDraftRestoredAt(null);
    setDraftSavedAt(null);
    setSchoolSlug(nextSlug);
    setSchoolQuery("");
    setSubmissionKind("review");
    setRole("parent");
    setChildClassBand("primary");
    setYearsAtSchool("current");
    setRatings({});
    setAcademicPressure(undefined);
    setOperational({});
    setCommuteMinutesInput("");
    setWouldRecommend("");
    setWorksWell("");
    setCouldBeBetter("");
    setLanguage("en");
    setErrorMessage(null);
    setFieldErrors({});
    if (nextSlug) {
      router.replace(`/write-review?school=${encodeURIComponent(nextSlug)}`, {
        scroll: false,
      });
    } else {
      router.replace("/write-review", { scroll: false });
    }
  };

  const redirectToEditExistingReview = (
    slug: string,
    review: OwnerEditableReview
  ) => {
    populateFromReview(review);
    setDuplicateNotice(DUPLICATE_PROMPT);
    setCompletedResult(null);
    router.replace(
      `/write-review?school=${encodeURIComponent(slug)}&edit=1`,
      { scroll: false }
    );
  };

  const handleSelectSchool = async (school: ReviewableSchoolOption) => {
    setPickerOpen(false);
    setSchoolQuery("");
    setErrorMessage(null);
    setFieldErrors((prev) => {
      const next = { ...prev };
      delete next.schoolSlug;
      return next;
    });

    // If switching away from an existing edit back to another school, reset edit state first.
    if (editingReview && editingReview.schoolSlug !== school.slug) {
      resetFormForNewSchool(school.slug);
    } else {
      setSchoolSlug(school.slug);
      setDuplicateNotice(null);
      router.replace(
        `/write-review?school=${encodeURIComponent(school.slug)}`,
        { scroll: false }
      );
    }

    // Check if the reviewer has already reviewed this school and redirect straight to edit mode.
    setLoadingExisting(true);
    try {
      const res = await fetch(
        `/api/reviewer/reviews?school=${encodeURIComponent(school.slug)}`,
        { cache: "no-store" }
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      if (!res.ok) return;
      const data = (await res.json()) as {
        ok?: boolean;
        review?: OwnerEditableReview | null;
      };
      if (data.ok && data.review) {
        redirectToEditExistingReview(school.slug, data.review);
      } else {
        setEditingReview(null);
        setDuplicateNotice(null);
      }
    } catch {
      // Non-fatal: POST endpoint still enforces dedupe & redirects cleanly on 409.
    } finally {
      setLoadingExisting(false);
    }
  };

  const setDimensionRating = (key: ScoredRatingKey, next: number | undefined) => {
    setRatings((prev) => {
      const copy: ReviewerReviewRatings = { ...prev };
      if (next === undefined) {
        delete copy[key];
      } else {
        copy[key] = next;
      }
      return copy;
    });
    setFieldErrors((prev) => {
      const copy = { ...prev };
      delete copy.ratings;
      delete copy.worksWell;
      return copy;
    });
  };

  const handleSubmit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);
    setFieldErrors({});

    const rawCommute = commuteMinutesInput.trim();
    if (rawCommute.length > 0 && !/^\d+$/.test(rawCommute)) {
      setFieldErrors({
        operational: "Commute time must be a whole number of minutes (0–240).",
      });
      setErrorMessage(
        "Commute time must be a whole number of minutes (0–240)."
      );
      return;
    }

    const cleanedOperational = sanitizeOperationalExperience({
      ...operational,
      commuteMinutes: rawCommute.length > 0 ? Number(rawCommute) : undefined,
    });

    const payload = {
      schoolSlug,
      submissionKind,
      role,
      childClassBand,
      yearsAtSchool,
      ratings,
      ...(academicPressure !== undefined ? { academicPressure } : {}),
      ...(cleanedOperational ? { operational: cleanedOperational } : {}),
      wouldRecommend: wouldRecommend || undefined,
      worksWell: worksWell.trim(),
      couldBeBetter: couldBeBetter.trim(),
      language,
    };

    const parsed = structuredReviewSchema.safeParse(payload);
    if (!parsed.success) {
      const mapped: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const key = String(issue.path[0] ?? "form");
        if (!mapped[key]) mapped[key] = issue.message;
      }
      setFieldErrors(mapped);
      setErrorMessage(
        parsed.error.issues[0]?.message ??
          "Please check the highlighted fields before submitting."
      );
      return;
    }

    setSubmitting(true);
    try {
      const isEditing = Boolean(editingReview);
      const endpoint = isEditing
        ? `/api/reviewer/reviews/${encodeURIComponent(editingReview!.id)}`
        : "/api/reviewer/reviews";
      const method = isEditing ? "PUT" : "POST";

      const res = await fetch(endpoint, {
        method,
        headers: {
          "Content-Type": "application/json",
          "X-Requested-With": "shalacheck",
        },
        body: JSON.stringify(parsed.data),
      });

      const data = (await res.json()) as {
        ok?: boolean;
        code?: string;
        error?: string;
        review?: OwnerEditableReview | null;
        moderation?: {
          decision: "manual_review" | "reject";
          maskedProfanity?: boolean;
          requiresManualReview?: boolean;
          hasAllegationKeywords?: boolean;
          rejectionReasonCategory?: ReviewRejectionReasonCategory | null;
          rejectionNote?: string | null;
        };
      };

      if (res.status === 401) {
        onSessionExpired();
        return;
      }

      if (res.status === 409 && data.code === "DUPLICATE_REVIEW") {
        if (data.review) {
          redirectToEditExistingReview(parsed.data.schoolSlug, data.review);
        } else {
          setDuplicateNotice(data.error || DUPLICATE_PROMPT);
        }
        setErrorMessage(data.error || DUPLICATE_PROMPT);
        return;
      }

      if (!res.ok || !data.ok || !data.review) {
        setErrorMessage(
          data.error ||
            "Could not save your review right now. Please try again."
        );
        return;
      }

      const saved = data.review;
      // Clear autosaved draft immediately on successful submission or edit
      clearStoredDraft(draftKey);
      clearStoredDraft(getDraftStorageKey(null));
      clearStoredDraft(getDraftStorageKey(saved.id));
      setDraftRestoredAt(null);
      setDraftSavedAt(null);
      setConfirmingDelete(false);
      setEditingReview(saved);
      setDuplicateNotice(null);
      setSubmittedSummaries((prev) => {
        const without = prev.filter((item) => item.schoolSlug !== saved.schoolSlug);
        return [
          {
            id: saved.id,
            schoolSlug: saved.schoolSlug,
            schoolName: saved.schoolName,
            status: saved.status,
            updatedAt: saved.updatedAt ?? saved.createdAt,
            ...(saved.editedAt ? { editedAt: saved.editedAt } : {}),
            ...(saved.editedAfterSchoolResponse
              ? { editedAfterSchoolResponse: true }
              : {}),
            ...(saved.moderationReasonCategory
              ? { moderationReasonCategory: saved.moderationReasonCategory }
              : {}),
            ...(saved.moderationNote
              ? { moderationNote: saved.moderationNote }
              : {}),
          },
          ...without,
        ];
      });
      setCompletedResult({
        mode: isEditing ? "updated" : "created",
        review: saved,
        moderation: data.moderation,
      });
    } catch {
      setErrorMessage(
        "Network error while saving your review. Please try again."
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!editingReview) return;
    setDeleting(true);
    setErrorMessage(null);
    try {
      const res = await fetch(
        `/api/reviewer/reviews/${encodeURIComponent(editingReview.id)}`,
        {
          method: "DELETE",
          headers: { "X-Requested-With": "shalacheck" },
        }
      );
      if (res.status === 401) {
        onSessionExpired();
        return;
      }
      const data = (await res.json()) as {
        ok?: boolean;
        error?: string;
        schoolName?: string;
      };
      if (!res.ok || !data.ok) {
        setErrorMessage(
          data.error || "Could not delete your review right now. Please try again."
        );
        return;
      }

      clearStoredDraft(getDraftStorageKey(editingReview.id));
      clearStoredDraft(getDraftStorageKey(null));
      setDraftRestoredAt(null);
      setDraftSavedAt(null);
      setSubmittedSummaries((prev) =>
        prev.filter((item) => item.id !== editingReview.id)
      );
      const removedName = data.schoolName || editingReview.schoolName;
      setEditingReview(null);
      setDuplicateNotice(null);
      setConfirmingDelete(false);
      setDeletedSchoolName(removedName);
      router.replace("/write-review", { scroll: false });
    } catch {
      setErrorMessage(
        "Network error while deleting your review. Please try again."
      );
    } finally {
      setDeleting(false);
    }
  };

  if (deletedSchoolName) {
    return (
      <section className="border border-border bg-card p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3 text-foreground">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700"
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-medium">
              Review deleted
            </h2>
            <p className="text-sm leading-relaxed text-muted-foreground">
              Your review for{" "}
              <span className="font-medium text-foreground">
                {deletedSchoolName}
              </span>{" "}
              has been removed from public listings and the school&apos;s
              parent score aggregate has been recomputed.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          <button
            type="button"
            onClick={() => resetFormForNewSchool("")}
            className="inline-flex h-9 items-center justify-center border border-foreground bg-foreground px-4 font-medium text-background transition-colors hover:bg-foreground/90"
          >
            Write a review for another school
          </button>
          <Link
            href="/#directory"
            className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
          >
            Browse schools
          </Link>
        </div>
      </section>
    );
  }

  if (completedResult) {
    const { mode, review, moderation } = completedResult;
    const editedDateLabel = formatEditedDate(review.editedAt);
    const isRejected = review.status === "rejected";
    const reasonLabel = review.moderationReasonCategory
      ? REJECTION_REASON_LABELS[review.moderationReasonCategory]
      : moderation?.rejectionReasonCategory
        ? REJECTION_REASON_LABELS[moderation.rejectionReasonCategory]
        : null;
    const reasonNote =
      review.moderationNote ?? moderation?.rejectionNote ?? null;

    if (isRejected) {
      return (
        <section className="border border-destructive/40 bg-destructive/5 p-6 sm:p-8 space-y-5">
          <div className="flex items-start gap-3 text-foreground">
            <AlertTriangle
              className="mt-0.5 h-5 w-5 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <div className="space-y-2">
              <h2 className="font-display text-2xl font-medium">
                Review held back — please revise and resubmit
              </h2>
              <p className="text-sm leading-relaxed text-muted-foreground">
                Your review for{" "}
                <span className="font-medium text-foreground">
                  {review.schoolName}
                </span>{" "}
                could not be submitted for publication because it triggered{" "}
                {reasonLabel ? (
                  <span className="font-medium text-destructive">
                    {reasonLabel}
                  </span>
                ) : (
                  "an automated check"
                )}
                .
              </p>
              {reasonNote && (
                <p className="border border-destructive/25 bg-background px-3.5 py-2.5 text-xs leading-relaxed text-foreground">
                  {reasonNote}
                </p>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
            <button
              type="button"
              onClick={() => {
                populateFromReview(review);
                setDuplicateNotice(null);
                setCompletedResult(null);
              }}
              className="inline-flex h-9 items-center justify-center gap-1.5 border border-foreground bg-foreground px-4 font-medium text-background transition-colors hover:bg-foreground/90"
            >
              <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Edit &amp; resubmit review</span>
            </button>
            <button
              type="button"
              onClick={() => resetFormForNewSchool("")}
              className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
            >
              Review another school
            </button>
          </div>
        </section>
      );
    }

    const heldForManual =
      moderation?.hasAllegationKeywords ||
      moderation?.requiresManualReview ||
      review.hasAllegationKeywords ||
      review.requiresManualReview;
    const maskedWords =
      moderation?.maskedProfanity || review.maskedProfanity;

    return (
      <section className="border border-emerald-300 bg-emerald-50/50 p-6 sm:p-8 space-y-5">
        <div className="flex items-start gap-3 text-emerald-950">
          <CheckCircle2
            className="mt-0.5 h-5 w-5 shrink-0"
            aria-hidden="true"
          />
          <div className="space-y-1.5">
            <h2 className="font-display text-2xl font-medium">
              {mode === "updated"
                ? review.resubmittedAfterRejection
                  ? "Review resubmitted"
                  : "Review updated"
                : "Anonymous review submitted"}
            </h2>
            <p className="text-sm leading-relaxed">
              Thank you for sharing your experience at{" "}
              <span className="font-medium">{review.schoolName}</span>. Your{" "}
              {mode === "updated" ? "updated " : ""}review is queued for
              moderation before appearing on the school&apos;s Parent Experience
              tab. Your phone number is never attached to the public record.
            </p>
            {(heldForManual || maskedWords) && (
              <div className="mt-2 space-y-1 border border-amber-300/80 bg-amber-50/80 px-3 py-2 text-xs text-amber-950">
                {heldForManual && (
                  <p>
                    This review is held for human manual review before
                    publishing.
                  </p>
                )}
                {maskedWords && (
                  <p>
                    Some mild profanity in your text was automatically masked
                    before queuing for review.
                  </p>
                )}
              </div>
            )}
            {(editedDateLabel || review.editedAfterSchoolResponse) && (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 font-mono text-[11px] text-emerald-900">
                {editedDateLabel && <span>Edited on {editedDateLabel}</span>}
                {review.editedAfterSchoolResponse && (
                  <span className="font-medium underline underline-offset-2">
                    Edited after school response
                  </span>
                )}
              </div>
            )}
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1 text-xs">
          <Link
            href={`/schools/${review.schoolSlug}?tab=parent-experience`}
            className="inline-flex h-9 items-center justify-center border border-foreground bg-foreground px-4 font-medium text-background transition-colors hover:bg-foreground/90"
          >
            Back to school profile
          </Link>
          <button
            type="button"
            onClick={() => {
              populateFromReview(review);
              setDuplicateNotice(DUPLICATE_PROMPT);
              setCompletedResult(null);
            }}
            className="inline-flex h-9 items-center justify-center gap-1.5 border border-border bg-background px-4 font-medium text-foreground transition-colors hover:bg-muted"
          >
            <PencilLine className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit this review</span>
          </button>
          <button
            type="button"
            onClick={() => resetFormForNewSchool("")}
            className="font-medium text-foreground underline underline-offset-4 hover:text-muted-foreground"
          >
            Review another school
          </button>
        </div>
      </section>
    );
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="border border-border bg-card p-6 sm:p-8 space-y-8"
      noValidate
    >
      <div className="space-y-2 border-b border-border pb-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            {editingReview ? "Editing your review" : "Anonymous parent review"}
          </p>
          {draftSavedAt && !draftRestoredAt && (
            <span className="font-mono text-[11px] text-muted-foreground">
              Draft autosaved
            </span>
          )}
        </div>
        <h2 className="font-display text-2xl font-medium text-foreground">
          {editingReview
            ? `Update your review for ${editingReview.schoolName}`
            : "Rate what matters at this school"}
        </h2>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Parent reviews stay completely separate from official FRC orders and
          UDISE+/CBSE scores. You can submit one review per school.
        </p>
        {editingReview &&
          (editingReview.editedAt ||
            editingReview.editedAfterSchoolResponse ||
            editingReview.schoolRespondedAt) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 pt-1 font-mono text-[11px] text-muted-foreground">
              {formatEditedDate(editingReview.editedAt) && (
                <span>
                  Edited on {formatEditedDate(editingReview.editedAt)}
                </span>
              )}
              {editingReview.editedAfterSchoolResponse ? (
                <span className="font-medium text-amber-800">
                  Edited after school response
                </span>
              ) : editingReview.schoolRespondedAt ? (
                <span className="text-amber-800">
                  School has responded — saving changes will mark “Edited after
                  school response”
                </span>
              ) : null}
            </div>
          )}
      </div>

      {/* Draft restored banner */}
      {draftRestoredAt && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 border border-border bg-muted/25 px-4 py-2.5 text-xs text-foreground"
        >
          <div className="flex items-center gap-2">
            <RotateCcw
              className="h-3.5 w-3.5 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span>
              Unsaved draft restored
              {formatEditedDate(draftRestoredAt)
                ? ` (${formatEditedDate(draftRestoredAt)})`
                : ""}
              .
            </span>
          </div>
          <button
            type="button"
            onClick={discardCurrentDraft}
            className="font-medium underline underline-offset-4 hover:text-muted-foreground whitespace-nowrap"
          >
            Discard draft
          </button>
        </div>
      )}

      {/* Rejected review resubmission notice */}
      {editingReview && editingReview.status === "rejected" && (
        <div
          role="alert"
          className="flex items-start gap-2.5 border border-destructive/40 bg-destructive/5 px-4 py-3 text-xs leading-relaxed text-foreground"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <div className="space-y-1">
            <p className="font-semibold text-destructive">
              Previously rejected
              {editingReview.moderationReasonCategory
                ? ` — ${REJECTION_REASON_LABELS[editingReview.moderationReasonCategory]}`
                : ""}
            </p>
            <p className="text-muted-foreground">
              {editingReview.moderationNote
                ? editingReview.moderationNote
                : "Update your review below to address the issue, then save to resubmit for moderation."}
            </p>
          </div>
        </div>
      )}

      {/* Duplicate review notice */}
      {duplicateNotice && editingReview?.status !== "rejected" && (
        <div
          role="status"
          className="flex flex-wrap items-start justify-between gap-3 border border-amber-300 bg-amber-50/70 px-4 py-3 text-xs text-amber-950"
        >
          <div className="flex items-start gap-2.5">
            <PencilLine
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
            <div className="space-y-0.5">
              <p className="font-medium">{duplicateNotice}</p>
              <p className="opacity-90">
                Your previous submission is loaded below. Update any field and
                save your changes, or pick a different school.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => resetFormForNewSchool("")}
            className="font-medium underline underline-offset-4 hover:opacity-80 whitespace-nowrap"
          >
            Choose another school
          </button>
        </div>
      )}

      {/* Quick list of schools this parent already reviewed (if any) */}
      {submittedSummaries.length > 0 && !editingReview && (
        <div className="border border-border bg-muted/15 px-4 py-3 text-xs space-y-2">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Your submitted reviews ({submittedSummaries.length})
          </p>
          <div className="flex flex-wrap gap-2">
            {submittedSummaries.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  const found = schools.find((s) => s.slug === item.schoolSlug);
                  if (found) void handleSelectSchool(found);
                }}
                className={`inline-flex items-center gap-1.5 border bg-background px-2.5 py-1 text-xs font-medium transition-colors ${
                  item.status === "rejected"
                    ? "border-destructive/50 text-destructive hover:border-destructive"
                    : "border-border text-foreground hover:border-foreground/50"
                }`}
              >
                <PencilLine className="h-3 w-3 shrink-0" aria-hidden="true" />
                <span>{item.schoolName}</span>
                {item.status === "rejected" && (
                  <span className="font-mono text-[10px] font-medium uppercase tracking-wide">
                    · Rejected — edit
                  </span>
                )}
                {item.status !== "rejected" &&
                  item.editedAt &&
                  formatEditedDate(item.editedAt) && (
                    <span className="font-mono text-[10px] font-normal text-muted-foreground">
                      · Edited on {formatEditedDate(item.editedAt)}
                    </span>
                  )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Section 1: School selector (searchable by name/city) */}
      <div className="space-y-2" ref={pickerRef}>
        <label
          htmlFor={schoolSearchId}
          className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
        >
          School <span className="text-destructive">*</span>
        </label>

        {selectedSchool ? (
          <div className="flex flex-wrap items-center justify-between gap-3 border border-foreground/40 bg-muted/20 px-4 py-3">
            <div className="min-w-0">
              <p className="text-sm font-medium text-foreground">
                {selectedSchool.name}
              </p>
              <p className="text-xs text-muted-foreground">
                {selectedSchool.board} · {selectedSchool.medium}
                {selectedSchool.city ? ` · ${selectedSchool.city}` : ""}
                {loadingExisting ? " · Checking existing review…" : ""}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                if (editingReview) {
                  resetFormForNewSchool("");
                } else {
                  setSchoolSlug("");
                  setPickerOpen(true);
                }
              }}
              className="inline-flex h-8 shrink-0 items-center gap-1 border border-border bg-background px-2.5 text-xs font-medium text-foreground hover:bg-muted"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Change</span>
            </button>
          </div>
        ) : (
          <div className="relative">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <input
                id={schoolSearchId}
                type="text"
                role="combobox"
                aria-expanded={pickerOpen}
                aria-controls={schoolListboxId}
                aria-autocomplete="list"
                placeholder="Search school by name or city (e.g. Anand, Vallabh Vidyanagar)..."
                value={schoolQuery}
                onFocus={() => setPickerOpen(true)}
                onChange={(e) => {
                  setSchoolQuery(e.target.value);
                  setPickerOpen(true);
                }}
                className="h-11 w-full border border-input bg-background pl-9 pr-3 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
              />
            </div>

            {pickerOpen && (
              <ul
                id={schoolListboxId}
                role="listbox"
                className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto border border-border bg-background shadow-md divide-y divide-border"
              >
                {filteredSchools.length === 0 ? (
                  <li className="px-4 py-3 text-xs text-muted-foreground">
                    No published schools match &ldquo;{schoolQuery}&rdquo;.
                  </li>
                ) : (
                  filteredSchools.map((s) => {
                    const alreadyReviewed = reviewedSlugSet.has(s.slug);
                    return (
                      <li key={s.id} role="option" aria-selected={schoolSlug === s.slug}>
                        <button
                          type="button"
                          onClick={() => void handleSelectSchool(s)}
                          className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left transition-colors hover:bg-muted/40"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-foreground">
                              {s.name}
                            </p>
                            <p className="text-xs text-muted-foreground">
                              {s.board} · {s.medium}
                              {s.city ? ` · ${s.city}` : ""}
                            </p>
                          </div>
                          {alreadyReviewed && (
                            <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-amber-800 border border-amber-300 bg-amber-50 px-1.5 py-0.5">
                              Reviewed
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })
                )}
              </ul>
            )}
          </div>
        )}
        {fieldErrors.schoolSlug && (
          <p className="text-xs text-destructive">{fieldErrors.schoolSlug}</p>
        )}
      </div>

      {/* Section 2: Reviewer context */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1.5">
          <label
            htmlFor={roleId}
            className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
          >
            Your role <span className="text-destructive">*</span>
          </label>
          <select
            id={roleId}
            value={role}
            onChange={(e) => setRole(e.target.value as ReviewerRoleValue)}
            className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          >
            {REVIEWER_ROLES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={bandId}
            className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
          >
            Class band <span className="text-destructive">*</span>
          </label>
          <select
            id={bandId}
            value={childClassBand}
            onChange={(e) =>
              setChildClassBand(e.target.value as ChildClassBandValue)
            }
            className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          >
            {CHILD_CLASS_BANDS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={yearsId}
            className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
          >
            Years at school <span className="text-destructive">*</span>
          </label>
          <select
            id={yearsId}
            value={yearsAtSchool}
            onChange={(e) =>
              setYearsAtSchool(e.target.value as YearsAtSchoolValue)
            }
            className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          >
            {YEARS_AT_SCHOOL_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <label
            htmlFor={langId}
            className="block font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
          >
            Review language
          </label>
          <select
            id={langId}
            value={language}
            onChange={(e) =>
              setLanguage(e.target.value as ReviewLanguageValue)
            }
            className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          >
            {REVIEW_LANGUAGES.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <p className="text-[11px] text-muted-foreground">
            Stored as written — not translated.
          </p>
        </div>
      </div>

      {/* Submission mode toggle */}
      <div className="space-y-2 border-t border-border pt-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-medium text-muted-foreground">
            Submission type
          </p>
          <span className="text-xs text-muted-foreground">
            {submissionKind === "fee_report"
              ? "At least one day-to-day reality field required"
              : "Day-to-day reality fields are optional"}
          </span>
        </div>
        <div
          className="inline-flex items-center gap-1 bg-muted p-1 rounded-md"
          role="radiogroup"
          aria-label="Submission type"
        >
          {SUBMISSION_KIND_OPTIONS.map((opt) => (
            <button
              key={opt.value}
              type="button"
              role="radio"
              aria-checked={submissionKind === opt.value}
              onClick={() => {
                setSubmissionKind(opt.value);
                setFieldErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.operational;
                  delete copy.ratings;
                  delete copy.worksWell;
                  return copy;
                });
              }}
              className={`px-3 py-1.5 text-xs font-medium rounded-sm transition-colors whitespace-nowrap ${
                submissionKind === opt.value
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
        {submissionKind === "fee_report" && (
          <p className="text-xs text-muted-foreground">
            Fee report mode: fill at least one day-to-day reality field below.
            Star dimension ratings and written feedback are optional.
          </p>
        )}
      </div>

      {/* Section 3: 8 scored rating dimensions (at least 4 required for full review) */}
      <section className="space-y-4 border-t border-border pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="font-display text-lg font-medium text-foreground">
              Rate school dimensions (1–5)
            </h3>
            <p className="text-xs text-muted-foreground">
              Each dimension is optional. Rate at least{" "}
              {MIN_RATED_DIMENSIONS} dimensions; click a selected star again
              to clear it.
            </p>
          </div>
          <span
            className={`font-mono text-xs font-medium tabular-nums ${
              ratedCount >= MIN_RATED_DIMENSIONS
                ? "text-emerald-700"
                : "text-amber-800"
            }`}
          >
            {ratedCount}/{TOTAL_SCORED_DIMENSIONS} rated (min{" "}
            {MIN_RATED_DIMENSIONS})
          </span>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {SCORED_RATING_DIMENSIONS.map((dim) => (
            <OptionalStarRow
              key={dim.key}
              label={dim.label}
              hint={dim.hint}
              value={ratings[dim.key]}
              onChange={(next) => setDimensionRating(dim.key, next)}
            />
          ))}
        </div>

        {fieldErrors.ratings && (
          <p className="text-xs text-destructive">{fieldErrors.ratings}</p>
        )}
      </section>

      {/* Section 4: Academic Pressure (Preference only — NOT scored) */}
      <section className="space-y-3 border border-border bg-muted/20 p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex items-center gap-1.5 font-mono text-[11px] uppercase tracking-wider text-foreground">
            <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>Preference only — not scored</span>
          </div>
          <span className="font-mono text-[11px] text-muted-foreground">
            Optional
          </span>
        </div>
        <OptionalStarRow
          label="Academic pressure"
          hint="Academic pressure is a family preference rather than a quality score, so this rating is never added to or subtracted from school scores."
          value={academicPressure}
          onChange={setAcademicPressure}
          lowLabel="1 = Relaxed"
          highLabel="5 = Intense"
        />
      </section>

      {/* Section 4b: Day-to-day reality (Operational experience — NOT mixed into star ratings) */}
      <section className="space-y-4 border-t border-border pt-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div className="space-y-0.5">
            <h3 className="font-display text-lg font-medium text-foreground">
              Day-to-day reality
            </h3>
            <p className="text-xs text-muted-foreground">
              Practical details shown in a separate block on the Parent
              Experience tab — never mixed into star ratings.
            </p>
          </div>
          <span className="font-mono text-[11px] text-muted-foreground">
            {submissionKind === "fee_report"
              ? "At least 1 required"
              : "All optional"}
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <label
              htmlFor={commuteMinutesId}
              className="block text-xs font-medium text-muted-foreground"
            >
              Commute time (one-way, minutes)
            </label>
            <input
              id={commuteMinutesId}
              type="number"
              inputMode="numeric"
              min={0}
              max={240}
              step={1}
              placeholder="e.g. 25"
              value={commuteMinutesInput}
              onChange={(e) => {
                const raw = e.target.value;
                setCommuteMinutesInput(raw);
                setOperational((prev) => {
                  const copy = { ...prev };
                  if (raw.trim() === "") {
                    delete copy.commuteMinutes;
                  } else if (/^\d+$/.test(raw.trim())) {
                    copy.commuteMinutes = Number(raw.trim());
                  }
                  return copy;
                });
                setFieldErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.operational;
                  return copy;
                });
              }}
              className="h-10 w-full border border-input bg-background px-3 font-mono text-sm text-foreground tabular-nums placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor={transportModeId}
              className="block text-xs font-medium text-muted-foreground"
            >
              Transport mode
            </label>
            <select
              id={transportModeId}
              value={operational.transportMode ?? ""}
              onChange={(e) => {
                const val = e.target.value as TransportMode | "";
                setOperational((prev) => {
                  const copy = { ...prev };
                  if (!val) delete copy.transportMode;
                  else copy.transportMode = val;
                  return copy;
                });
                setFieldErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.operational;
                  return copy;
                });
              }}
              className="h-10 w-full border border-input bg-background px-3 text-sm text-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
            >
              <option value="">Not specified</option>
              {TRANSPORT_MODE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Homework load
              </p>
              {operational.homeworkLoad && (
                <button
                  type="button"
                  onClick={() =>
                    setOperational((prev) => {
                      const copy = { ...prev };
                      delete copy.homeworkLoad;
                      return copy;
                    })
                  }
                  className="text-[11px] font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>
            <div
              className="flex flex-wrap gap-2"
              role="radiogroup"
              aria-label="Homework load"
            >
              {HOMEWORK_LOAD_OPTIONS.map((opt) => {
                const selected = operational.homeworkLoad === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setOperational((prev) => {
                        const copy = { ...prev };
                        if (selected) delete copy.homeworkLoad;
                        else copy.homeworkLoad = opt.value as HomeworkLoad;
                        return copy;
                      });
                      setFieldErrors((prev) => {
                        const copy = { ...prev };
                        delete copy.operational;
                        return copy;
                      });
                    }}
                    className={`h-9 border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background text-foreground hover:border-foreground/50"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-muted-foreground">
                Teacher changes
              </p>
              {operational.teacherChanges && (
                <button
                  type="button"
                  onClick={() =>
                    setOperational((prev) => {
                      const copy = { ...prev };
                      delete copy.teacherChanges;
                      return copy;
                    })
                  }
                  className="text-[11px] font-medium text-muted-foreground underline underline-offset-2 hover:text-foreground"
                >
                  Clear
                </button>
              )}
            </div>
            <div
              className="flex flex-wrap gap-2"
              role="radiogroup"
              aria-label="Teacher changes"
            >
              {TEACHER_CHANGES_OPTIONS.map((opt) => {
                const selected = operational.teacherChanges === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => {
                      setOperational((prev) => {
                        const copy = { ...prev };
                        if (selected) delete copy.teacherChanges;
                        else
                          copy.teacherChanges = opt.value as TeacherChangesLevel;
                        return copy;
                      });
                      setFieldErrors((prev) => {
                        const copy = { ...prev };
                        delete copy.operational;
                        return copy;
                      });
                    }}
                    className={`h-9 border px-3 text-xs font-medium transition-colors whitespace-nowrap ${
                      selected
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background text-foreground hover:border-foreground/50"
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <OptionalStarRow
            label="Campus security"
            hint="Gate checks, visitor logging, pickup supervision"
            value={operational.campusSecurity}
            onChange={(next) => {
              setOperational((prev) => {
                const copy = { ...prev };
                if (next === undefined) delete copy.campusSecurity;
                else copy.campusSecurity = next;
                return copy;
              });
              setFieldErrors((prev) => {
                const copy = { ...prev };
                delete copy.operational;
                return copy;
              });
            }}
          />

          <OptionalStarRow
            label="Washroom cleanliness"
            hint="Hygiene, water supply, and regular maintenance"
            value={operational.washroomCleanliness}
            onChange={(next) => {
              setOperational((prev) => {
                const copy = { ...prev };
                if (next === undefined) delete copy.washroomCleanliness;
                else copy.washroomCleanliness = next;
                return copy;
              });
              setFieldErrors((prev) => {
                const copy = { ...prev };
                delete copy.operational;
                return copy;
              });
            }}
          />
        </div>

        {fieldErrors.operational && (
          <p className="text-xs text-destructive">{fieldErrors.operational}</p>
        )}
      </section>

      {/* Section 5: Would recommend (required Yes/No) */}
      <section className="space-y-3 border-t border-border pt-6">
        <div className="space-y-0.5">
          <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">
            Would you recommend this school?{" "}
            <span className="text-destructive">*</span>
          </p>
        </div>
        <div className="flex flex-wrap gap-3" role="radiogroup" aria-label="Would you recommend this school?">
          <button
            type="button"
            role="radio"
            aria-checked={wouldRecommend === "yes"}
            onClick={() => {
              setWouldRecommend("yes");
              setFieldErrors((prev) => {
                const copy = { ...prev };
                delete copy.wouldRecommend;
                return copy;
              });
            }}
            className={`inline-flex h-11 items-center justify-center gap-2 border px-6 text-sm font-medium transition-colors ${
              wouldRecommend === "yes"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-background text-foreground hover:border-foreground/50"
            }`}
          >
            <ThumbsUp className="h-4 w-4" aria-hidden="true" />
            <span>Yes, I recommend</span>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={wouldRecommend === "no"}
            onClick={() => {
              setWouldRecommend("no");
              setFieldErrors((prev) => {
                const copy = { ...prev };
                delete copy.wouldRecommend;
                return copy;
              });
            }}
            className={`inline-flex h-11 items-center justify-center gap-2 border px-6 text-sm font-medium transition-colors ${
              wouldRecommend === "no"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-background text-foreground hover:border-foreground/50"
            }`}
          >
            <ThumbsDown className="h-4 w-4" aria-hidden="true" />
            <span>No, I do not recommend</span>
          </button>
        </div>
        {fieldErrors.wouldRecommend && (
          <p className="text-xs text-destructive">{fieldErrors.wouldRecommend}</p>
        )}
      </section>

      {/* Section 6: Two free-text fields */}
      <section className="space-y-4 border-t border-border pt-6">
        <div className="space-y-1">
          <h3 className="font-display text-lg font-medium text-foreground">
            Written feedback
          </h3>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {allEightRated
              ? `All ${TOTAL_SCORED_DIMENSIONS} dimensions are rated — leaving both fields empty is allowed. If you write feedback, include at least ${MIN_REVIEW_TEXT_LENGTH} characters in one box.`
              : `Write at least ${MIN_REVIEW_TEXT_LENGTH} characters in either “What works well” or “What could be better” — or rate all ${TOTAL_SCORED_DIMENSIONS} dimensions above to submit with empty text.`}
          </p>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={worksWellId}
              className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
            >
              What works well
            </label>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                worksWellLen >= MIN_REVIEW_TEXT_LENGTH
                  ? "text-emerald-700"
                  : "text-muted-foreground"
              }`}
            >
              {worksWellLen}/{MAX_REVIEW_TEXT_LENGTH}
            </span>
          </div>
          <textarea
            id={worksWellId}
            rows={4}
            maxLength={MAX_REVIEW_TEXT_LENGTH}
            value={worksWell}
            onChange={(e) => {
              setWorksWell(e.target.value);
              if (fieldErrors.worksWell) {
                setFieldErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.worksWell;
                  return copy;
                });
              }
            }}
            placeholder="Share specific strengths — teaching quality, child safety, labs, communication, or value for fees..."
            className="w-full border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <label
              htmlFor={couldBeBetterId}
              className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground"
            >
              What could be better
            </label>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                couldBeBetterLen >= MIN_REVIEW_TEXT_LENGTH
                  ? "text-emerald-700"
                  : "text-muted-foreground"
              }`}
            >
              {couldBeBetterLen}/{MAX_REVIEW_TEXT_LENGTH}
            </span>
          </div>
          <textarea
            id={couldBeBetterId}
            rows={4}
            maxLength={MAX_REVIEW_TEXT_LENGTH}
            value={couldBeBetter}
            onChange={(e) => {
              setCouldBeBetter(e.target.value);
              if (fieldErrors.worksWell) {
                setFieldErrors((prev) => {
                  const copy = { ...prev };
                  delete copy.worksWell;
                  return copy;
                });
              }
            }}
            placeholder="Share constructive suggestions — pickup congestion, administrative response time, extra fees, or facilities..."
            className="w-full border border-input bg-background px-3 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-ring focus:outline-none focus:ring-2 focus:ring-ring/30"
          />
        </div>

        {fieldErrors.worksWell && (
          <p className="text-xs text-destructive">{fieldErrors.worksWell}</p>
        )}
      </section>

      {errorMessage && (
        <p
          role="alert"
          className="border border-destructive/30 bg-destructive/10 px-3.5 py-2.5 text-xs text-destructive"
        >
          {errorMessage}
        </p>
      )}

      {editingReview && confirmingDelete && (
        <div
          role="alertdialog"
          aria-label="Confirm review deletion"
          className="border border-destructive/40 bg-destructive/5 p-4 space-y-3"
        >
          <p className="text-xs leading-relaxed text-foreground">
            Delete your review for{" "}
            <span className="font-medium">{editingReview.schoolName}</span>? It
            will be soft-deleted (removed from public listings) and the
            school&apos;s parent score aggregate will recompute.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleConfirmDelete()}
              disabled={deleting}
              className="inline-flex h-9 items-center justify-center gap-1.5 border border-destructive bg-destructive px-4 text-xs font-medium text-destructive-foreground transition-opacity hover:opacity-90 disabled:opacity-60"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{deleting ? "Deleting..." : "Confirm delete"}</span>
            </button>
            <button
              type="button"
              onClick={() => setConfirmingDelete(false)}
              disabled={deleting}
              className="inline-flex h-9 items-center justify-center border border-border bg-background px-4 text-xs font-medium text-foreground hover:bg-muted"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-xs text-muted-foreground">
            Avoid links, phone numbers, emails, Aadhaar numbers, or naming
            individual students/staff. One review per school per verified account.
          </p>
          {editingReview && !confirmingDelete && (
            <button
              type="button"
              onClick={() => setConfirmingDelete(true)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-destructive underline underline-offset-4 hover:opacity-80"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Delete review</span>
            </button>
          )}
        </div>
        <button
          type="submit"
          disabled={submitting || deleting || schools.length === 0}
          className="inline-flex h-11 items-center justify-center border border-foreground bg-foreground px-6 text-sm font-medium text-background transition-colors hover:bg-foreground/90 disabled:opacity-60"
        >
          {submitting
            ? editingReview
              ? editingReview.status === "rejected"
                ? "Resubmitting review..."
                : "Saving changes..."
              : "Submitting review..."
            : editingReview
              ? editingReview.status === "rejected"
                ? "Save & resubmit review"
                : "Save changes to review"
              : "Submit anonymous review"}
        </button>
      </div>
    </form>
  );
}
