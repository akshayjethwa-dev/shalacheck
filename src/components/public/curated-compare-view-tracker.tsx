"use client";

import { useEffect } from "react";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

interface CuratedCompareViewTrackerProps {
  curatedSlug: string;
  schoolCount: number;
}

export function CuratedCompareViewTracker({
  curatedSlug,
  schoolCount,
}: CuratedCompareViewTrackerProps) {
  useEffect(() => {
    if (schoolCount < 1) return;
    trackAnalyticsEvent(
      "compare_view",
      {
        compareType: "curated",
        schoolCount,
        curatedSlug,
      },
      { dedupeKey: `compare_view:curated:${curatedSlug}` }
    );
  }, [curatedSlug, schoolCount]);

  return null;
}
