import { escapeCsvCell } from "./metrics";

export const MIN_THEME_SAMPLE_SIZE = 5;

const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

export function normalizeReportMonth(
  raw: string | undefined,
  now: Date = new Date()
): string {
  const trimmed = (raw ?? "").trim();
  if (MONTH_RE.test(trimmed)) return trimmed;
  return now.toISOString().slice(0, 7);
}

export function getMonthBoundsIso(month: string): {
  month: string;
  label: string;
  fromIso: string;
  toIso: string;
} {
  const safeMonth = normalizeReportMonth(month);
  const [yearStr, monthStr] = safeMonth.split("-");
  const year = Number(yearStr);
  const mIdx = Number(monthStr) - 1;
  const start = new Date(Date.UTC(year, mIdx, 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(year, mIdx + 1, 0, 23, 59, 59, 999));
  const label = start.toLocaleDateString("en-IN", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });
  return {
    month: safeMonth,
    label,
    fromIso: start.toISOString(),
    toIso: end.toISOString(),
  };
}

export interface SchoolReportEventInput {
  name: string;
  createdAt: string;
  props?: Record<string, unknown>;
}

export interface SchoolReportReviewInput {
  role: string;
  wouldRecommend?: "yes" | "no";
  ratings?: Record<string, number | undefined>;
  academicPressure?: number;
}

export interface SchoolReportThemeSummary {
  key: string;
  label: string;
  average: number;
  count: number;
  sentiment: "Strength" | "Mixed" | "Needs attention";
}

export interface SchoolMonthlyReport {
  schoolId: string;
  schoolName: string;
  schoolSlug: string;
  month: string;
  monthLabel: string;
  profileViews: number;
  tabViewsTotal: number;
  tabViewsByTab: {
    overview: number;
    fees: number;
    facts: number;
    "parent-experience": number;
    compare: number;
  };
  compareAppearances: number;
  claimClicks: number;
  flagsSubmitted: number;
  verifiedParentReviewCount: number;
  verifiedCommunityReviewCount: number;
  themesEligible: boolean;
  themesStatusMessage: string;
  wouldRecommendPct: number | null;
  themes: SchoolReportThemeSummary[];
}

const THEME_META: ReadonlyArray<{ key: string; label: string }> = [
  { key: "teachingQuality", label: "Teaching quality" },
  { key: "safety", label: "Safety & student care" },
  { key: "infrastructure", label: "Campus & infrastructure" },
  { key: "activities", label: "Activities & sports" },
  { key: "communication", label: "Parent communication" },
  { key: "valueForMoney", label: "Value for fees" },
];

function sentimentForAvg(avg: number): SchoolReportThemeSummary["sentiment"] {
  if (avg >= 4) return "Strength";
  if (avg >= 3) return "Mixed";
  return "Needs attention";
}

/**
 * Computes a privacy-safe monthly report for a single school (S15.3).
 * Never returns reviewer identity, review text, or per-review records.
 * Aggregated review themes are withheld whenever n < 5 verified parent reviews.
 */
