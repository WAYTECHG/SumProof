// Build-time data loading (server components only).
import fs from "node:fs";
import path from "node:path";
import type { QuestionSummary, ReceiptRecord } from "./types";

const DATA = path.join(process.cwd(), "public", "data");

function readJson<T>(name: string): T {
  const filePath = path.join(DATA, name);
  const raw = fs.readFileSync(filePath, "utf-8");
  return JSON.parse(raw) as T;
}

export const loadReceipts = () => readJson<ReceiptRecord[]>("receipts.json");
export const loadQuestions = () => readJson<QuestionSummary[]>("questions.json");
