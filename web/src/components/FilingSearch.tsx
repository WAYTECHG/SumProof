"use client";

import { ExternalLink, FileText, Files } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { prettyDoc, TYPE_LABEL, type QuestionDetail, type QuestionSummary } from "@/lib/types";
import {
  Highlight,
  keyTerms,
  QuestionPicker,
  snippet,
  useQuestion,
} from "./QuestionPicker";
import { Card, PageHead } from "./ui";

function cleanAnswerBody(text: string): string {
  return text
    .replace(/\n?\s*sources?\s*:[\s\S]*$/i, "")
    .replace(/\s*\[\d{1,2}\]/g, "")
    .trim();
}

/**
 * Resolve cited row IDs from structured citations or, when empty, explicit
 * "page N" / "p. N" mentions in the answer text that match a retrieved hit.
 */
function resolveCitedRows(
  answer: { text: string; cited: number[] } | undefined,
  hits: { row: number }[],
  pages: Record<string, { doc: string; page: number; text: string }>,
): number[] {
  if (!answer) {
    return [];
  }
  const explicit = answer.cited.filter((row) => Boolean(pages[String(row)]));
  if (explicit.length > 0) {
    return explicit;
  }

  const mentionedPages = new Set<number>();
  const matches = answer.text.matchAll(/\b(?:pages?|p\.)\s*(\d{1,4})\b/gi);
  for (const match of matches) {
    mentionedPages.add(Number(match[1]));
  }
  if (mentionedPages.size === 0) {
    return [];
  }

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
    <>
      <PageHead
        title="Filing search"
        description="Explore 150 sample questions across 84 SEC filings (12,013 pages). Every answer links directly to the source pages it used."
      >
        <QuestionPicker
          questions={questions}
          value={questionIndex}
          onChange={chooseQuestion}
        />
      </PageHead>

      {error && (
        <Card>
          <p className="text-[14px] text-warn">
            Could not load this filing question. Try selecting another sample question above.
          </p>
        </Card>
      )}

      {!detail && !error && (
        <Card className="min-h-[560px]">
          <p className="text-[14px] text-muted" aria-busy="true">
            Loading filing pages…
          </p>
        </Card>
      )}

      {detail && (
        <>
          <Card
            className="mb-5"
            title="Cited answer"
            action={
              <span className="text-[13px] font-medium text-muted">
                {TYPE_LABEL[detail.type] ?? detail.type}
              </span>
            }
          >
            {answer ? (
              <>
                <p className="max-w-[68ch] text-[15.5px] leading-[1.6] whitespace-pre-line text-ink">
                  {answer.outcome === "refused"
                    ? "The retrieved filing pages do not contain enough information to answer this question."
                    : cleanAnswerBody(answer.text)}
                </p>

                {citedRows.length > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-2 text-[13.5px] text-muted">
                    <span>Cited pages:</span>
                    {citedRows.map((row) => {
                      const page = detail.pages[String(row)];
                      if (!page) return null;
                      const isCurrent = activeRow === row;
                      const buttonTone = isCurrent
                        ? "border-accent bg-accent-soft text-accent"
                        : "border-line bg-surface text-ink hover:border-line-strong hover:bg-sunken/45";

                      return (
                        <button
                          key={row}
                          type="button"
                          aria-pressed={isCurrent}
                          onClick={() => setSelectedRow(row)}
                          className={`tactile tabular inline-flex items-center gap-1.5 rounded-lg border px-3 py-1 text-[13px] font-medium transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out)] ${buttonTone}`}
                        >
                          <FileText size={13} className="shrink-0" aria-hidden="true" />
                          {prettyDoc(page.doc)}, p. {page.page + 1}
                        </button>
                      );
                    })}
                  </div>
                )}
              </>
            ) : (
              <p className="text-[14px] text-muted">
                No saved answer is available for this sample question.
              </p>
            )}

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-[13px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <Files size={14} className="shrink-0" />
                {detail.detected
                  ? `Scope: ${detail.detected.filings.map(prettyDoc).join(", ")}`
                  : "Scope: all 84 indexed SEC filings"}
              </span>
              <span>
                Sample output — verify figures against the source page below.
              </span>
            </div>
          </Card>

          <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <Card title="Source pages">
              <ol className="flex flex-col gap-2.5">
                {hits.map((hit, idx) => {
                  const page = detail.pages[String(hit.row)];
                  if (!page) return null;
                  const active = activeRow === hit.row;
                  const cited = citedRows.includes(hit.row);
                  const sourceCardTone = active
                    ? "border-accent bg-accent-soft/75"
                    : "border-line bg-surface hover:border-line-strong hover:bg-sunken/45";

                  return (
                    <li key={hit.row}>
                      <button
                        type="button"
                        onClick={() => setSelectedRow(hit.row)}
                        aria-pressed={active}
                        className={`tactile w-full rounded-lg border p-3.5 text-left transition-[transform,border-color,background-color] duration-150 ease-[var(--ease-out)] ${sourceCardTone}`}
                      >
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="tabular min-w-[1.25rem] shrink-0 text-[13px] font-semibold text-muted">
                            {idx + 1}.
                          </span>
                          <span className="text-[14px] font-semibold text-ink">
                            {prettyDoc(page.doc)}
                          </span>
                          <span className="tabular shrink-0 text-[13px] text-muted">
                            p. {page.page + 1}
                          </span>
                          {cited && (
                            <span className="ml-auto shrink-0 rounded border border-line bg-surface px-1.5 py-0.5 text-[11.5px] font-semibold text-accent">
                              Cited
                            </span>
                          )}
                        </div>
                        <p className="mt-2 line-clamp-3 text-[13px] leading-relaxed text-muted">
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

            <Card
              title={activePage ? prettyDoc(activePage.doc) : "Page reader"}
              action={
                activePage ? (
                  <span className="tabular text-[13.5px] font-medium text-muted">
                    Page {activePage.page + 1}
                  </span>
                ) : null
              }
            >
              {activePage ? (
                <>
                  <div className="h-[520px] overflow-y-auto rounded-lg border border-line bg-bg p-5 font-mono text-[12.5px] leading-[1.6] whitespace-pre-wrap text-ink sm:h-[600px]">
                    <Highlight text={activePage.text} terms={terms} />
                  </div>

                  <div className="mt-3 flex min-h-[24px] flex-wrap items-center justify-between gap-3 text-[13px] text-muted">
                    <span>Highlighted words match terms from the question.</span>
                    {summary &&
                      detail.doc_link &&
                      activePage.doc === detail.gold[0]?.doc && (
                        <a
                          href={`${detail.doc_link}#page=${activePage.page + 1}`}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 font-medium text-accent transition-colors duration-150 hover:underline"
                        >
                          Open original SEC filing
                          <ExternalLink size={13} className="shrink-0" />
                        </a>
                      )}
                  </div>
                </>
              ) : (
                <div className="flex h-[520px] items-center justify-center rounded-lg border border-line bg-bg p-5 sm:h-[600px]">
                  <p className="text-[14px] text-muted">
                    Select a source page on the left to read its text.
                  </p>
                </div>
              )}
            </Card>
          </div>
        </>
      )}
    </>
  );
}
