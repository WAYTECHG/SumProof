"use client";

import { Menu, Moon, Sun, X } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const NAV_ITEMS = [
  { href: "/", label: "Scan" },
  { href: "/queue/", label: "Inbox" },
  { href: "/search/", label: "Filings" },
];

type Theme = "light" | "dark";
const THEME_KEY = "sumproof-theme";

function isActive(path: string, href: string): boolean {
  if (href === "/") {
    return path === "/";
  }
  const root = href.split("/")[1];
  return path.startsWith(`/${root}`);
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname() || "/";
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [theme, setTheme] = useState<Theme>("light");
  const menuButtonRef = useRef<HTMLButtonElement>(null);
  const scrollSentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMenuOpen(false);
  }, [path]);

  useEffect(() => {
    const current = document.documentElement.getAttribute("data-theme");
    if (current === "dark" || current === "light") {
      setTheme(current);
    }
  }, []);

  useEffect(() => {
    const sentinel = scrollSentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setScrolled(!entry.isIntersecting);
      },
      { threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!menuOpen) {
      return;
    }

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setMenuOpen(false);
        menuButtonRef.current?.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [menuOpen]);

  const applyTheme = (next: Theme) => {
    setTheme(next);
    document.documentElement.setAttribute("data-theme", next);
    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {}
  };

  return (
    <div className="relative flex min-h-screen flex-col">
      <div
        ref={scrollSentinelRef}
        aria-hidden="true"
        className="pointer-events-none absolute top-0 left-0 h-[6px] w-px"
      />
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-4 focus:z-50 focus:rounded-lg focus:bg-accent-fill focus:px-3.5 focus:py-2 focus:text-[14px] focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <header className="sticky top-0 z-40">
        <div
          aria-hidden="true"
          data-scrolled={scrolled || menuOpen ? "true" : "false"}
          className="glass-chrome glass-header-surface pointer-events-none absolute inset-0 -z-10"
        />

        <div className="mx-auto flex max-w-[1400px] items-center gap-3 px-4 py-3 sm:gap-4 sm:px-6 lg:px-8">
          <Link
            href="/"
            className="tactile shrink-0 rounded-md text-[18px] font-semibold tracking-[-0.015em] text-ink transition-[transform,color] duration-150 hover:text-accent"
          >
            SumProof
          </Link>

          <nav
            aria-label="Primary"
            className="hidden items-center gap-6 md:ml-4 md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = isActive(path, item.href);
              const linkCls = active
                ? "font-semibold text-accent underline decoration-2 underline-offset-[6px]"
                : "font-[500] text-muted hover:text-ink";

              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`tactile rounded-md py-1 text-[16px] leading-snug transition-[transform,color] duration-150 ${linkCls}`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="ml-auto flex shrink-0 items-center gap-2.5">
            <div
              role="group"
              aria-label="Color mode"
              className="inline-flex shrink-0 items-center rounded-lg border border-line bg-sunken/85 p-0.5"
            >
              <button
                type="button"
                onClick={() => applyTheme("light")}
                aria-pressed={theme === "light"}
                aria-label="Light mode"
                className={`tactile inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-[transform,background-color,color] duration-150 ${
                  theme === "light"
                    ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(18,28,45,0.1)]"
                    : "font-medium text-muted hover:text-ink"
                }`}
              >
                <Sun size={14} className="shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Light</span>
              </button>
              <button
                type="button"
                onClick={() => applyTheme("dark")}
                aria-pressed={theme === "dark"}
                aria-label="Dark mode"
                className={`tactile inline-flex h-8 items-center gap-1.5 rounded-md px-2.5 text-[13px] transition-[transform,background-color,color] duration-150 ${
                  theme === "dark"
                    ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.28)]"
                    : "font-medium text-muted hover:text-ink"
                }`}
              >
                <Moon size={14} className="shrink-0" aria-hidden="true" />
                <span className="hidden sm:inline">Dark</span>
              </button>
            </div>

            <button
              ref={menuButtonRef}
              type="button"
              onClick={() => setMenuOpen((prev) => !prev)}
              aria-expanded={menuOpen}
              aria-controls="mobile-nav-drawer"
              aria-label={menuOpen ? "Close menu" : "Open menu"}
              className="tactile grid h-10 w-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-ink transition-[transform,background-color,border-color] duration-150 hover:border-line-strong md:hidden"
            >
              {menuOpen ? (
                <X size={18} aria-hidden="true" />
              ) : (
                <Menu size={18} aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      <div
        aria-hidden="true"
        data-open={menuOpen ? "true" : "false"}
        onClick={() => setMenuOpen(false)}
        className="glass-drawer-backdrop fixed inset-0 z-30 md:hidden"
      />

      <nav
        id="mobile-nav-drawer"
        aria-label="Mobile navigation"
        aria-hidden={!menuOpen}
        data-open={menuOpen ? "true" : "false"}
        className="glass-chrome glass-drawer fixed top-[72px] right-4 left-4 z-40 rounded-2xl p-2.5 md:hidden"
      >
        <ul className="flex flex-col gap-1">
          {NAV_ITEMS.map((item) => {
            const active = isActive(path, item.href);
            const itemCls = active
              ? "bg-accent-soft font-semibold text-accent"
              : "font-medium text-ink hover:bg-sunken/80";

            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  tabIndex={menuOpen ? undefined : -1}
                  onClick={() => setMenuOpen(false)}
                  aria-current={active ? "page" : undefined}
                  className={`tactile block rounded-xl px-3.5 py-2.5 text-[16px] transition-[transform,background-color,color] duration-150 ${itemCls}`}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <main
        id="main-content"
        tabIndex={-1}
        className="min-w-0 flex-1 px-4 py-6 outline-none sm:px-6 lg:px-8"
      >
        <div className="mx-auto max-w-[1400px]">{children}</div>
      </main>
    </div>
  );
}
