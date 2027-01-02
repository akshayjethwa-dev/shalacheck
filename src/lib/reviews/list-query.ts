import type { PublicSchoolReview, ReviewerReviewRatings } from "@/types";
import { isCommunityRole } from "./bayesian-aggregate";

export const REVIEW_SORT_OPTIONS = [
  { value: "recent", label: "Most recent" },
  { value: "helpful", label: "Most helpful" },
  { value: "highest", label: "Highest rating" },
  { value: "lowest", label: "Lowest rating" },
] as const;

export const REVIEW_ROLE_FILTER_OPTIONS = [
  { value: "all", label: "All roles" },
  { value: "parent", label: "Parents only" },
  { value: "community", label: "Community (student/alumni/teacher)" },
  { value: "student", label: "Student" },
  { value: "alumni", label: "Alumni" },
  { value: "teacher", label: "Teacher" },
] as const;

export const REVIEW_CLASS_BAND_FILTER_OPTIONS = [
  { value: "all", label: "All class bands" },
  { value: "pre_primary", label: "Pre-primary (Nursery–KG)" },
  { value: "primary", label: "Primary (Classes 1–5)" },
  { value: "middle", label: "Middle (Classes 6–8)" },
  { value: "secondary", label: "Secondary (Classes 9–10)" },
  { value: "sr_secondary", label: "Sr. Secondary (Classes 11–12)" },
] as const;

export const REVIEW_RATING_FILTER_OPTIONS = [
  { value: "all", label: "All ratings" },
  { value: "5", label: "5 stars" },
  { value: "4", label: "4 stars" },
  { value: "3", label: "3 stars" },
  { value: "2", label: "2 stars" },
  { value: "1", label: "1 star" },
] as const;

export type ReviewSortKey = (typeof REVIEW_SORT_OPTIONS)[number]["value"];
export type ReviewRoleFilter =
  (typeof REVIEW_ROLE_FILTER_OPTIONS)[number]["value"];
export type ReviewClassBandFilter =
  (typeof REVIEW_CLASS_BAND_FILTER_OPTIONS)[number]["value"];
export type ReviewRatingFilter =
  (typeof REVIEW_RATING_FILTER_OPTIONS)[number]["value"];

export const DEFAULT_REVIEWS_PAGE_SIZE = 6;

export interface ReviewListQueryState {
  sort: ReviewSortKey;
  role: ReviewRoleFilter;
  classBand: ReviewClassBandFilter;
  rating: ReviewRatingFilter;
  page: number;
}

export const DEFAULT_REVIEW_LIST_QUERY: ReviewListQueryState = {
  sort: "recent",
  role: "all",
  classBand: "all",
  rating: "all",
  page: 1,
};

const VALID_SORTS = new Set<string>(REVIEW_SORT_OPTIONS.map((o) => o.value));
const VALID_ROLES = new Set<string>(
  REVIEW_ROLE_FILTER_OPTIONS.map((o) => o.value)
);
const VALID_CLASS_BANDS = new Set<string>(
  REVIEW_CLASS_BAND_FILTER_OPTIONS.map((o) => o.value)
);
const VALID_RATINGS = new Set<string>(
  REVIEW_RATING_FILTER_OPTIONS.map((o) => o.value)
);

function pickFirst(val: string | string[] | null | undefined): string {
  if (Array.isArray(val)) return val[0] ?? "";
  return val ?? "";
}

export function computeSingleReviewAverage(
  ratings: ReviewerReviewRatings | undefined
): number | null {
  if (!ratings) return null;
  const values = Object.values(ratings).filter(
    (v): v is number =>
      typeof v === "number" && Number.isFinite(v) && v >= 1 && v <= 5
  );
  if (values.length === 0) return null;
  return values.reduce((sum, v) => sum + v, 0) / values.length;
}

