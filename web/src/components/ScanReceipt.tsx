"use client";

/* eslint-disable @next/next/no-img-element */
import {
  ArrowRight,
  Check,
  CircleAlert,
  CircleCheck,
  Download,
  Flag,
  ImageUp,
  Info,
  LoaderCircle,
  RotateCcw,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { check, SUMMARY_FIELDS, type Receipt } from "@/lib/consistency";
import { useDecisions, type Decision } from "@/lib/decisions";
import { CheckList, cloneReceipt, FIELD_LABEL, ReceiptFields, receiptsEqual } from "./ReceiptFields";
import { Button, Card, StatusText } from "./ui";

export type Sample = {
  id: number;
  image: string;
  pred: Receipt | null;
  flagged: boolean;
};

type Current =
  | { kind: "sample"; id: number; src: string }
  | { kind: "upload"; name: string; src: string };

type LiveState = "checking" | "on" | "off";
type QueueFilter = "review" | "all";
type Notice = {
  text: string;
  tone: "good" | "warn";
  prevDecision?: Decision | null;
  sampleId?: number;
};

const DEFAULT_SAMPLE_ID = 14;
const SAFE_SAMPLE_SRC = /^\/data\/receipts\/\d+\.webp$/;
const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/jpeg": "image/jpeg",
  "image/png": "image/png",
  "image/webp": "image/webp",
};

function safeImageSrc(src: string): string {
  if (SAFE_SAMPLE_SRC.test(src)) {
    return src;
  }
  if (src.startsWith("blob:")) {
    try {
      const parsed = new URL(src);
      if (parsed.protocol === "blob:") {
        return parsed.href;
      }
    } catch {
      return "";
    }
  }
  return "";
}

/** Only contact a live reader when an explicit upload endpoint is configured. */
function apiBase(): string | null {
  if (process.env.NEXT_PUBLIC_SUMPROOF_API) {
    return process.env.NEXT_PUBLIC_SUMPROOF_API.replace(/\/$/, "");
  }
  return null;
}

function toCsv(receipt: Receipt): string {
  const esc = (v: string | undefined) => `"${(v ?? "").replace(/"/g, '""')}"`;
  const lines = [["section", "name", "qty", "unit_price", "amount"].join(",")];
  for (const item of receipt.items ?? []) {
    lines.push(
      ["item", esc(item.name), esc(item.qty), esc(item.unit_price), esc(item.amount)].join(","),
    );
  }
  for (const field of SUMMARY_FIELDS) {
    if (receipt[field]) {
      lines.push(["summary", esc(FIELD_LABEL[field]), "", "", esc(receipt[field])].join(","));
    }
  }
  return lines.join("\n");
}

function firstItemLabel(sample: Sample): string {
  const first = sample.pred?.items?.[0]?.name?.trim();
  return first || "Untitled receipt";
}

function sampleState(
  sample: Sample,
  decision?: Decision,
): "approved" | "flagged" | "review" | "balanced" {
  if (decision) {
    return decision.status === "approved" ? "approved" : "flagged";
  }
  return sample.flagged ? "review" : "balanced";
}

