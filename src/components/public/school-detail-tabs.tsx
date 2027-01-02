"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from "react";
import {
  SCHOOL_TABS,
  buildSchoolTabHref,
  normalizeSchoolTab,
  type SchoolTabId,
} from "@/lib/schools/tabs";
import { trackAnalyticsEvent } from "@/lib/analytics/client";

const SCHOOL_TAB_EVENT = "shalacheck:school-tab-change";

function subscribeToUrlTab(onStoreChange: () => void) {
  window.addEventListener("popstate", onStoreChange);
  window.addEventListener(SCHOOL_TAB_EVENT, onStoreChange);
  return () => {
    window.removeEventListener("popstate", onStoreChange);
    window.removeEventListener(SCHOOL_TAB_EVENT, onStoreChange);
  };
}

function getClientTabSnapshot(): SchoolTabId {
  const params = new URLSearchParams(window.location.search);
  return normalizeSchoolTab(params.get("tab"));
}

interface SchoolTabContextValue {
  activeTab: SchoolTabId;
  schoolSlug: string;
  switchTab: (tab: SchoolTabId) => void;
}

const SchoolTabContext = createContext<SchoolTabContextValue | null>(null);

export function useSchoolTab() {
  return useContext(SchoolTabContext);
}

interface SchoolTabLinkProps {
  tab: SchoolTabId;
  className?: string;
  children: ReactNode;
}

export function SchoolTabLink({
  tab,
  className,
  children,
}: SchoolTabLinkProps) {
  const ctx = useSchoolTab();
  const href = ctx ? buildSchoolTabHref(ctx.schoolSlug, tab) : `?tab=${tab}`;

  const handleClick = (event: MouseEvent<HTMLAnchorElement>) => {
    if (
      !ctx ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    event.preventDefault();
    ctx.switchTab(tab);
  };

  return (
    <a href={href} onClick={handleClick} className={className}>
      {children}
    </a>
  );
}

interface SchoolDetailTabsProps {
  schoolSlug: string;
  initialTab: SchoolTabId;
  tabMeta: Record<SchoolTabId, { title: string; canonicalUrl: string }>;
  panels: Record<SchoolTabId, ReactNode>;
}

export function SchoolDetailTabs({
  schoolSlug,
  initialTab,
  tabMeta,
  panels,
}: SchoolDetailTabsProps) {
  const activeTab = useSyncExternalStore(
    subscribeToUrlTab,
    getClientTabSnapshot,
    () => initialTab
  );
  const tabRefs = useRef<Partial<Record<SchoolTabId, HTMLAnchorElement | null>>>(
    {}
  );

  // Keep document <title> and <link rel="canonical"> aligned with the active tab
  useEffect(() => {
    const meta = tabMeta[activeTab];
    if (!meta) return;
    document.title = meta.title;
    let canonicalEl = document.querySelector<HTMLLinkElement>(
      'link[rel="canonical"]'
    );
    if (!canonicalEl) {
      canonicalEl = document.createElement("link");
      canonicalEl.setAttribute("rel", "canonical");
      document.head.appendChild(canonicalEl);
    }
    canonicalEl.setAttribute("href", meta.canonicalUrl);
    trackAnalyticsEvent(
      "tab_view",
      { schoolSlug, tab: activeTab },
      { dedupeKey: `tab:${schoolSlug}:${activeTab}` }
    );
  }, [activeTab, schoolSlug, tabMeta]);

  const switchTab = useCallback(
    (nextTab: SchoolTabId) => {
      if (nextTab === activeTab) return;
      const href = buildSchoolTabHref(schoolSlug, nextTab);
      const nextUrl = new URL(href, window.location.origin);
      window.history.pushState(
        { schoolTab: nextTab },
        "",
        `${nextUrl.pathname}${nextUrl.search}`
      );
      window.dispatchEvent(new Event(SCHOOL_TAB_EVENT));
      const strip = document.getElementById("school-detail-tablist");
      if (strip && strip.getBoundingClientRect().top < 0) {
        strip.scrollIntoView({ behavior: "smooth", block: "start" });
      }
    },
    [activeTab, schoolSlug]
  );

  const handleTabClick = (
    event: MouseEvent<HTMLAnchorElement>,
    tab: SchoolTabId
  ) => {
    if (
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey ||
      event.button !== 0
    ) {
      return;
    }
    event.preventDefault();
    switchTab(tab);
  };

  const handleKeyDown = (
    event: KeyboardEvent<HTMLAnchorElement>,
    currentIndex: number
  ) => {
    let targetIndex: number | null = null;
    if (event.key === "ArrowRight") {
      targetIndex = (currentIndex + 1) % SCHOOL_TABS.length;
    } else if (event.key === "ArrowLeft") {
      targetIndex =
        (currentIndex - 1 + SCHOOL_TABS.length) % SCHOOL_TABS.length;
    } else if (event.key === "Home") {
      targetIndex = 0;
    } else if (event.key === "End") {
      targetIndex = SCHOOL_TABS.length - 1;
    }

    if (targetIndex !== null) {
      event.preventDefault();
      const targetTab = SCHOOL_TABS[targetIndex]!;
      switchTab(targetTab.id);
      tabRefs.current[targetTab.id]?.focus();
    }
  };

  return (
    <SchoolTabContext.Provider value={{ activeTab, schoolSlug, switchTab }}>
      <div className="space-y-8">
        <div
          id="school-detail-tablist"
          className="scroll-mt-20 border-b border-border overflow-x-auto"
        >
          <div
            role="tablist"
            aria-label="School profile sections"
            className="flex min-w-max items-center gap-1 sm:gap-2"
          >
            {SCHOOL_TABS.map((tab, index) => {
              const isSelected = activeTab === tab.id;
              const href = buildSchoolTabHref(schoolSlug, tab.id);
              return (
                <a
                  key={tab.id}
                  ref={(el) => {
                    tabRefs.current[tab.id] = el;
                  }}
                  id={`tab-${tab.id}`}
                  href={href}
                  role="tab"
                  aria-selected={isSelected}
                  aria-controls={`panel-${tab.id}`}
                  tabIndex={isSelected ? 0 : -1}
                  onClick={(e) => handleTabClick(e, tab.id)}
                  onKeyDown={(e) => handleKeyDown(e, index)}
                  className={`border-b-2 px-3.5 py-3 text-sm transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-ring/40 ${
                    isSelected
                      ? "border-foreground font-semibold text-foreground"
                      : "border-transparent font-medium text-muted-foreground hover:border-border hover:text-foreground"
                  }`}
                >
                  {tab.label}
                </a>
              );
            })}
          </div>
        </div>

        {SCHOOL_TABS.map((tab) => {
          const isSelected = activeTab === tab.id;
          return (
            <div
              key={tab.id}
              id={`panel-${tab.id}`}
              role="tabpanel"
              aria-labelledby={`tab-${tab.id}`}
              hidden={!isSelected}
              className={isSelected ? "space-y-8" : "hidden"}
            >
              {panels[tab.id]}
            </div>
          );
        })}
      </div>
    </SchoolTabContext.Provider>
  );
}