export function computeSchoolMonthlyReport(input: {
  schoolId: string;
  schoolName: string;
  schoolSlug: string;
  month: string;
  events: ReadonlyArray<SchoolReportEventInput>;
  verifiedReviews: ReadonlyArray<SchoolReportReviewInput>;
}): SchoolMonthlyReport {
  const bounds = getMonthBoundsIso(input.month);
  const fromMs = Date.parse(bounds.fromIso);
  const toMs = Date.parse(bounds.toIso);
  const slugNorm = input.schoolSlug.trim().toLowerCase();

  const tabViewsByTab = {
    overview: 0,
    fees: 0,
    facts: 0,
    "parent-experience": 0,
    compare: 0,
  };
  let compareAppearances = 0;
  let claimClicks = 0;
  let flagsSubmitted = 0;

  for (const ev of input.events) {
    const ms = Date.parse(ev.createdAt);
    if (!Number.isFinite(ms) || ms < fromMs || ms > toMs) continue;
    const props = ev.props ?? {};
    const evSlug =
      typeof props.schoolSlug === "string"
        ? props.schoolSlug.trim().toLowerCase()
        : "";
    if (evSlug !== slugNorm) continue;

    if (ev.name === "tab_view") {
      const tab = typeof props.tab === "string" ? props.tab : "overview";
      if (tab in tabViewsByTab) {
        tabViewsByTab[tab as keyof typeof tabViewsByTab] += 1;
      }
    } else if (ev.name === "compare_add") {
      compareAppearances += 1;
    } else if (ev.name === "claim_click") {
      claimClicks += 1;
    } else if (ev.name === "flag_incorrect") {
      flagsSubmitted += 1;
    }
  }

  const tabViewsTotal = Object.values(tabViewsByTab).reduce((s, n) => s + n, 0);
  const profileViews = tabViewsByTab.overview;

  const parentReviews = input.verifiedReviews.filter((r) => r.role === "parent");
  const communityCount = input.verifiedReviews.length - parentReviews.length;
  const nParent = parentReviews.length;
  const themesEligible = nParent >= MIN_THEME_SAMPLE_SIZE;

  let wouldRecommendPct: number | null = null;
  const themes: SchoolReportThemeSummary[] = [];

  if (themesEligible) {
    const recKnown = parentReviews.filter(
      (r) => r.wouldRecommend === "yes" || r.wouldRecommend === "no"
    );
    if (recKnown.length >= MIN_THEME_SAMPLE_SIZE) {
      const yesCount = recKnown.filter((r) => r.wouldRecommend === "yes").length;
      wouldRecommendPct = Math.round((yesCount / recKnown.length) * 100);
    }

    for (const meta of THEME_META) {
      const vals: number[] = [];
      for (const r of parentReviews) {
        const val = r.ratings?.[meta.key];
        if (typeof val === "number" && Number.isFinite(val) && val >= 1 && val <= 5) {
          vals.push(val);
        }
      }
      if (vals.length >= MIN_THEME_SAMPLE_SIZE) {
        const avg = Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 10) / 10;
        themes.push({
          key: meta.key,
          label: meta.label,
          average: avg,
          count: vals.length,
          sentiment: sentimentForAvg(avg),
        });
      }
    }
  }

  return {
    schoolId: input.schoolId,
    schoolName: input.schoolName,
    schoolSlug: input.schoolSlug,
    month: bounds.month,
    monthLabel: bounds.label,
    profileViews,
    tabViewsTotal,
    tabViewsByTab,
    compareAppearances,
    claimClicks,
    flagsSubmitted,
    verifiedParentReviewCount: nParent,
    verifiedCommunityReviewCount: communityCount,
    themesEligible,
    themesStatusMessage: themesEligible
      ? `Aggregated from ${nParent} verified parent reviews (no reviewer identity included).`
      : `Not enough verified parent reviews to display themes (${nParent} of ${MIN_THEME_SAMPLE_SIZE}).`,
    wouldRecommendPct,
    themes,
  };
}

export function buildSchoolMonthlyReportCsv(
  report: SchoolMonthlyReport
): string {
  const rows: Array<Array<string | number | null>> = [
    ["section", "metric", "value", "note"],
    ["meta", "school", report.schoolName, report.schoolSlug],
    ["meta", "month", report.month, report.monthLabel],
    ["engagement", "profile_views", report.profileViews, "overview tab views"],
    ["engagement", "tab_views_total", report.tabViewsTotal, "all tabs"],
    ["engagement", "tab_overview", report.tabViewsByTab.overview, ""],
    ["engagement", "tab_fees", report.tabViewsByTab.fees, ""],
    ["engagement", "tab_facts", report.tabViewsByTab.facts, ""],
    ["engagement", "tab_parent_experience", report.tabViewsByTab["parent-experience"], ""],
    ["engagement", "tab_compare", report.tabViewsByTab.compare, ""],
    ["engagement", "compare_appearances", report.compareAppearances, "compare_add events"],
    ["engagement", "claim_clicks", report.claimClicks, ""],
    ["engagement", "flags_submitted", report.flagsSubmitted, ""],
    ["reviews", "verified_parent_reviews_n", report.verifiedParentReviewCount, ""],
    ["reviews", "themes_eligible", report.themesEligible ? "yes" : "no", report.themesStatusMessage],
  ];

  if (report.themesEligible && report.wouldRecommendPct !== null) {
    rows.push(["reviews", "would_recommend_pct", report.wouldRecommendPct, `n=${report.verifiedParentReviewCount}`]);
  }
  if (report.themesEligible) {
    for (const theme of report.themes) {
      rows.push(["theme", theme.label, theme.average, `n=${theme.count};sentiment=${theme.sentiment}`]);
    }
  }

  return rows.map((r) => r.map(escapeCsvCell).join(",")).join("\r\n");
}