export function parseReviewListQuery(
  raw:
    | URLSearchParams
    | Record<string, string | string[] | undefined>
    | undefined
): ReviewListQueryState {
  const get = (key: string): string => {
    if (!raw) return "";
    if (raw instanceof URLSearchParams) return raw.get(key) ?? "";
    return pickFirst(raw[key]);
  };

  const sortRaw = get("sort").trim();
  const roleRaw = get("role").trim();
  const classBandRaw = get("classBand").trim();
  const ratingRaw = get("rating").trim();
  const pageRaw = Number.parseInt(get("page").trim(), 10);

  return {
    sort: VALID_SORTS.has(sortRaw)
      ? (sortRaw as ReviewSortKey)
      : DEFAULT_REVIEW_LIST_QUERY.sort,
    role: VALID_ROLES.has(roleRaw)
      ? (roleRaw as ReviewRoleFilter)
      : DEFAULT_REVIEW_LIST_QUERY.role,
    classBand: VALID_CLASS_BANDS.has(classBandRaw)
      ? (classBandRaw as ReviewClassBandFilter)
      : DEFAULT_REVIEW_LIST_QUERY.classBand,
    rating: VALID_RATINGS.has(ratingRaw)
      ? (ratingRaw as ReviewRatingFilter)
      : DEFAULT_REVIEW_LIST_QUERY.rating,
    page: Number.isFinite(pageRaw) && pageRaw >= 1 ? pageRaw : 1,
  };
}

export function applyReviewListQuery(
  reviews: ReadonlyArray<PublicSchoolReview>,
  query: ReviewListQueryState,
  pageSize: number = DEFAULT_REVIEWS_PAGE_SIZE
): {
  items: PublicSchoolReview[];
  totalFiltered: number;
  totalPages: number;
  currentPage: number;
  startIndex: number;
  endIndex: number;
} {
  const filtered = reviews.filter((review) => {
    if (query.role !== "all") {
      if (query.role === "community") {
        if (!isCommunityRole(review.role)) return false;
      } else if (review.role !== query.role) {
        return false;
      }
    }

    if (query.classBand !== "all" && review.childClassBand !== query.classBand) {
      return false;
    }

    if (query.rating !== "all") {
      const avg = computeSingleReviewAverage(review.ratings);
      if (avg === null) return false;
      const targetStar = Number(query.rating);
      if (Math.round(avg) !== targetStar) return false;
    }

    return true;
  });

  const sorted = [...filtered].sort((a, b) => {
    if (query.sort === "helpful") {
      const diff = (b.helpfulCount ?? 0) - (a.helpfulCount ?? 0);
      if (diff !== 0) return diff;
    } else if (query.sort === "highest") {
      const avgA = computeSingleReviewAverage(a.ratings) ?? -1;
      const avgB = computeSingleReviewAverage(b.ratings) ?? -1;
      if (avgB !== avgA) return avgB - avgA;
    } else if (query.sort === "lowest") {
      const avgA = computeSingleReviewAverage(a.ratings) ?? 99;
      const avgB = computeSingleReviewAverage(b.ratings) ?? 99;
      if (avgA !== avgB) return avgA - avgB;
    }
    return b.createdAt.localeCompare(a.createdAt);
  });

  const safePageSize = Math.max(1, Math.floor(pageSize));
  const totalFiltered = sorted.length;
  const totalPages = Math.max(1, Math.ceil(totalFiltered / safePageSize));
  const currentPage = Math.max(1, Math.min(query.page, totalPages));
  const startOffset = (currentPage - 1) * safePageSize;
  const items = sorted.slice(startOffset, startOffset + safePageSize);

  return {
    items,
    totalFiltered,
    totalPages,
    currentPage,
    startIndex: totalFiltered === 0 ? 0 : startOffset + 1,
    endIndex: totalFiltered === 0 ? 0 : startOffset + items.length,
  };
}

/**
 * Updates URLSearchParams for review list state while preserving unrelated params
 * (such as `tab=parent-experience`). Default values are omitted for clean deep links.
 */
export function buildReviewListSearchParams(
  current: URLSearchParams | string,
  next: Partial<ReviewListQueryState>
): URLSearchParams {
  const params = new URLSearchParams(
    typeof current === "string" ? current : current.toString()
  );

  const merged: ReviewListQueryState = {
    ...parseReviewListQuery(params),
    ...next,
  };

  if (merged.sort === "recent") params.delete("sort");
  else params.set("sort", merged.sort);

  if (merged.role === "all") params.delete("role");
  else params.set("role", merged.role);

  if (merged.classBand === "all") params.delete("classBand");
  else params.set("classBand", merged.classBand);

  if (merged.rating === "all") params.delete("rating");
  else params.set("rating", merged.rating);

  if (merged.page <= 1) params.delete("page");
  else params.set("page", String(merged.page));

  return params;
}
