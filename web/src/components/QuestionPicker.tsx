"use client";

import { ChevronDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { memo, useEffect, useMemo, useRef, useState } from "react";
import { TYPE_LABEL, type QuestionDetail, type QuestionSummary } from "@/lib/types";

export function QuestionPicker({
  questions,
  value,
  onChange,
}: {
  questions: QuestionSummary[];
  value: number;
  onChange: (i: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [type, setType] = useState<string>("all");
  const [activeIndex, setActiveIndex] = useState(0);
  const box = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const filterRef = useRef<HTMLInputElement>(null);

  const indexed = useMemo(
    () =>
      questions.map((q) => ({
        q,
        hay: `${q.question} ${q.company}`.toLowerCase(),
      })),
    [questions],
  );

  const current = useMemo(() => questions.find((q) => q.i === value), [questions, value]);

  useEffect(() => {
    if (!open) {
      return;
    }
    const onClick = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };
    window.addEventListener("mousedown", onClick);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onClick);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // Focus the filter input on desktop pointers only so mobile keyboards do not pop unexpectedly.
  useEffect(() => {
    if (!open) return;
    if (typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches) {
      filterRef.current?.focus();
    }
  }, [open]);

  const list = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const out: QuestionSummary[] = [];
    for (const item of indexed) {
      if (type !== "all" && item.q.type !== type) {
        continue;
      }
      if (words.every((w) => item.hay.includes(w))) {
        out.push(item.q);
      }
    }
    return out;
  }, [indexed, query, type]);

  useEffect(() => {
    if (!open) return;
    const activeItem = list[activeIndex];
    if (!activeItem) return;
    const el = document.getElementById(`qp-opt-${activeItem.i}`);
    el?.scrollIntoView({ block: "nearest" });
  }, [open, activeIndex, list]);

  const pos = useMemo(() => questions.findIndex((q) => q.i === value), [questions, value]);
  const step = (delta: number) => {
    const nextIndex = (pos + delta + questions.length) % questions.length;
    onChange(questions[nextIndex].i);
  };

  const stepButtonClasses = [
    "tactile grid h-11 flex-1 place-items-center rounded-xl border border-line bg-surface text-ink",
    "transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out)]",
    "hover:border-line-strong hover:bg-sunken/40 sm:h-auto sm:w-11 sm:flex-none",
  ].join(" ");

  const triggerClasses = [
    "tactile flex min-w-0 flex-1 items-center gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-left",
    "transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out)]",
    "hover:border-line-strong hover:bg-sunken/35",
  ].join(" ");

  return (
    <div ref={box} className="relative mt-4">
      <div className="flex flex-col items-stretch gap-2 sm:flex-row">
        <button
          ref={triggerRef}
          type="button"
          onClick={() => {
            setActiveIndex(0);
            setOpen((prev) => !prev);
          }}
          aria-expanded={open}
          aria-haspopup="listbox"
          className={triggerClasses}
        >
          <Search size={18} className="shrink-0 text-accent" />
          <span className="min-w-0 flex-1">
            <span className="tabular block text-[12.5px] font-medium text-muted">
              {current?.company} · Sample question {pos + 1} of {questions.length}
            </span>
            <span className="mt-0.5 line-clamp-3 block text-[15px] font-semibold text-ink sm:line-clamp-2">
              {current?.question}
            </span>
          </span>
          <ChevronDown
            size={18}
            className={`shrink-0 text-muted transition-transform duration-150 ease-[var(--ease-out)] ${
              open ? "rotate-180" : ""
            }`}
          />
        </button>

        <div className="flex gap-2 sm:shrink-0">
          <button
            type="button"
            aria-label="Previous question"
            onClick={() => step(-1)}
            className={stepButtonClasses}
          >
            <ChevronLeft size={18} className="shrink-0" />
          </button>

          <button
            type="button"
            aria-label="Next question"
            onClick={() => step(1)}
            className={stepButtonClasses}
          >
            <ChevronRight size={18} className="shrink-0" />
          </button>
        </div>
      </div>

      {open && (
        <div className="glass-popover origin-top absolute top-full right-0 left-0 z-30 mt-2 rounded-xl p-3">
          <div className="mb-2 flex flex-wrap gap-2">
            <label htmlFor="question-filter" className="relative min-w-[200px] flex-1">
              <span className="sr-only">Filter questions</span>
              <Search
                size={15}
                className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted"
              />
              <input
                ref={filterRef}
                id="question-filter"
                name="question-filter"
                autoComplete="off"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setActiveIndex((idx) => Math.min(idx + 1, Math.max(0, list.length - 1)));
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setActiveIndex((idx) => Math.max(idx - 1, 0));
                  } else if (e.key === "Enter" && list[activeIndex]) {
                    e.preventDefault();
                    onChange(list[activeIndex].i);
                    setOpen(false);
                    triggerRef.current?.focus();
                  }
                }}
                aria-controls="question-picker-listbox"
                aria-activedescendant={
                  list[activeIndex] ? `qp-opt-${list[activeIndex].i}` : undefined
                }
                placeholder="Filter by company or keyword, e.g. 3M capex"
                className="h-9 w-full rounded-lg border border-line bg-bg pr-3 pl-8 text-[13.5px] text-ink placeholder:text-muted transition-[border-color,background-color] duration-150 focus:border-accent focus:bg-surface focus:outline-none"
              />
            </label>
            <select
              aria-label="Question category"
              value={type}
              onChange={(e) => {
                setType(e.target.value);
                setActiveIndex(0);
              }}
              className="h-9 rounded-lg border border-line bg-bg px-2.5 text-[13.5px] font-medium text-ink transition-[border-color,background-color] duration-150 focus:border-accent focus:bg-surface focus:outline-none"
            >
              <option value="all">All categories</option>
              {Object.entries(TYPE_LABEL).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <ul
            id="question-picker-listbox"
            role="listbox"
            aria-label="Sample questions"
            className="max-h-[340px] overflow-y-auto"
          >
            {list.map((q, idx) => {
              const isSelected = q.i === value;
              const isHighlighted = idx === activeIndex;
              const optionTone = isSelected
                ? "bg-accent-soft text-ink"
                : isHighlighted
                  ? "bg-sunken/80"
                  : "hover:bg-sunken/80";

              return (
                <li
                  key={q.i}
                  id={`qp-opt-${q.i}`}
                  role="option"
                  aria-selected={isSelected}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onChange(q.i);
                      setOpen(false);
                    }}
                    className={`w-full rounded-lg px-3 py-2 text-left transition-colors duration-150 ${optionTone}`}
                  >
                    <span className="line-clamp-2 block text-[14px] font-medium text-ink">
                      {q.question}
                    </span>
                    <span className="mt-0.5 block text-[12.5px] font-medium text-muted">
                      {q.company} · {TYPE_LABEL[q.type] ?? q.type}
                    </span>
                  </button>
                </li>
              );
            })}
            {list.length === 0 && (
              <li className="px-3 py-4 text-center text-[13.5px] text-muted">
                No matching sample questions.
              </li>
            )}
          </ul>
        </div>
      )}
    </div>
  );
}

