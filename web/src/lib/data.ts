// Build-time data loading (server components only).
import fs from "node:fs";
import path from "node:path";
import type { QuestionDetail, QuestionSummary, ReceiptRecord } from "./types";

const DATA = path.join(process.cwd(), "public", "data");

function readJson<T>(name: string): T {
  const filePath = path.join(DATA, name);
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as T;
}

/** Strip offline evaluation fields (gold, zeroshot, candidates) before passing to client components. */
export function loadReceipts(): ReceiptRecord[] {
  const raw = readJson<ReceiptRecord[]>("receipts.json");
  return raw.map((r) => ({
    id: r.id,
    image: r.image,
    pred: r.pred,
    flagged: r.flagged,
    checks: r.checks,
  }));
}

export function loadQuestions(): QuestionSummary[] {
  const raw = readJson<QuestionSummary[]>("questions.json");
  return raw.map((q) => ({
    i: q.i,
    question: q.question,
    company: q.company,
    type: q.type,
  }));
}

/** Trim a question detail to only the reranked top-5 hits, chosen answer, and referenced pages. */
export function loadQuestionDetail(i: number): QuestionDetail {
  const raw = readJson<QuestionDetail>(path.join("q", `${i}.json`));
  const reranked = raw.methods.reranked.slice(0, 5);
  const chosenMode = raw.generated.think_4096 ? "think_4096" : "top5";
  const chosen = raw.generated[chosenMode];
  const keepRows = new Set<number>(reranked.map((h) => h.row));
  if (chosen) {
    for (const row of chosen.cited) {
      keepRows.add(row);
    }
  }
  const pages: QuestionDetail["pages"] = {};
  for (const row of keepRows) {
    const key = String(row);
    if (raw.pages[key]) {
      pages[key] = raw.pages[key];
    }
  }
  return {
    i: raw.i,
    question: raw.question,
    company: raw.company,
    type: raw.type,
    doc_link: raw.doc_link,
    gold: raw.gold.slice(0, 1),
    detected: raw.detected,
    methods: {
      bm25: [],
      dense: [],
      hybrid: [],
      routed: [],
      reranked,
    },
    generated: chosen ? { [chosenMode]: chosen } : {},
    pages,
  };
}
