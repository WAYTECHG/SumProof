"use client";

import {
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  Ellipsis,
  FileSearch,
  Info,
  Inbox,
  Moon,
  ReceiptText,
  Sun,
  X,
} from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { startTransition, useEffect, useMemo, useRef, useState } from "react";
import { BackgroundMesh } from "./BackgroundMesh";
import { LiquidGlassTabs, type GlassTabItem } from "./LiquidGlassTabs";

const NAV_TABS: (GlassTabItem & { href: string; order: number })[] = [
  { id: "scan", label: "Scan", href: "/", order: 0 },
  { id: "queue", label: "Inbox", href: "/queue/", order: 1 },
  { id: "search", label: "Filings", href: "/search/", order: 2 },
];

type Theme = "light" | "dark";
const THEME_KEY = "sumproof-theme";

function activeTabFromPath(path: string): string {
  if (path.startsWith("/queue")) return "queue";
  if (path.startsWith("/search")) return "search";
  return "scan";
}

function routeOrder(id: string): number {
  return NAV_TABS.find((t) => t.id === id)?.order ?? 0;
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/";
  const router = useRouter();
  const routeTab = activeTabFromPath(path);

  const [pendingTab, setPendingTab] = useState<string | null>(null);
  const activeTab = pendingTab ?? routeTab;

  const [theme, setTheme] = useState<Theme>("light");
  const [menuOpen, setMenuOpen] = useState(false);
  const [introOpen, setIntroOpen] = useState(false);
  const [showScrollTop, setShowScrollTop] = useState(false);
  const [direction, setDirection] = useState<"left" | "right">("right");

  const prevOrderRef = useRef<number>(routeOrder(routeTab));
  const latestTargetRef = useRef<string | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Prefetch all 3 workspace routes so switching tabs feels instantaneous.
  useEffect(() => {
    for (const tab of NAV_TABS) {
      router.prefetch(tab.href);
    }
  }, [router]);

  useEffect(() => {
    const current = document.documentElement.getAttribute("data-theme");
    if (current === "dark" || current === "light") {
      setTheme(current);
    }
  }, []);

  useEffect(() => {
    if (latestTargetRef.current === null || latestTargetRef.current === routeTab) {
      latestTargetRef.current = null;
      setPendingTab(null);
    } else {
      // Rapid switch: an earlier navigation resolved after the user already moved on.
      const target = NAV_TABS.find((t) => t.id === latestTargetRef.current);
      if (target) {
        startTransition(() => router.push(target.href));
      }
    }
    const nextOrder = routeOrder(routeTab);
    if (nextOrder !== prevOrderRef.current) {
      setDirection(nextOrder >= prevOrderRef.current ? "right" : "left");
      prevOrderRef.current = nextOrder;
    }
    setMenuOpen(false);
  }, [routeTab, router]);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setShowScrollTop(!entry.isIntersecting);
      },
      { threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen && !introOpen) return;
    const onMouseDown = (event: MouseEvent) => {
      if (menuOpen && menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        setIntroOpen(false);
      }
    };
    window.addEventListener("mousedown", onMouseDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onMouseDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen, introOpen]);

  const toggleTheme = () => {
    const next: Theme = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
  };

  const navigateTab = (id: string) => {
    const target = NAV_TABS.find((t) => t.id === id);
    if (!target || id === activeTab) return;
    latestTargetRef.current = id;
    setPendingTab(id);
    setDirection(target.order >= prevOrderRef.current ? "right" : "left");
    prevOrderRef.current = target.order;
    startTransition(() => {
      router.push(target.href);
    });
  };

  const nextWorkspace = useMemo(() => {
    const idx = NAV_TABS.findIndex((t) => t.id === activeTab);
    return NAV_TABS[(idx + 1) % NAV_TABS.length];
  }, [activeTab]);

  const handleCornerAction = () => {
    if (showScrollTop) {
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    navigateTab(nextWorkspace.id);
  };

  const transitionClass =
    direction === "right" ? "page-transition-right" : "page-transition-left";

  return (
    <div className="relative flex min-h-screen flex-col">
      <BackgroundMesh />

      <div
        ref={sentinelRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 h-[320px] w-px"
      />

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-4 focus:left-4 focus:z-50 focus:rounded-full focus:bg-accent-fill focus:px-4 focus:py-2 text-[14px] font-semibold text-white"
      >
        Skip to main content
      </a>

      {/* Transparent top area: centered Liquid Glass floating dock + compact right utility controls */}
      <div className="pointer-events-none sticky top-4 z-40 px-3 sm:px-6">
        <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-2 sm:grid sm:grid-cols-[1fr_auto_1fr]">
          <div aria-hidden="true" className="hidden sm:block" />

          <nav aria-label="Primary" className="pointer-events-auto sm:justify-self-center">
            <LiquidGlassTabs
              items={NAV_TABS}
              activeId={activeTab}
              onTabChange={navigateTab}
              ariaLabel="Workspace navigation"
              tone="dock"
            />
          </nav>

          <div
            ref={menuRef}
            className="pointer-events-auto relative flex items-center justify-end gap-2"
          >
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "light" ? "Switch to dark mode" : "Switch to light mode"}
              title={theme === "light" ? "Dark mode" : "Light mode"}
              className="glass-pill-btn tactile grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink hover:border-line-strong"
            >
              {theme === "light" ? (
                <Moon size={17} className="shrink-0" aria-hidden="true" />
              ) : (
                <Sun size={17} className="shrink-0" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-haspopup="menu"
              aria-label="Workspace menu"
              className="glass-pill-btn tactile grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-full text-ink hover:border-line-strong"
            >
              <Ellipsis size={18} className="shrink-0" aria-hidden="true" />
            </button>

            {menuOpen && (
              <div
                role="menu"
                className="glass-popover absolute top-[calc(100%+10px)] right-0 z-50 w-56 rounded-2xl p-1.5"
              >
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    setIntroOpen(true);
                  }}
                  className="tactile flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-ink hover:bg-sunken"
                >
                  <Info size={16} className="shrink-0 text-accent" aria-hidden="true" />
                  <span>About SumProof</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    toggleTheme();
                    setMenuOpen(false);
                  }}
                  className="tactile flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[14px] font-medium text-ink hover:bg-sunken"
                >
                  {theme === "light" ? (
                    <Moon size={16} className="shrink-0 text-muted" aria-hidden="true" />
                  ) : (
                    <Sun size={16} className="shrink-0 text-muted" aria-hidden="true" />
                  )}
                  <span>{theme === "light" ? "Dark appearance" : "Light appearance"}</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main full-width centered container (max-width: 1280px) */}
      <main
        id="main-content"
        tabIndex={-1}
        className="min-w-0 flex-1 overflow-x-clip px-4 pt-8 pb-20 outline-none sm:px-6 lg:px-8"
      >
        <div
          key={routeTab}
          className={`mx-auto max-w-[1280px] ${transitionClass}`}
        >
          {children}
        </div>
      </main>

      {/* Frosted glass bottom-right quick-action corner button */}
      <button
        type="button"
        onClick={handleCornerAction}
        aria-label={showScrollTop ? "Back to top" : `Go to ${nextWorkspace.label}`}
        className="glass-pill-btn tactile fixed right-5 bottom-5 z-30 inline-flex h-11 cursor-pointer items-center gap-2 rounded-full px-4 text-[13.5px] font-semibold text-ink hover:border-line-strong"
      >
        {showScrollTop ? (
          <>
            <ArrowUp size={15} className="shrink-0 text-accent" aria-hidden="true" />
            <span>Top</span>
          </>
        ) : (
          <>
            <span>{nextWorkspace.label}</span>
            <ArrowRight size={15} className="shrink-0 text-accent" aria-hidden="true" />
          </>
        )}
      </button>

      {/* Introduction / Onboarding modal (sole home of the brand emblem) */}
      {introOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="intro-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
        >
          <div
            aria-hidden="true"
            onClick={() => setIntroOpen(false)}
            className="fixed inset-0 bg-[var(--scrim-bg)] backdrop-blur-[4px]"
          />
          <div className="glass-popover relative z-10 w-full max-w-[520px] rounded-[24px] p-6">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <span className="grid h-12 w-12 shrink-0 place-items-center rounded-2xl bg-accent-fill text-white shadow-[0_8px_20px_rgba(29,78,216,0.28)]">
                  <CheckCircle2 size={24} className="shrink-0" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="intro-modal-title" className="ts-title text-[22px] text-ink">
                    SumProof
                  </h2>
                  <p className="text-[13.5px] text-muted">
                    Receipt verification &amp; SEC filing search
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIntroOpen(false)}
                aria-label="Close"
                className="tactile grid h-9 w-9 shrink-0 cursor-pointer place-items-center rounded-full text-muted hover:bg-sunken hover:text-ink"
              >
                <X size={18} aria-hidden="true" />
              </button>
            </div>

            <div className="mt-5 grid gap-3">
              <div className="flex items-start gap-3 rounded-2xl border border-line bg-sunken/60 p-3.5">
                <ReceiptText size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                <div>
                  <p className="text-[14px] font-semibold text-ink">Scan &amp; verify</p>
                  <p className="text-[13px] text-muted">
                    Inspect receipt photos, catch arithmetic mismatches live, and approve or export clean CSVs.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-2xl border border-line bg-sunken/60 p-3.5">
                <Inbox size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                <div>
                  <p className="text-[14px] font-semibold text-ink">Receipt inbox</p>
                  <p className="text-[13px] text-muted">
                    Filter 100 receipts by verification status, search line items, and reconcile totals.
                  </p>
                </div>
              </div>
              <div className="flex items-start gap-3 rounded-2xl border border-line bg-sunken/60 p-3.5">
                <FileSearch size={18} className="mt-0.5 shrink-0 text-accent" aria-hidden="true" />
                <div>
                  <p className="text-[14px] font-semibold text-ink">Filing search</p>
                  <p className="text-[13px] text-muted">
                    Jump straight from financial answers to the exact highlighted SEC filing pages.
                  </p>
                </div>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                type="button"
                onClick={() => setIntroOpen(false)}
                className="ts-button"
              >
                Continue
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
