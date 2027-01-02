"use client";

/* eslint-disable @next/next/no-img-element */
import { Download, Search, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { check, formatAmount, parseAmount } from "@/lib/consistency";
import { useDecisions, type Decision } from "@/lib/decisions";
import type { ReceiptRecord } from "@/lib/types";
import { Button, Card, PageHead, Segmented, StatusText } from "./ui";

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

function resolveStatus(
  flagged: boolean,
  decision?: Decision,
): RowStatus {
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
  const urlTimerRef = useRef<number | null>(null);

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
    const review = rows.filter((x) => x.status === "review" || x.status === "flagged").length;
    const balanced = rows.filter((x) => x.status === "balanced").length;
    const mine = rows.filter((x) => x.status === "approved" || x.status === "flagged").length;
    return { review, balanced, mine };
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
        `#${row.receipt.id}` === q ||
        String(row.receipt.id) === q
      );
    });
  }, [rows, filter, query]);

  const reconciledSum = useMemo(() => {
    return filtered.reduce((acc, row) => acc + (row.totalNumber ?? 0), 0);
  }, [filtered]);

  const exportCsv = () => {
    const header = ["receipt", "status", "items", "total", "total_number", "checks_passed"];
    const body = filtered.map((row) =>
      [
        row.receipt.id,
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

  const clearButtonClasses = [
    "tactile inline-flex items-center rounded-md px-2 py-0.5 font-medium text-accent",
    "underline underline-offset-2 transition-[transform,color,background-color] duration-150",
    "ease-[var(--ease-out)] hover:bg-accent-soft",
  ].join(" ");

  return (
    <>
      <PageHead
        title="Receipt inbox"
        description="100 sample receipts sorted by verification status. Open any receipt to inspect its photo and edit fields, or export the filtered view."
        right={
          <Button
            tone="primary"
            onClick={exportCsv}
            disabled={filtered.length === 0}
          >
            <Download size={16} className="shrink-0" aria-hidden="true" />
            <span className="tabular">Export CSV ({filtered.length})</span>
          </Button>
        }
      />

      <Card>
        <div className="mb-4 flex flex-wrap items-center gap-3">
          <Segmented
            label="Filter receipts"
            value={filter}
            onChange={setFilter}
            options={[
              { value: "all", label: `All (${rows.length})` },
              { value: "review", label: `Needs review (${counts.review})` },
              { value: "balanced", label: `Balanced (${counts.balanced})` },
              { value: "mine", label: `Reviewed (${counts.mine})` },
            ]}
          />

          <div className="relative ml-auto w-full sm:w-64">
            <label htmlFor="queue-search" className="sr-only">
              Search item names or receipt number
            </label>
            <Search
              size={15}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
            />
            <input
              id="queue-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search item or #id…"
              className="h-10 w-full rounded-lg border border-line bg-bg pr-9 pl-9 text-[14px] text-ink placeholder:text-muted transition-[border-color,background-color] duration-150 focus:border-accent focus:bg-surface focus:outline-none"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                aria-label="Clear search"
                className="tactile absolute top-1/2 right-2 grid h-6 w-6 -translate-y-1/2 place-items-center rounded-md text-muted transition-[transform,color,background-color] duration-150 ease-[var(--ease-out)] hover:bg-sunken hover:text-ink"
              >
                <X size={14} className="shrink-0" />
              </button>
            )}
          </div>
        </div>

        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 text-[13.5px] text-muted">
          <span className="tabular">
            Showing <strong className="font-semibold text-ink">{filtered.length}</strong>{" "}
            of {rows.length} sample receipts
          </span>
          <span className="tabular">
            Filtered total sum:{" "}
            <strong className="font-semibold text-ink">
              {formatAmount(reconciledSum)}
            </strong>
          </span>
        </div>

        {/* Mobile list view so receipt ID, total, checks, and status stay visible without horizontal scroll */}
        <ul className="divide-y divide-line rounded-lg border border-line bg-surface sm:hidden">
          {filtered.map((row) => {
            const meta = STATUS_META[row.status];
            const href = `/?sample=${row.receipt.id}`;
            return (
              <li key={row.receipt.id}>
                <Link
                  href={href}
                  className="flex items-center gap-3 px-3 py-3 transition-colors duration-150 hover:bg-sunken/45 active:bg-sunken/70"
                >
                  <img
                    src={`/data/${row.receipt.image}`}
                    alt=""
                    width={36}
                    height={48}
                    loading="lazy"
                    className="h-12 w-9 shrink-0 rounded border border-line bg-sunken object-cover object-top"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="tabular font-semibold text-ink">
                        Receipt #{row.receipt.id}
                      </span>
                      <span className="tabular text-[14px] font-semibold text-ink">
                        {row.totalText || "—"}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-[12.5px] text-muted">
                      {row.preview || "—"}
                    </p>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[12.5px]">
                      <StatusText tone={meta.tone} className="text-[12.5px]">
                        {meta.label}
                      </StatusText>
                      <span
                        className={`tabular font-semibold ${
                          row.rulesOk ? "text-good" : "text-warn"
                        }`}
                      >
                        {row.rulesLabel} checks
                      </span>
                    </div>
                  </div>
                </Link>
              </li>
            );
          })}
          {filtered.length === 0 && (
            <li className="px-4 py-8 text-center text-[14px] text-muted">
              No receipts match this filter.{" "}
              <button
                type="button"
                onClick={resetFilters}
                className={clearButtonClasses}
              >
                Clear filters
              </button>
            </li>
          )}
        </ul>

        {/* Desktop & tablet ledger table */}
        <div className="relative hidden overflow-x-auto rounded-lg border border-line bg-surface sm:block">
          <table className="w-full min-w-[660px] text-[14px]">
            <thead>
              <tr className="border-b border-line bg-sunken/50 text-left text-[12.5px] font-medium text-muted">
                <th className="px-3.5 py-2.5 font-medium">Receipt</th>
                <th className="px-3.5 py-2.5 font-medium">Items</th>
                <th className="px-3.5 py-2.5 text-right font-medium">Lines</th>
                <th className="px-3.5 py-2.5 text-right font-medium">Total</th>
                <th className="px-3.5 py-2.5 text-right font-medium">Checks</th>
                <th className="px-3.5 py-2.5 font-medium">Status</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {filtered.map((row) => {
                const meta = STATUS_META[row.status];
                const href = `/?sample=${row.receipt.id}`;
                return (
                  <tr
                    key={row.receipt.id}
                    className="border-b border-line transition-colors duration-150 last:border-0 hover:bg-sunken/40"
                  >
                    <td className="px-3.5 py-2.5">
                      <Link
                        href={href}
                        className="flex items-center gap-3 font-semibold text-ink transition-colors duration-150 hover:text-accent"
                      >
                        <img
                          src={`/data/${row.receipt.image}`}
                          alt=""
                          width={36}
                          height={48}
                          loading="lazy"
                          className="h-12 w-9 shrink-0 rounded border border-line bg-sunken object-cover object-top"
                        />
                        <span>#{row.receipt.id}</span>
                      </Link>
                    </td>
                    <td className="max-w-[280px] truncate px-3.5 py-2.5 text-muted">
                      {row.preview || "—"}
                    </td>
                    <td className="px-3.5 py-2.5 text-right text-ink">
                      {row.itemCount}
                    </td>
                    <td className="px-3.5 py-2.5 text-right font-semibold text-ink">
                      {row.totalText || "—"}
                    </td>
                    <td
                      className={`px-3.5 py-2.5 text-right font-semibold ${
                        row.rulesOk ? "text-good" : "text-warn"
                      }`}
                    >
                      {row.rulesLabel}
                    </td>
                    <td className="px-3.5 py-2.5">
                      <Link
                        href={href}
                        className="transition-colors duration-150 hover:underline"
                      >
                        <StatusText tone={meta.tone}>{meta.label}</StatusText>
                      </Link>
                    </td>
                  </tr>
                );
              })}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-muted">
                    No receipts match this filter.{" "}
                    <button
                      type="button"
                      onClick={resetFilters}
                      className={clearButtonClasses}
                    >
                      Clear filters
                    </button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <p className="mt-3 text-[12.5px] text-muted">
          Your edits and review decisions are saved locally in this browser.
        </p>
      </Card>
    </>
  );
}
