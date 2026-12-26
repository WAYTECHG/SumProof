import type { Check, Receipt } from "./consistency";

export type ReceiptRecord = {
  id: number;
  image: string;
  pred: Receipt | null;
  flagged: boolean;
  checks: Check[];
};

export type Method = "bm25" | "dense" | "hybrid" | "routed" | "reranked";

export type AnswerMode =
  | "closed"
  | "top5"
  | "adaptive"
  | "oracle"
  | "think_0"
  | "think_1024"
  | "think_2048"
  | "think_4096";

export type Outcome = "correct" | "wrong" | "refused" | "ungraded";

export type QuestionSummary = {
  i: number;
  question: string;
  company: string;
  type: string;
};

export type GeneratedAnswer = {
  text: string;
  rows: number[];
  cited: number[];
  outcome: Outcome;
};

export type Hit = {
  row: number;
  gold: boolean;
  score?: number;
};

export type QuestionDetail = {
  i: number;
  question: string;
  company: string;
  type: string;
  doc_link: string;
  gold: { row: number; doc: string; page: number }[];
  detected: { company: string; years: number[]; filings: string[] } | null;
  methods: Record<Method, Hit[]>;
  generated: Partial<Record<AnswerMode, GeneratedAnswer>>;
  pages: Record<string, { doc: string; page: number; text: string }>;
};

export const TYPE_LABEL: Record<string, string> = {
  "metrics-generated": "Financial metric",
  "domain-relevant": "Filing analysis",
  "novel-generated": "General inquiry",
};

/** "3M_2018_10K" -> "3M · 2018 10-K" */
export function prettyDoc(doc: string): string {
  const match = doc.match(/^(.+?)_(\d{4})(Q\d)?_([A-Z0-9]+)/);
  if (!match) {
    return doc.replace(/_/g, " ");
  }
  const company = match[1].replace(/_/g, " ");
  const kindMap: Record<string, string> = {
    "10K": "10-K",
    "10Q": "10-Q",
    "8K": "8-K",
    EARNINGS: "earnings",
  };
  const kind = kindMap[match[4]] ?? match[4];
  const quarter = match[3] ? ` ${match[3]}` : "";
  return `${company} · ${match[2]}${quarter} ${kind}`;
}
