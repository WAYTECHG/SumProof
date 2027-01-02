"use client";

import { ExternalLink, FileText, Files } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import {
  prettyDoc,
  TYPE_LABEL,
  type QuestionDetail,
  type QuestionSummary,
} from "@/lib/types";
import { KineticHeading } from "./KineticHeading";
import {
  Highlight,
  keyTerms,
  QuestionPicker,
  snippet,
  useQuestion,
} from "./QuestionPicker";
import { Card } from "./ui";

function cleanAnswerBody(text: string): string {
  return text
    .replace(/\n?\s*sources?\s*:[\s\S]*$/i, "")
    .replace(/\s*\[\d{1,2}\]/g, "")
    .trim();
}

function resolveCitedRows(
  answer: { text: string; cited: number[] } | undefined,
  hits: { row: number }[],
  pages: Record<string, { doc: string; page: number; text: string }>,
): number[] {
  if (!answer) return [];
  const explicit = answer.cited.filter((row) => Boolean(pages[String(row)]));
  if (explicit.length > 0) return explicit;

  const mentionedPages = new Set<number>();
  const matches = answer.text.matchAll(/\b(?:pages?|p\.)\s*(\d{1,4})\b/gi);
  for (const match of matches) {
    mentionedPages.add(Number(match[1]));
  }
  if (mentionedPages.size === 0) return [];

  const inferred: number[] = [];
  for (const hit of hits) {
    const page = pages[String(hit.row)];
    if (page && mentionedPages.has(page.page + 1)) {
      inferred.push(hit.row);
    }
  }
  return inferred;
}

