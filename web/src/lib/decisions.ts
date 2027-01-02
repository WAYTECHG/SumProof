"use client";

// Reviewer decisions (approve / send to review, plus edited fields) are kept in this browser only.
import { useCallback, useEffect, useState } from "react";
import type { Receipt } from "./consistency";

export type Decision = { status: "approved" | "review"; edited?: Receipt; at: string };
const KEY = "sumproof-decisions";

function read(): Record<string, Decision> {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
}

const EMPTY: Record<string, Decision> = {};

export function useDecisions() {
  const [decisions, setDecisions] = useState<Record<string, Decision>>(EMPTY);

  useEffect(() => {
    const loaded = read();
    if (Object.keys(loaded).length > 0) {
      setDecisions(loaded);
    }
    const onStorage = (event: StorageEvent) => {
      if (event.key === KEY || event.key === null) {
        setDecisions(read());
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const save = useCallback((id: number, d: Decision | null) => {
    const next = { ...read() };
    if (d) next[id] = d;
    else delete next[id];
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
    setDecisions(next);
  }, []);

  return { decisions, save };
}
