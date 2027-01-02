"use client";

/* eslint-disable @next/next/no-img-element */
import { Download, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { check, formatAmount, parseAmount } from "@/lib/consistency";
import { useDecisions, type Decision } from "@/lib/decisions";
import type { ReceiptRecord } from "@/lib/types";
import { KineticHeading } from "./KineticHeading";
import { LiquidGlassTabs } from "./LiquidGlassTabs";
import { Button, Card, formatReceiptCode, StatusText } from "./ui";

type Filter = "all" | "review" | "balanced" | "mine";
type RowStatus = "balanced" | "review" | "approved" | "flagged";

const STATUS_META: Record<
  RowStatus,
  { label: string; tone: "good" | "warn" }
> = {
  balanced: { label: "Balanced", tone: "good" },
  review: { label: "Needs review", tone: "warn" },
  approved: { label: "Approved", tone: "good" },
  flagged: { label: "Flagged", tone: "warn" },
};

function resolveStatus(flagged: boolean, decision?: Decision): RowStatus {
  if (decision) {
    return decision.status === "approved" ? "approved" : "flagged";
  }
  return flagged ? "review" : "balanced";
}

const VALID_FILTERS = new Set<Filter>(["all", "review", "balanced", "mine"]);

export function QueueTable({ receipts }: { receipts: ReceiptRecord[] }) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { decisions } = useDecisions();

  const urlFilterParam = params.get("filter") as Filter | null;
  const urlFilter: Filter =
    urlFilterParam && VALID_FILTERS.has(urlFilterParam) ? urlFilterParam : "all";
  const urlQuery = params.get("q") ?? "";

  const [filter, setFilterState] = useState<Filter>(urlFilter);
  const [query, setQueryState] = useState(urlQuery);
  const [visibleCount, setVisibleCount] = useState(20);
  const urlTimerRef = useRef<number | null>(null);
  const loadMoreRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setFilterState(urlFilter);
    setQueryState(urlQuery);
  }, [urlFilter, urlQuery]);

  useEffect(() => {
    return () => {
      if (urlTimerRef.current !== null) {
        window.clearTimeout(urlTimerRef.current);
      }
    };
  }, []);

  const syncUrl = useCallback(
    (nextFilter: Filter, nextQuery: string) => {
      const nextParams = new URLSearchParams();
      if (nextFilter !== "all") {
        nextParams.set("filter", nextFilter);
      }
      if (nextQuery.trim()) {
        nextParams.set("q", nextQuery);
      }
      const qs = nextParams.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router],
  );

  const setFilter = (nextFilter: Filter) => {
    if (urlTimerRef.current !== null) {
      window.clearTimeout(urlTimerRef.current);
      urlTimerRef.current = null;
    }
    setFilterState(nextFilter);
    syncUrl(nextFilter, query);
  };

  const setQuery = (nextQuery: string) => {
    setQueryState(nextQuery);
    if (urlTimerRef.current !== null) {
      window.clearTimeout(urlTimerRef.current);
    }
    urlTimerRef.current = window.setTimeout(() => {
      urlTimerRef.current = null;
      syncUrl(filter, nextQuery);
    }, 200);
  };

  const rows = useMemo(() => {
    return receipts.map((receipt) => {
      const decision = decisions[receipt.id];
      const reading = decision?.edited ?? receipt.pred;
      const liveChecks = decision?.edited ? check(decision.edited) : receipt.checks;
      const passed = liveChecks.filter((c) => c.passed).length;
      const allPassed = passed === liveChecks.length;
      const effectiveFlagged = liveChecks.length > 0 ? !allPassed : receipt.flagged;
      const status = resolveStatus(effectiveFlagged, decision);
      const totalText = reading?.total ?? "";
      const totalNumber = parseAmount(totalText);
      const itemList = reading?.items ?? [];
      const searchNames = itemList
        .map((it) => it.name ?? "")
        .join(" ")
        .toLowerCase();
      const preview = itemList
        .slice(0, 2)
        .map((it) => it.name)
        .filter(Boolean)
        .join(", ");

      return {
        receipt,
        code: formatReceiptCode(receipt.id),
        status,
        itemCount: itemList.length,
        totalText,
        totalNumber,
        searchNames,
        preview,
        rulesLabel: liveChecks.length > 0 ? `${passed}/${liveChecks.length}` : "—",
        rulesOk: allPassed,
      };
    });
  }, [receipts, decisions]);

  const counts = useMemo(() => {
    let review = 0;
    let balanced = 0;
    let approved = 0;
    let flagged = 0;
    for (const row of rows) {
      if (row.status === "balanced") balanced += 1;
      else if (row.status === "approved") approved += 1;
      else if (row.status === "flagged") {
        flagged += 1;
        review += 1;
      } else {
        review += 1;
      }
    }
    return { review, balanced, approved, flagged, mine: approved + flagged };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (filter === "review" && row.status !== "review" && row.status !== "flagged") {
        return false;
      }
      if (filter === "balanced" && row.status !== "balanced") {
        return false;
      }
      if (filter === "mine" && row.status !== "approved" && row.status !== "flagged") {
        return false;
      }
      if (!q) return true;
      return (
        row.searchNames.includes(q) ||
        row.code.toLowerCase().includes(q) ||
        `#${row.receipt.id}` === q ||
        String(row.receipt.id) === q
      );
    });
  }, [rows, filter, query]);

  const visibleRows = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  );

  useEffect(() => {
    setVisibleCount(20);
  }, [filter, query]);

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel || visibleCount >= filtered.length || typeof IntersectionObserver === "undefined") {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          setVisibleCount((prev) => Math.min(filtered.length, prev + 40));
        }
      },
      { rootMargin: "400px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [visibleCount, filtered.length]);

  const reconciledSum = useMemo(() => {
    return filtered.reduce((acc, row) => acc + (row.totalNumber ?? 0), 0);
  }, [filtered]);

  // Real distribution of line-item counts (1..10+ lines) across the filtered receipts.
  const activityBars = useMemo(() => {
    const buckets = Array.from({ length: 10 }, () => 0);
    for (const row of filtered) {
      const idx = Math.min(9, Math.max(0, (row.itemCount || 1) - 1));
      buckets[idx] += 1;
    }
    const peak = Math.max(1, ...buckets);
    return buckets.map((count, idx) => ({
      label: idx === 9 ? "10+ items" : `${idx + 1} ${idx === 0 ? "item" : "items"}`,
      short: idx === 9 ? "10+" : String(idx + 1),
      count,
      pct: count === 0 ? 6 : Math.max(14, Math.round((count / peak) * 100)),
    }));
  }, [filtered]);

  const exportCsv = () => {
    const header = ["code", "status", "items", "total", "total_number", "checks_passed"];
    const body = filtered.map((row) =>
      [
        row.code,
        STATUS_META[row.status].label,
        row.itemCount,
        `"${row.totalText.replace(/"/g, '""')}"`,
        row.totalNumber ?? "",
        row.rulesLabel,
      ].join(","),
    );
    const csv = [header.join(","), ...body].join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `sumproof-inbox-${filter}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  const resetFilters = () => {
    setFilterState("all");
    setQueryState("");
    syncUrl("all", "");
  };

  const totalCount = Math.max(1, rows.length);
  const pctBalanced = (counts.balanced / totalCount) * 100;
  const pctApproved = (counts.approved / totalCount) * 100;
  const pctReview = (counts.review / totalCount) * 100;

  const filterTabs = useMemo(
    () => [
      { id: "all", label: "All", badge: rows.length },
      { id: "review", label: "Needs review", badge: counts.review },
      { id: "balanced", label: "Balanced", badge: counts.balanced },
      { id: "mine", label: "Reviewed", badge: counts.mine },
    ],
    [rows.length, counts.review, counts.balanced, counts.mine],
  );

  const metricTiles: {
    id: Filter;
    label: string;
    value: number;
    dot: string;
    hint: string;
  }[] = [
    {
      id: "all",
      label: "All receipts",
      value: rows.length,
      dot: "bg-ink/50",
      hint: "Full batch",
    },
    {
      id: "review",
      label: "Needs review",
      value: counts.review,
      dot: "bg-warn",
      hint: "Arithmetic mismatch",
    },
    {
      id: "balanced",
      label: "Balanced",
      value: counts.balanced,
      dot: "bg-good",
      hint: "All rules pass",
    },
    {
      id: "mine",
      label: "Reviewed",
      value: counts.mine,
      dot: "bg-accent-fill",
      hint: "Saved locally",
    },
  ];

  return (
    <div className="flex flex-col gap-5">
      <KineticHeading
        text="Receipt Inbox"
        subtitle="Filter by verification status, search line items, and export balanced totals."
      />

      {/* 12-column asymmetric Bento overview */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12">
        {/* 8 cols: Segmented color proportion bar + clickable semantic metric tiles */}
        <Card
          className="lg:col-span-8"
          title="Verification breakdown"
          action={
            <span className="tabular text-[12.5px] font-medium text-muted">
              {rows.length} receipts
            </span>
          }
        >
          <div
            aria-label="Status proportions"
            className="mb-4 flex h-2.5 w-full overflow-hidden rounded-full bg-sunken"
          >
            {pctBalanced > 0 && (
              <div
                style={{ width: `${pctBalanced}%` }}
                className="bg-good transition-[width] duration-300 ease-[var(--ease-out)]"
              />
            )}
            {pctApproved > 0 && (
              <div
                style={{ width: `${pctApproved}%` }}
                className="bg-accent-fill transition-[width] duration-300 ease-[var(--ease-out)]"
              />
            )}
            {pctReview > 0 && (
              <div
                style={{ width: `${pctReview}%` }}
                className="bg-warn transition-[width] duration-300 ease-[var(--ease-out)]"
              />
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {metricTiles.map((tile) => {
              const active = filter === tile.id;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => setFilter(tile.id)}
                  aria-pressed={active}
                  className={`tactile flex cursor-pointer flex-col items-start rounded-2xl border p-3.5 text-left ${
                    active
                      ? "border-accent bg-accent-soft/80"
                      : "border-line bg-surface/80 hover:border-line-strong hover:bg-surface"
                  }`}
                >
                  <span className="flex items-center gap-2 text-[12.5px] font-medium text-muted">
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${tile.dot}`}
                      aria-hidden="true"
                    />
                    <span>{tile.label}</span>
                  </span>
                  <span className="tabular mt-2 text-[26px] leading-none font-semibold tracking-[-0.02em] text-ink">
                    {tile.value}
                  </span>
                  <span className="mt-1.5 text-[11.5px] text-muted">
                    {tile.hint}
                  </span>
                </button>
              );
            })}
          </div>
        </Card>

        {/* 4 cols: Reconciled sum + compact activity chart + CSV export */}
        <Card
          className="flex flex-col justify-between lg:col-span-4"
          title="Filtered volume"
          action={
            <Button
              tone="primary"
              onClick={exportCsv}
              disabled={filtered.length === 0}
            >
              <Download size={14} className="shrink-0" aria-hidden="true" />
              <span className="tabular">CSV ({filtered.length})</span>
            </Button>
          }
        >
          <div>
            <p className="tabular text-[28px] leading-tight font-semibold tracking-[-0.025em] text-ink">
              {formatAmount(reconciledSum)}
            </p>
            <p className="mt-1 text-[12.5px] text-muted">
              Combined total across{" "}
              <strong className="tabular font-semibold text-ink">
                {filtered.length}
              </strong>{" "}
              matching receipts
            </p>
          </div>

          <div className="mt-5 rounded-2xl border border-line bg-sunken/55 px-3 pt-3 pb-2">
            <div
              aria-label="Receipt distribution by line-item count"
              className="flex h-14 items-end gap-1.5"
            >
              {activityBars.map((bar) => (
                <div
                  key={bar.label}
                  title={`${bar.label}: ${bar.count} receipts`}
                  className="flex h-full flex-1 items-end"
                >
                  <div
                    style={{ height: `${bar.pct}%` }}
                    className={`w-full rounded-t-md transition-[height] duration-300 ease-[var(--ease-out)] ${
                      bar.count > 0 ? "bg-accent-fill/85" : "bg-line"
                    }`}
                  />
                </div>
              ))}
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[11px] font-medium text-muted">
              <span>1 line</span>
              <span>Items per receipt</span>
              <span>10+</span>
            </div>
          </div>
        </Card>
      </div>

      {/* Full-width Frosted Bento Ledger */}
      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <LiquidGlassTabs
            items={filterTabs}
            activeId={filter}
            onTabChange={(id) => setFilter(id as Filter)}
            ariaLabel="Filter receipts"
            tone="subtle"
          />

          <div className="relative ml-auto w-full sm:w-72">
            <label htmlFor="queue-search" className="sr-only">
              Search item names or receipt code
            </label>
            <Search
              size={15}
              className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-muted"
            />
            <input
              id="queue-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search item or RCPT-0014…"
              className="h-10 w-full rounded-full border border-line bg-surface/90 pr-9 pl-9 text-[13.5px] text-ink placeholder:text-muted transition-[border-color,background-color] duration-150 focus:border-accent focus:bg-surface focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="tactile absolute top-1/2 right-2 grid h-6 w-6 -translate-y-1/2 cursor-pointer place-items-center rounded-full text-muted hover:bg-sunken hover:text-ink"
              >
                <X size={13} className="shrink-0" />
              </button>
            )}
          </div>
        </div>

        {/* Single responsive ledger (no duplicate 200-row DOM) */}
        <div className="overflow-x-auto rounded-2xl border border-line bg-surface/90">
          <table className="w-full text-[13.5px]">
            <thead>
              <tr className="border-b border-line bg-sunken/50 text-left text-[12px] font-medium text-muted">
                <th className="px-4 py-2.5 font-medium">Receipt</th>
                <th className="hidden px-4 py-2.5 font-medium md:table-cell">Items</th>
                <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">
                  Lines
                </th>
                <th className="px-4 py-2.5 text-right font-medium">Total</th>
                <th className="hidden px-4 py-2.5 text-right font-medium sm:table-cell">
                  Checks
                </th>
                <th className="px-4 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {visibleRows.map((row) => {
                const meta = STATUS_META[row.status];
                const href = `/?sample=${row.receipt.id}`;
                return (
                  <tr
                    key={row.receipt.id}
                    style={{ contentVisibility: "auto", containIntrinsicSize: "0 65px" }}
                    className="border-b border-line transition-colors duration-150 last:border-0 hover:bg-sunken/45"
                  >
                    <td className="px-4 py-2.5">
                      <Link
                        href={href}
                        prefetch={false}
                        className="flex items-center gap-3 font-medium text-ink transition-colors duration-150 hover:text-accent"
                      >
                        <img
                          src={`/data/${row.receipt.image}`}
                          alt=""
                          width={34}
                          height={46}
                          loading="lazy"
                          decoding="async"
                          className="h-11 w-8 shrink-0 rounded-lg border border-line bg-sunken object-cover object-top"
                        />
                        <span className="min-w-0">
                          <span className="block font-mono text-[13px] font-semibold text-ink">
                            {row.code}
                          </span>
                          <span className="block max-w-[160px] truncate text-[12px] text-muted md:hidden">
                            {row.preview || "—"}
                          </span>
                        </span>
                      </Link>
                    </td>
                    <td className="hidden max-w-[280px] truncate px-4 py-2.5 text-muted md:table-cell">
                      {row.preview || "—"}
                    </td>
                    <td className="hidden px-4 py-2.5 text-right text-ink sm:table-cell">
                      {row.itemCount}
                    </td>
                    <td className="px-4 py-2.5 text-right font-semibold text-ink">
                      {row.totalText || "—"}
                    </td>
                    <td
                      className={`hidden px-4 py-2.5 text-right font-semibold sm:table-cell ${
                        row.rulesOk ? "text-good" : "text-warn"
                      }`}
                    >
                      {row.rulesLabel}
                    </td>
                    <td className="px-4 py-2.5">
                      <Link href={href} prefetch={false} className="hover:underline">
                        <StatusText tone={meta.tone}>{meta.label}</StatusText>
                      </Link>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted">
                    No receipts match this filter.{" "}
                    <button
                      type="button"
                      onClick={resetFilters}
                      className="tactile cursor-pointer font-semibold text-accent underline underline-offset-2"
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
        {visibleCount < filtered.length && (
          <div ref={loadMoreRef} aria-hidden="true" className="h-1 w-full" />
        )}
      </Card>
    </div>
  );
}