const questionCache = new Map<number, QuestionDetail>();

export function useQuestion(i: number, initialDetail?: QuestionDetail) {
  if (initialDetail && !questionCache.has(initialDetail.i)) {
    questionCache.set(initialDetail.i, initialDetail);
  }
  const [detail, setDetail] = useState<QuestionDetail | null>(() => {
    return questionCache.get(i) ?? (initialDetail?.i === i ? initialDetail : null);
  });
  const [error, setError] = useState(false);

  useEffect(() => {
    const cached = questionCache.get(i);
    if (cached) {
      setDetail(cached);
      setError(false);
      return;
    }
    const controller = new AbortController();
    setError(false);
    fetch(`/data/q/${i}.json`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => {
        const parsed = data as QuestionDetail;
        questionCache.set(i, parsed);
        setDetail(parsed);
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError(true);
        }
      });
    return () => {
      controller.abort();
    };
  }, [i]);

  const resolved = detail?.i === i ? detail : (questionCache.get(i) ?? null);
  return {
    detail: resolved,
    error,
  };
}

const STOP_WORDS = new Set(
  "what which with were from that this have been their there about than then into over under does did was were how many much per for and the are year fiscal company total amount based using shown give response question relying details answer please calculate round decimal places line items clearly".split(
    " ",
  ),
);

export function keyTerms(question: string): string[] {
  const words = question.toLowerCase().match(/[a-z0-9][a-z0-9&.-]*/g) ?? [];
  const filtered = words.filter(
    (w) => (w.length >= 4 || /^\d{2,}$/.test(w)) && !STOP_WORDS.has(w),
  );
  return [...new Set(filtered)].slice(0, 12);
}

export const Highlight = memo(function Highlight({
  text,
  terms,
}: {
  text: string;
  terms: string[];
}) {
  const parts = useMemo(() => {
    if (terms.length === 0) {
      return null;
    }
    const escaped = terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const pattern = new RegExp(`(${escaped.join("|")})`, "gi");
    return text.split(pattern);
  }, [text, terms]);

  if (!parts) {
    return <>{text}</>;
  }
  return (
    <>
      {parts.map((part, idx) =>
        idx % 2 === 1 ? <mark key={idx}>{part}</mark> : part,
      )}
    </>
  );
});

export function snippet(text: string, terms: string[], width = 250): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const lower = flat.toLowerCase();
  const positions = terms
    .map((t) => lower.indexOf(t))
    .filter((pos) => pos >= 0)
    .sort((a, b) => a - b);
  const firstHit = positions[0] ?? 0;
  const start = Math.max(0, firstHit - 60);
  const prefix = start > 0 ? "… " : "";
  const suffix = start + width < flat.length ? " …" : "";
  return `${prefix}${flat.slice(start, start + width)}${suffix}`;
}