export function FilingSearch({
  questions,
  initialDetail,
}: {
  questions: QuestionSummary[];
  initialDetail?: QuestionDetail;
}) {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();

  const fromUrl = params.has("q") ? Number(params.get("q")) : NaN;
  const urlIndex =
    Number.isInteger(fromUrl) && fromUrl >= 0 && fromUrl < questions.length
      ? fromUrl
      : questions[0].i;

  const [questionIndex, setQuestionIndex] = useState(urlIndex);
  const { detail, error } = useQuestion(questionIndex, initialDetail);
  const [selectedRow, setSelectedRow] = useState<number | null>(null);

  useEffect(() => {
    setQuestionIndex(urlIndex);
    setSelectedRow(null);
  }, [urlIndex]);

  const chooseQuestion = (nextIndex: number) => {
    setQuestionIndex(nextIndex);
    setSelectedRow(null);
    router.replace(`${pathname}?q=${nextIndex}`, { scroll: false });
  };

  const hits = useMemo(() => {
    return detail?.methods.reranked.slice(0, 5) ?? [];
  }, [detail]);

  const answer = detail?.generated.think_4096 ?? detail?.generated.top5;

  const citedRows = useMemo(() => {
    if (!detail) return [];
    return resolveCitedRows(answer, hits, detail.pages);
  }, [detail, answer, hits]);

  const activeRow = useMemo(() => {
    if (!detail) return null;
    if (selectedRow !== null && detail.pages[String(selectedRow)]) {
      return selectedRow;
    }
    return citedRows[0] ?? hits[0]?.row ?? null;
  }, [detail, selectedRow, citedRows, hits]);

  const terms = useMemo(
    () => (detail ? keyTerms(detail.question) : []),
    [detail],
  );

  const hitSnippets = useMemo(() => {
    if (!detail) return new Map<number, string>();
    const map = new Map<number, string>();
    for (const hit of hits) {
      const page = detail.pages[String(hit.row)];
      if (page) {
        map.set(hit.row, snippet(page.text, terms));
      }
    }
    return map;
  }, [detail, hits, terms]);

  const activePage =
    detail && activeRow !== null ? detail.pages[String(activeRow)] : null;
  const summary = useMemo(
    () => questions.find((q) => q.i === questionIndex),
    [questions, questionIndex],
  );

  return (
    <div className="flex flex-col gap-5">
      <KineticHeading
        text="Filing Search"
        subtitle="Inspect answers linked directly to highlighted SEC filing pages."
      />

      <Card className="relative z-20 p-4 sm:p-5">
        <QuestionPicker
          questions={questions}
          value={questionIndex}
          onChange={chooseQuestion}
        />
      </Card>

      {error && (
        <Card>
          <p className="text-[14px] text-warn">
            Could not load this filing question. Choose another question above.
          </p>
        </Card>
      )}

      {!detail && !error && (
        <Card className="min-h-[520px]">
          <p className="text-[14px] text-muted" aria-busy="true">
            Loading filing pages…
          </p>
        </Card>
      )}

      {detail && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* 12 cols: Cited Answer Bento Card */}
          <Card
            className="lg:col-span-12"
            title="Cited answer"
            action={
              <span className="text-[12.5px] font-medium text-muted">
                {TYPE_LABEL[detail.type] ?? detail.type}
              </span>
            }
          >
            {answer ? (
              <>
                <p className="max-w-[72ch] text-[15.5px] leading-[1.62] whitespace-pre-line text-ink">
                  {answer.outcome === "refused"
                    ? "The retrieved filing pages do not contain enough information to answer this question."
                    : cleanAnswerBody(answer.text)}
                </p>

                {citedRows.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-[13px] text-muted">
                    <span>Cited pages:</span>
                    {citedRows.map((row) => {
                      const page = detail.pages[String(row)];
                      if (!page) return null;
                      const isCurrent = activeRow === row;

                      return (
                        <button
                          key={row}
                          type="button"
                          aria-pressed={isCurrent}
                          onClick={() => setSelectedRow(row)}
                          className={`tactile tabular inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-[12.5px] font-semibold ${
                            isCurrent
                              ? "border-accent bg-accent-soft text-accent"
                              : "border-line bg-surface/90 text-ink hover:border-line-strong"
                          }`}
                        >
                          <FileText size={13} className="shrink-0" aria-hidden="true" />
                          <span>
                            {prettyDoc(page.doc)}, p. {page.page + 1}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <p className="text-[14px] text-muted">
                No saved answer is available for this question.
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[12.5px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Files size={14} className="shrink-0" aria-hidden="true" />
                <span>
                  {detail.detected
                    ? `Scope: ${detail.detected.filings.map(prettyDoc).join(", ")}`
                    : "Scope: all 84 indexed SEC filings"}
                </span>
              </span>
              <span>Verify figures against the source page below.</span>
            </div>
          </Card>

          {/* 5 cols: Source pages */}
          <Card className="lg:col-span-5" title="Source pages">
            <ol className="scroll-fade-right flex gap-3 overflow-x-auto pb-1 pr-6 lg:flex-col lg:overflow-visible lg:pr-0 lg:[mask-image:none]">
              {hits.map((hit, idx) => {
                const page = detail.pages[String(hit.row)];
                if (!page) return null;
                const active = activeRow === hit.row;
                const cited = citedRows.includes(hit.row);

                return (
                  <li key={hit.row} className="w-[260px] shrink-0 lg:w-auto">
                    <button
                      type="button"
                      onClick={() => setSelectedRow(hit.row)}
                      aria-pressed={active}
                      className={`tactile w-full cursor-pointer rounded-2xl border p-3.5 text-left ${
                        active
                          ? "border-accent bg-accent-soft/80"
                          : "border-line bg-surface/85 hover:border-line-strong hover:bg-surface"
                      }`}
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="tabular font-mono text-[12px] font-semibold text-muted">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        <span className="text-[13.5px] font-semibold text-ink">
                          {prettyDoc(page.doc)}
                        </span>
                        <span className="tabular shrink-0 text-[12.5px] text-muted">
                          p. {page.page + 1}
                        </span>
                        {cited && (
                          <span className="ml-auto shrink-0 rounded-full bg-accent-soft px-2 py-0.5 text-[11px] font-semibold text-accent">
                            Cited
                          </span>
                        )}
                      </div>
                      <p className="mt-2 line-clamp-3 text-[12.5px] leading-relaxed text-muted">
                        <Highlight
                          text={hitSnippets.get(hit.row) ?? ""}
                          terms={terms}
                        />
                      </p>
                    </button>
                  </li>
                );
              })}
            </ol>
          </Card>

          {/* 7 cols: Page reader */}
          <Card
            className="lg:col-span-7"
            title={activePage ? prettyDoc(activePage.doc) : "Page reader"}
            action={
              activePage ? (
                <span className="tabular font-mono text-[12.5px] font-semibold text-muted">
                  PAGE {String(activePage.page + 1).padStart(4, "0")}
                </span>
              ) : null
            }
          >
            {activePage ? (
              <>
                <div className="h-[520px] overflow-y-auto rounded-2xl border border-line bg-surface/95 p-5 font-mono text-[12.5px] leading-[1.65] whitespace-pre-wrap text-ink sm:h-[600px]">
                  <Highlight text={activePage.text} terms={terms} />
                </div>

                <div className="mt-3 flex min-h-[24px] flex-wrap items-center justify-between gap-3 text-[12.5px] text-muted">
                  <span>Highlighted terms match the question.</span>
                  {summary &&
                    detail.doc_link &&
                    activePage.doc === detail.gold[0]?.doc && (
                      <a
                        href={`${detail.doc_link}#page=${activePage.page + 1}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 font-semibold text-accent hover:underline"
                      >
                        <span>Open original SEC filing</span>
                        <ExternalLink size={13} className="shrink-0" aria-hidden="true" />
                      </a>
                    )}
                </div>
              </>
            ) : (
              <div className="flex h-[520px] items-center justify-center rounded-2xl border border-line bg-sunken/50 p-5 sm:h-[600px]">
                <p className="text-[14px] text-muted">
                  Select a source page to inspect its text.
                </p>
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