export function ScanReceipt({ samples }: { samples: Sample[] }) {
  const params = useSearchParams();
  const { decisions, save } = useDecisions();
  const [live, setLive] = useState<LiveState>("off");
  const [queueFilter, setQueueFilter] = useState<QueueFilter>("review");
  const [current, setCurrent] = useState<Current | null>(null);
  const [reading, setReading] = useState<Receipt | null>(null);
  const [sessionBaseline, setSessionBaseline] = useState<Receipt | null>(null);
  const [scanOriginal, setScanOriginal] = useState<Receipt | null>(null);
  const [busy, setBusy] = useState(false);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [dragging, setDragging] = useState(false);
  const [zoom, setZoom] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const shownSample = useRef<number | null>(null);
  const hydratedSavedFor = useRef<number | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const uploadSeqRef = useRef(0);

  const revokeObjectUrl = useCallback(() => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
  }, []);

  useEffect(() => {
    return () => {
      uploadAbortRef.current?.abort();
      revokeObjectUrl();
    };
  }, [revokeObjectUrl]);

  const byId = useMemo(() => new Map(samples.map((s) => [s.id, s])), [samples]);

  // Flagged receipts first, followed by balanced samples.
  const orderedSamples = useMemo(() => {
    const needsReview = samples.filter((s) => s.flagged);
    const balanced = samples.filter((s) => !s.flagged);
    return [...needsReview, ...balanced];
  }, [samples]);

  const reviewCount = useMemo(() => {
    return samples.filter((s) => {
      const state = sampleState(s, decisions[s.id]);
      return state === "review" || state === "flagged";
    }).length;
  }, [samples, decisions]);

  const queueRows = useMemo(() => {
    if (queueFilter === "review") {
      return orderedSamples.filter((s) => {
        const state = sampleState(s, decisions[s.id]);
        const isCurrent = current?.kind === "sample" && s.id === current.id;
        return state === "review" || state === "flagged" || isCurrent;
      });
    }
    return orderedSamples;
  }, [orderedSamples, queueFilter, decisions, current]);

  useEffect(() => {
    const base = apiBase();
    if (!base) {
      setLive("off");
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 2500);
    setLive("checking");
    fetch(`${base}/health`, { signal: controller.signal })
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => setLive(data?.ok ? "on" : "off"))
      .catch(() => {
        if (!controller.signal.aborted) {
          setLive("off");
        }
      })
      .finally(() => window.clearTimeout(timer));
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, []);

  const openSample = useCallback(
    (id: number, syncUrl = true) => {
      const sample = byId.get(id);
      if (!sample) return;
      uploadAbortRef.current?.abort();
      uploadAbortRef.current = null;
      uploadSeqRef.current += 1;
      revokeObjectUrl();
      shownSample.current = id;
      const saved = decisions[id]?.edited;
      hydratedSavedFor.current = saved ? id : null;
      const startReceipt = cloneReceipt(saved ?? sample.pred);
      setBusy(false);
      setCurrent({ kind: "sample", id, src: `/data/${sample.image}` });
      setScanOriginal(cloneReceipt(sample.pred));
      setSessionBaseline(startReceipt);
      setReading(cloneReceipt(startReceipt));
      setError(null);
      setNotice(null);
      setSeconds(null);
      setZoom(false);
      if (syncUrl) {
        window.history.replaceState(null, "", `/?sample=${id}`);
      }
    },
    [byId, decisions, revokeObjectUrl],
  );

  // Open ?sample=N if specified, otherwise open the default working example immediately.
  useEffect(() => {
    const queryParam = params.get("sample");
    if (queryParam !== null && /^\d+$/.test(queryParam)) {
      const id = Number(queryParam);
      if (id !== shownSample.current) {
        openSample(id, false);
      }
      return;
    }
    if (shownSample.current === null && samples.length > 0) {
      const initial = byId.has(DEFAULT_SAMPLE_ID) ? DEFAULT_SAMPLE_ID : samples[0].id;
      openSample(initial, false);
    }
  }, [params, openSample, samples, byId]);

  // Hydrate saved browser edits once after initial mount when localStorage loads.
  const currentSampleId = current?.kind === "sample" ? current.id : null;
  const savedEdit = currentSampleId !== null ? decisions[currentSampleId]?.edited : undefined;

  useEffect(() => {
    if (currentSampleId === null || !savedEdit) return;
    if (hydratedSavedFor.current === currentSampleId) return;
    hydratedSavedFor.current = currentSampleId;
    const savedCopy = cloneReceipt(savedEdit);
    setSessionBaseline(savedCopy);
    setReading(cloneReceipt(savedCopy));
  }, [currentSampleId, savedEdit]);

  const upload = async (file: File) => {
    const base = apiBase();
    if (!base || live !== "on") return;
    const safeMime = ALLOWED_IMAGE_TYPES[file.type];
    if (!safeMime) {
      setError("Choose a JPG, PNG, or WebP receipt photo.");
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      setError("Photo must be 10 MB or smaller.");
      return;
    }
    uploadAbortRef.current?.abort();
    const controller = new AbortController();
    uploadAbortRef.current = controller;
    const seq = ++uploadSeqRef.current;

    revokeObjectUrl();
    shownSample.current = null;
    hydratedSavedFor.current = null;
    const buffer = await file.arrayBuffer();
    if (seq !== uploadSeqRef.current || controller.signal.aborted) {
      return;
    }
    const previewBlob = new Blob([buffer], { type: safeMime });
    const previewUrl = URL.createObjectURL(previewBlob);
    objectUrlRef.current = previewUrl;
    setCurrent({ kind: "upload", name: file.name, src: previewUrl });
    setReading(null);
    setError(null);
    setNotice(null);
    setBusy(true);
    setZoom(false);

    try {
      const body = new FormData();
      body.append("file", file);
      const res = await fetch(`${base}/read`, { method: "POST", body, signal: controller.signal });
      const json = await res.json().catch(() => ({}));
      if (seq !== uploadSeqRef.current) return;
      if (!res.ok) {
        throw new Error(json.detail || "Could not read this photo.");
      }
      const parsed = cloneReceipt(json.receipt);
      setScanOriginal(parsed);
      setSessionBaseline(cloneReceipt(parsed));
      setReading(cloneReceipt(parsed));
      setSeconds(json.seconds ?? null);
    } catch (err) {
      if (seq !== uploadSeqRef.current || controller.signal.aborted) {
        return;
      }
      const message =
        err instanceof Error && err.message !== "Failed to fetch"
          ? err.message
          : "The receipt reader stopped responding. Try uploading again.";
      setError(message);
    } finally {
      if (seq === uploadSeqRef.current) {
        setBusy(false);
      }
    }
  };

  const updateReading = useCallback((fn: (draft: Receipt) => void) => {
    setReading((prev) => {
      const next = cloneReceipt(prev);
      fn(next);
      return next;
    });
    setNotice(null);
  }, []);

  const checks = useMemo(() => (reading ? check(reading) : []), [reading]);
  const failedCount = useMemo(() => checks.filter((c) => !c.passed).length, [checks]);
  const hasUnsavedEdits = useMemo(
    () => !receiptsEqual(reading, sessionBaseline),
    [reading, sessionBaseline],
  );
  const differsFromScan = useMemo(
    () => !receiptsEqual(reading, scanOriginal),
    [reading, scanOriginal],
  );

  const nextToReview = useMemo(() => {
    return orderedSamples.find((s) => {
      if (current?.kind === "sample" && s.id === current.id) {
        return false;
      }
      const state = sampleState(s, decisions[s.id]);
      return state === "review";
    });
  }, [orderedSamples, decisions, current]);

  const downloadCsv = () => {
    if (!reading) return;
    const blob = new Blob([toCsv(reading)], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = current?.kind === "sample" ? `receipt-${current.id}.csv` : "receipt.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const recordDecision = (status: "approved" | "review") => {
    if (current?.kind !== "sample" || !reading) return;
    const previous = decisions[current.id] ?? null;
    const persisted = differsFromScan ? cloneReceipt(reading) : undefined;
    save(current.id, {
      status,
      edited: persisted,
      at: new Date().toISOString(),
    });
    setSessionBaseline(cloneReceipt(reading));
    setNotice({
      text: status === "approved" ? "Approved." : "Flagged for review.",
      tone: status === "approved" ? "good" : "warn",
      prevDecision: previous,
      sampleId: current.id,
    });
  };

  const undoDecision = () => {
    if (!notice || notice.sampleId === undefined) return;
    const prev = notice.prevDecision ?? null;
    save(notice.sampleId, prev);
    if (current?.kind === "sample" && current.id === notice.sampleId) {
      const restored = cloneReceipt(prev?.edited ?? scanOriginal);
      setSessionBaseline(restored);
      setReading(cloneReceipt(restored));
    }
    setNotice(null);
  };

  const resetToScan = () => {
    if (!scanOriginal) return;
    const restored = cloneReceipt(scanOriginal);
    setReading(restored);
    setSessionBaseline(cloneReceipt(restored));
    if (current?.kind === "sample" && decisions[current.id]) {
      save(current.id, {
        status: decisions[current.id].status,
        at: new Date().toISOString(),
      });
    }
    setNotice(null);
  };

  const canUpload = live === "on";
  const currentDecision = currentSampleId !== null ? decisions[currentSampleId] : undefined;

  return (
    <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[288px_minmax(0,1fr)]">
      {/* Left rail: upload box (only when live backend is enabled) + triage queue */}
      <aside className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-[76px]">
        {canUpload && (
          <div
            role="button"
            tabIndex={0}
            onClick={() => fileInput.current?.click()}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                fileInput.current?.click();
              }
            }}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              const file = e.dataTransfer.files[0];
              if (file) upload(file);
            }}
            className={`rounded-xl p-4 transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out)] cursor-pointer border-dashed ${
              dragging
                ? "border border-accent bg-accent-soft"
                : "glass-panel tactile hover:border-accent"
            }`}
          >
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent-soft text-accent">
                <ImageUp size={18} className="shrink-0" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-[14.5px] font-semibold text-ink">
                  Upload a receipt
                </p>
                <p className="mt-0.5 text-[12.5px] font-medium text-muted">
                  Drop JPG, PNG, or WebP (up to 10 MB) or browse.
                </p>
              </div>
            </div>
            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) upload(file);
                e.target.value = "";
              }}
            />
          </div>
        )}

        <section
          aria-label="Receipt queue"
          className="glass-panel overflow-hidden rounded-xl"
        >
          <div className="border-b border-line px-3.5 py-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[14.5px] font-semibold text-ink">
                Receipts
              </h2>
              <div
                role="radiogroup"
                aria-label="Queue filter"
                className="inline-flex rounded-md border border-line bg-sunken p-0.5 text-[12.5px]"
              >
                <button
                  type="button"
                  role="radio"
                  aria-checked={queueFilter === "review"}
                  onClick={() => setQueueFilter("review")}
                  className={`tactile tabular rounded px-2 py-1 transition-[transform,background-color,border-color,color] duration-150 ease-[var(--ease-out)] ${
                    queueFilter === "review"
                      ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                      : "font-medium text-muted hover:text-ink"
                  }`}
                >
                  Needs review ({reviewCount})
                </button>
                <button
                  type="button"
                  role="radio"
                  aria-checked={queueFilter === "all"}
                  onClick={() => setQueueFilter("all")}
                  className={`tactile rounded px-2 py-1 transition-[transform,background-color,border-color,color] duration-150 ease-[var(--ease-out)] ${
                    queueFilter === "all"
                      ? "bg-surface font-semibold text-ink shadow-[0_1px_2px_rgba(0,0,0,0.06)]"
                      : "font-medium text-muted hover:text-ink"
                  }`}
                >
                  All
                </button>
              </div>
            </div>
            {!canUpload && (
              <p className="mt-1 text-[12px] text-muted">
                100 sample receipts · pick any receipt to inspect or edit
              </p>
            )}
          </div>

          {/* Compact horizontal queue strip on phones/tablets */}
          <ul className="flex gap-2 overflow-x-auto px-3 py-2.5 lg:hidden">
            {queueRows.map((sample) => {
              const isSelected = current?.kind === "sample" && current.id === sample.id;
              const state = sampleState(sample, decisions[sample.id]);
              const isFlagged = state === "review" || state === "flagged";

              return (
                <li key={sample.id} className="shrink-0">
                  <button
                    type="button"
                    onClick={() => openSample(sample.id)}
                    aria-current={isSelected ? "true" : undefined}
                    className={`tactile flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out)] ${
                      isSelected
                        ? "border-accent bg-sunken font-semibold text-ink"
                        : "border-line bg-surface text-ink hover:border-line-strong"
                    }`}
                  >
                    <span className="tabular text-[13px]">#{sample.id}</span>
                    <span
                      className={`h-2 w-2 shrink-0 rounded-full ${
                        isFlagged
                          ? "bg-warn"
                          : state === "approved"
                            ? "bg-good"
                            : "bg-muted/40"
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                </li>
              );
            })}
          </ul>

          {/* Full vertical queue rail on desktop */}
          <ul className="hidden max-h-[calc(100vh-220px)] divide-y divide-line overflow-y-auto lg:block">
            {queueRows.map((sample) => {
              const isSelected = current?.kind === "sample" && current.id === sample.id;
              const state = sampleState(sample, decisions[sample.id]);
              const displayReceipt = decisions[sample.id]?.edited ?? sample.pred;
              const totalText = displayReceipt?.total || "—";
              const isFlagged = state === "review" || state === "flagged";

              return (
                <li key={sample.id}>
                  <button
                    type="button"
                    onClick={() => openSample(sample.id)}
                    aria-current={isSelected ? "true" : undefined}
                    className={`tactile flex w-full items-center gap-3 px-3.5 py-2.5 text-left transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out)] ${
                      isSelected
                        ? "border-l-[3px] border-l-accent bg-sunken/85 pl-[11px]"
                        : "hover:bg-sunken/50"
                    }`}
                  >
                    <img
                      src={`/data/${sample.image}`}
                      alt=""
                      width={32}
                      height={44}
                      loading="lazy"
                      className="h-11 w-8 shrink-0 rounded border border-line object-cover object-top"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-2">
                        <span
                          className={`tabular text-[13.5px] ${
                            isSelected ? "font-semibold text-ink" : "font-medium text-ink"
                          }`}
                        >
                          Receipt #{sample.id}
                        </span>
                        <span className="tabular text-[13px] font-medium text-ink">
                          {totalText}
                        </span>
                      </span>
                      <span className="mt-0.5 flex items-center justify-between gap-2">
                        <span className="truncate text-[12px] font-medium text-muted">
                          {firstItemLabel(sample)}
                        </span>
                        <span
                          className={`shrink-0 text-[11.5px] font-semibold ${
                            isFlagged
                              ? "text-warn"
                              : state === "approved"
                                ? "text-good"
                                : "text-muted"
                          }`}
                        >
                          {state === "review"
                            ? "Needs review"
                            : state === "flagged"
                              ? "Flagged"
                              : state === "approved"
                                ? "Approved"
                                : "Balanced"}
                        </span>
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>

          <div className="border-t border-line px-3.5 py-2.5">
            <Link
              href="/queue/"
              className="tactile tabular flex items-center justify-between text-[13.5px] font-medium text-accent transition-[transform,color] duration-150 ease-[var(--ease-out)] hover:underline"
            >
              <span>Open full inbox (100 receipts)</span>
              <ArrowRight size={14} className="shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </section>
      </aside>

      {/* Main working case */}
      <div className="min-w-0">
        {current && (
          <>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-4">
              <div className="flex min-w-0 flex-wrap items-baseline gap-3">
                <h1 className="ts-title tabular text-[26px] text-ink sm:text-[30px]">
                  {current.kind === "sample"
                    ? `Receipt #${current.id}`
                    : current.name}
                </h1>
                {currentDecision && (
                  <StatusText
                    tone={currentDecision.status === "approved" ? "good" : "warn"}
                  >
                    {currentDecision.status === "approved"
                      ? "Approved"
                      : "Flagged"}
                  </StatusText>
                )}
              </div>

              {nextToReview && (
                <Button
                  onClick={() => openSample(nextToReview.id)}
                  className="tabular"
                >
                  Next needing review (#{nextToReview.id})
                  <ArrowRight size={15} className="shrink-0" aria-hidden="true" />
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
              <Card title="Receipt photo">
                <div className="relative overflow-hidden rounded-lg border border-line bg-sunken">
                  <button
                    type="button"
                    onClick={() => setZoom((z) => !z)}
                    aria-pressed={zoom}
                    className="glass-chrome tactile absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-[13px] font-semibold text-ink transition-[transform,background-color,border-color] duration-150 ease-[var(--ease-out)] hover:border-line-strong"
                  >
                    {zoom ? (
                      <ZoomOut size={14} className="shrink-0" aria-hidden="true" />
                    ) : (
                      <ZoomIn size={14} className="shrink-0" aria-hidden="true" />
                    )}
                    <span>{zoom ? "Fit" : "Zoom"}</span>
                  </button>
                  <div
                    className={`h-[480px] sm:h-[580px] xl:h-[620px] ${
                      zoom
                        ? "overflow-auto"
                        : "flex items-center justify-center overflow-hidden p-2"
                    }`}
                  >
                    <img
                      src={safeImageSrc(current.src)}
                      alt={
                        current.kind === "sample"
                          ? `Sample receipt ${current.id}`
                          : `Uploaded receipt ${current.name}`
                      }
                      className={
                        zoom
                          ? "block w-[165%] max-w-none"
                          : "max-h-full max-w-full object-contain"
                      }
                    />
                  </div>
                </div>
              </Card>

              <div className="flex min-w-0 flex-col gap-5">
                {busy ? (
                  <Card>
                    <div className="flex items-center gap-3 py-6">
                      <LoaderCircle
                        size={22}
                        className="shrink-0 animate-spin text-accent"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-[15.5px] font-semibold text-ink">
                          Reading receipt…
                        </p>
                        <p className="text-[13.5px] text-muted">
                          Extracting line items and totals from the photo.
                        </p>
                      </div>
                    </div>
                  </Card>
                ) : error ? (
                  <Card>
                    <div className="flex items-start gap-3">
                      <CircleAlert
                        size={22}
                        className="mt-0.5 shrink-0 text-warn"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-[15.5px] font-semibold text-ink">
                          Could not read this photo
                        </p>
                        <p className="mt-0.5 text-[13.5px] text-muted">{error}</p>
                      </div>
                    </div>
                  </Card>
                ) : (
                  reading && (
                    <>
                      <Card
                        title="Arithmetic checks"
                        action={
                          checks.length === 0 ? (
                            <StatusText tone="neutral">No rule applies</StatusText>
                          ) : failedCount === 0 ? (
                            <StatusText tone="good">Balanced</StatusText>
                          ) : (
                            <StatusText tone="warn" className="tabular">
                              Needs review ({failedCount === 1 ? "1 mismatch" : `${failedCount} mismatches`})
                            </StatusText>
                          )
                        }
                      >
                        {checks.length === 0 ? (
                          <div className="flex items-start gap-2.5 text-[13.5px] text-muted">
                            <Info size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                            <span>
                              This receipt does not print enough totals to cross-check automatically. Verify amounts against the photo.
                            </span>
                          </div>
                        ) : (
                          <>
                            <div className="mb-3 flex items-start gap-2.5">
                              {failedCount === 0 ? (
                                <CircleCheck
                                  size={19}
                                  className="mt-0.5 shrink-0 text-good"
                                  aria-hidden="true"
                                />
                              ) : (
                                <CircleAlert
                                  size={19}
                                  className="mt-0.5 shrink-0 text-warn"
                                  aria-hidden="true"
                                />
                              )}
                              <p className="text-[14px] text-ink">
                                {failedCount === 0
                                  ? "Line items, subtotal, tax, and payment amounts agree. Edits recalculate live."
                                  : "A printed amount does not balance. Compare the highlighted row with the photo and correct the field below."}
                              </p>
                            </div>
                            <CheckList checks={checks} />
                          </>
                        )}
                      </Card>

                      <Card
                        title="Extracted fields"
                        action={
                          hasUnsavedEdits ? (
                            <button
                              type="button"
                              onClick={() => setReading(cloneReceipt(sessionBaseline))}
                              className="tactile inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-accent transition-[transform,background-color] duration-150 ease-[var(--ease-out)] hover:bg-accent-soft"
                            >
                              <RotateCcw size={14} className="shrink-0" aria-hidden="true" />
                              <span>Undo edits</span>
                            </button>
                          ) : differsFromScan ? (
                            <button
                              type="button"
                              onClick={resetToScan}
                              className="tactile inline-flex items-center gap-1.5 rounded-md px-2 py-1 text-[13px] font-medium text-muted transition-[transform,background-color,color] duration-150 ease-[var(--ease-out)] hover:bg-sunken hover:text-ink"
                            >
                              <RotateCcw size={14} className="shrink-0" aria-hidden="true" />
                              <span>Reset to original scan</span>
                            </button>
                          ) : null
                        }
                      >
                        <ReceiptFields value={reading} update={updateReading} />
                      </Card>

                      <div className="flex flex-wrap items-center gap-3">
                        {current.kind === "sample" ? (
                          <>
                            <Button
                              tone="primary"
                              onClick={() => recordDecision("approved")}
                            >
                              <Check size={16} className="shrink-0" aria-hidden="true" />
                              Approve receipt
                            </Button>
                            <Button
                              tone={failedCount > 0 ? "warn" : "secondary"}
                              onClick={() => recordDecision("review")}
                            >
                              <Flag size={15} className="shrink-0" aria-hidden="true" />
                              Flag for review
                            </Button>
                            <Button onClick={downloadCsv}>
                              <Download size={15} className="shrink-0" aria-hidden="true" />
                              Export CSV
                            </Button>
                          </>
                        ) : (
                          <Button tone="primary" onClick={downloadCsv}>
                            <Download size={16} className="shrink-0" aria-hidden="true" />
                            Export CSV
                          </Button>
                        )}

                        {notice && (
                          <span
                            role="status"
                            aria-live="polite"
                            className={`inline-flex items-center gap-2.5 rounded-lg border px-3 py-1.5 text-[13.5px] font-medium ${
                              notice.tone === "warn"
                                ? "border-warn-line bg-warn-soft text-warn"
                                : "border-good-line bg-good-soft text-good"
                            }`}
                          >
                            <span>{notice.text}</span>
                            <button
                              type="button"
                              onClick={undoDecision}
                              className="tactile rounded px-1 py-0.5 font-semibold text-ink underline underline-offset-2 transition-[transform,color] duration-150 ease-[var(--ease-out)] hover:text-accent"
                            >
                              Undo
                            </button>
                          </span>
                        )}
                      </div>

                      <p className="tabular text-[12.5px] text-muted">
                        {current.kind === "sample"
                          ? "Sample receipt showing saved extraction output. Edits and approvals stay in this browser."
                          : seconds !== null
                            ? `Extracted in ${seconds} s.`
                            : ""}{" "}
                        Always check names and figures against the receipt photo before exporting.
                      </p>
                    </>
                  )
                )}
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
