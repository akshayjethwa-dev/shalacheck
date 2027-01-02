"use client";

import { useCallback, useSyncExternalStore } from "react";
import {
  COMPARE_CHANGE_EVENT,
  COMPARE_LIMIT_EVENT,
  COMPARE_STORAGE_KEY,
  MAX_COMPARE_SCHOOLS,
  parseCompareSlugsParam,
} from "@/lib/compare/compare-selection";

const EMPTY_SNAPSHOT = "";

function readRawSnapshot(): string {
  if (typeof window === "undefined") return EMPTY_SNAPSHOT;
  try {
    return window.localStorage.getItem(COMPARE_STORAGE_KEY) ?? EMPTY_SNAPSHOT;
  } catch {
    return EMPTY_SNAPSHOT;
  }
}

function writeRawSlugs(slugs: string[]): void {
  if (typeof window === "undefined") return;
  const cleaned = parseCompareSlugsParam(slugs.join(","));
  try {
    if (cleaned.length === 0) {
      window.localStorage.removeItem(COMPARE_STORAGE_KEY);
    } else {
      window.localStorage.setItem(COMPARE_STORAGE_KEY, cleaned.join(","));
    }
  } catch {
    // Ignore storage quota/privacy mode errors cleanly.
  }
  window.dispatchEvent(new Event(COMPARE_CHANGE_EVENT));
}

function subscribe(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  const handleStorage = (e: StorageEvent) => {
    if (!e.key || e.key === COMPARE_STORAGE_KEY) {
      onStoreChange();
    }
  };
  window.addEventListener(COMPARE_CHANGE_EVENT, onStoreChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(COMPARE_CHANGE_EVENT, onStoreChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function notifyCompareLimitReached(attemptedSlug: string): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(COMPARE_LIMIT_EVENT, { detail: { attemptedSlug } })
  );
}

export type ToggleCompareResult = "added" | "removed" | "limit_reached";

export function useCompareSelection() {
  const raw = useSyncExternalStore(
    subscribe,
    readRawSnapshot,
    () => EMPTY_SNAPSHOT
  );
  const slugs = parseCompareSlugsParam(raw);

  const isSelected = useCallback(
    (slug: string) => slugs.includes(slug.trim().toLowerCase()),
    [slugs]
  );

  const toggleSchool = useCallback(
    (slug: string): ToggleCompareResult => {
      const normalized = slug.trim().toLowerCase();
      if (!normalized) return "removed";
      const current = parseCompareSlugsParam(readRawSnapshot());
      if (current.includes(normalized)) {
        writeRawSlugs(current.filter((s) => s !== normalized));
        return "removed";
      }
      if (current.length >= MAX_COMPARE_SCHOOLS) {
        notifyCompareLimitReached(normalized);
        return "limit_reached";
      }
      writeRawSlugs([...current, normalized]);
      return "added";
    },
    []
  );

  const removeSchool = useCallback((slug: string) => {
    const normalized = slug.trim().toLowerCase();
    const current = parseCompareSlugsParam(readRawSnapshot());
    writeRawSlugs(current.filter((s) => s !== normalized));
  }, []);

  const replaceAll = useCallback((nextSlugs: ReadonlyArray<string>) => {
    writeRawSlugs(parseCompareSlugsParam(nextSlugs.join(",")));
  }, []);

  const clearAll = useCallback(() => {
    writeRawSlugs([]);
  }, []);

  return {
    slugs,
    count: slugs.length,
    isFull: slugs.length >= MAX_COMPARE_SCHOOLS,
    isSelected,
    toggleSchool,
    removeSchool,
    replaceAll,
    clearAll,
  };
}
