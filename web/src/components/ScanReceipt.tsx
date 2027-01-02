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
import { KineticHeading } from "./KineticHeading";
import { LiquidGlassTabs } from "./LiquidGlassTabs";
import { ProgressiveImage } from "./ProgressiveImage";
import {
  CheckList,
  cloneReceipt,
  FIELD_LABEL,
  ReceiptFields,
  receiptsEqual,
} from "./ReceiptFields";
import { Button, Card, formatReceiptCode, StatusText } from "./ui";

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
type SaveFeedback = { action: "approved" | "review"; phase: "saving" | "saved" } | null;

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
  const [saveFeedback, setSaveFeedback] = useState<SaveFeedback>(null);
  const [dragging, setDragging] = useState(false);
  const [zoom, setZoom] = useState(false);

  const fileInput = useRef<HTMLInputElement>(null);
  const shownSample = useRef<number | null>(null);
  const hydratedSavedFor = useRef<number | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const uploadAbortRef = useRef<AbortController | null>(null);
  const uploadSeqRef = useRef(0);
  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);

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
      if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);
    };
  }, [revokeObjectUrl]);

  const byId = useMemo(() => new Map(samples.map((s) => [s.id, s])), [samples]);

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
      setSaveFeedback(null);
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
      const res = await fetch(`${base}/read`, {
        method: "POST",
        body,
        signal: controller.signal,
      });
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
    setSaveFeedback(null);
  }, []);

  const checks = useMemo(() => (reading ? check(reading) : []), [reading]);
  const failedCount = useMemo(() => checks.filter((c) => !c.passed).length, [checks]);
  const passedCount = checks.length - failedCount;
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
    link.download =
      current?.kind === "sample" ? `${formatReceiptCode(current.id)}.csv` : "receipt.csv";
    link.click();
    URL.revokeObjectURL(url);
  };

  const recordDecision = (status: "approved" | "review") => {
    if (current?.kind !== "sample" || !reading) return;
    const previous = decisions[current.id] ?? null;
    const persisted = differsFromScan ? cloneReceipt(reading) : undefined;
    const sampleId = current.id;

    setSaveFeedback({ action: status, phase: "saving" });
    save(sampleId, {
      status,
      edited: persisted,
      at: new Date().toISOString(),
    });
    setSessionBaseline(cloneReceipt(reading));

    if (saveTimerRef.current !== null) window.clearTimeout(saveTimerRef.current);
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current);

    saveTimerRef.current = window.setTimeout(() => {
      setSaveFeedback({ action: status, phase: "saved" });
      saveTimerRef.current = window.setTimeout(() => setSaveFeedback(null), 1600);
    }, 180);

    setNotice({
      text:
        status === "approved"
          ? `${formatReceiptCode(sampleId)} approved`
          : `${formatReceiptCode(sampleId)} flagged for review`,
      tone: status === "approved" ? "good" : "warn",
      prevDecision: previous,
      sampleId,
    });
    toastTimerRef.current = window.setTimeout(() => setNotice(null), 5500);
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
    setSaveFeedback(null);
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

  const filterTabs = useMemo(
    () => [
      { id: "review", label: "Needs review", badge: reviewCount },
      { id: "all", label: "All", badge: samples.length },
    ],
    [reviewCount, samples.length],
  );

  return (
    <div className="flex flex-col gap-5">
      <KineticHeading
        text="Receipt Verification"
        subtitle="Inspect receipt photos, verify arithmetic live, and export balanced rows."
      />

      {/* Horizontal side-scroll Bento receipt strip (no left sidebar) */}
      <section aria-label="Receipt strip" className="bento-card p-4 sm:p-5">
        <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <LiquidGlassTabs
              items={filterTabs}
              activeId={queueFilter}
              onTabChange={(id) => setQueueFilter(id as QueueFilter)}
              ariaLabel="Filter sample strip"
              tone="subtle"
            />
            {canUpload && (
              <button
                type="button"
                onClick={() => fileInput.current?.click()}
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
                className={`tactile inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-full border border-dashed px-4 text-[13.5px] font-semibold ${
                  dragging
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-line-strong bg-surface/80 text-ink hover:border-accent hover:text-accent"
                }`}
              >
                <ImageUp size={15} className="shrink-0" aria-hidden="true" />
                <span>Upload photo</span>
              </button>
            )}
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

          <div className="flex items-center gap-3">
            {nextToReview && (
              <Button
                onClick={() => openSample(nextToReview.id)}
                className="tabular"
              >
                <span>Next mismatch ({formatReceiptCode(nextToReview.id)})</span>
                <ArrowRight size={14} className="shrink-0" aria-hidden="true" />
              </Button>
            )}
            <Link
              href="/queue/"
              className="tactile hidden items-center gap-1 text-[13.5px] font-semibold text-accent hover:underline sm:inline-flex"
            >
              <span>Full inbox</span>
              <ArrowRight size={14} className="shrink-0" aria-hidden="true" />
            </Link>
          </div>
        </div>

        <ul className="scroll-fade-right flex gap-2.5 overflow-x-auto pb-1.5 pr-10">
          {queueRows.map((sample) => {
            const isSelected = current?.kind === "sample" && current.id === sample.id;
            const state = sampleState(sample, decisions[sample.id]);
            const displayReceipt = decisions[sample.id]?.edited ?? sample.pred;
            const totalText = displayReceipt?.total || "—";
            const isFlagged = state === "review" || state === "flagged";

            return (
              <li key={sample.id} className="shrink-0">
                <button
                  type="button"
                  onClick={() => openSample(sample.id)}
                  aria-current={isSelected ? "true" : undefined}
                  className={`tactile flex w-[212px] cursor-pointer items-center gap-3 rounded-2xl border p-2.5 text-left ${
                    isSelected
                      ? "border-accent bg-accent-soft/85 shadow-[0_4px_14px_rgba(29,78,216,0.12)]"
                      : "border-line bg-surface/85 hover:border-line-strong hover:bg-surface"
                  }`}
                >
                  <img
                    src={`/data/${sample.image}`}
                    alt=""
                    width={34}
                    height={46}
                    loading="lazy"
                    decoding="async"
                    className="h-11 w-8 shrink-0 rounded-lg border border-line object-cover object-top"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-1.5">
                      <span className="tabular font-mono text-[12px] font-semibold text-ink">
                        {formatReceiptCode(sample.id)}
                      </span>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          isFlagged
                            ? "bg-warn"
                            : state === "approved"
                              ? "bg-good"
                              : "bg-good/65"
                        }`}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-muted">
                      {firstItemLabel(sample)}
                    </span>
                    <span className="tabular mt-0.5 block text-[12.5px] font-semibold text-ink">
                      {totalText}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      {/* 12-column asymmetric Bento workspace */}
      {current && (
        <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-12">
          {/* 5 cols: Photo inspection card */}
          <Card
            className="lg:col-span-5"
            title={
              <span className="inline-flex items-center gap-2.5">
                <span className="tabular font-mono text-[14.5px] font-semibold text-ink">
                  {current.kind === "sample"
                    ? formatReceiptCode(current.id)
                    : current.name}
                </span>
                {currentDecision && (
                  <StatusText
                    tone={currentDecision.status === "approved" ? "good" : "warn"}
                  >
                    {currentDecision.status === "approved" ? "Approved" : "Flagged"}
                  </StatusText>
                )}
              </span>
            }
            action={
              <button
                type="button"
                onClick={() => setZoom((z) => !z)}
                aria-pressed={zoom}
                className="tactile inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-line bg-surface/90 px-3 text-[12.5px] font-semibold text-ink hover:border-line-strong"
              >
                {zoom ? (
                  <ZoomOut size={13} className="shrink-0" aria-hidden="true" />
                ) : (
                  <ZoomIn size={13} className="shrink-0" aria-hidden="true" />
                )}
                <span>{zoom ? "Fit" : "Zoom"}</span>
              </button>
            }
          >
            <div className="overflow-hidden rounded-2xl border border-line bg-sunken/70">
              <div
                className={`h-[440px] sm:h-[560px] lg:h-[620px] ${
                  zoom
                    ? "overflow-auto"
                    : "flex items-center justify-center overflow-hidden p-3"
                }`}
              >
                <ProgressiveImage
                  src={safeImageSrc(current.src)}
                  alt={
                    current.kind === "sample"
                      ? `Receipt ${formatReceiptCode(current.id)}`
                      : `Uploaded receipt ${current.name}`
                  }
                  className={
                    zoom
                      ? "block w-[165%] max-w-none"
                      : "max-h-full max-w-full rounded-lg object-contain"
                  }
                />
              </div>
            </div>
          </Card>

          {/* 7 cols: Arithmetic checks + Extracted fields */}
          <div className="flex min-w-0 flex-col gap-5 lg:col-span-7">
            {busy ? (
              <Card>
                <div className="flex items-center gap-3 py-8">
                  <LoaderCircle
                    size={22}
                    className="shrink-0 animate-spin text-accent"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-[15px] font-semibold text-ink">
                      Reading receipt…
                    </p>
                    <p className="text-[13.5px] text-muted">
                      Extracting line items and checking totals.
                    </p>
                  </div>
                </div>
              </Card>
            ) : error ? (
              <Card>
                <div className="flex items-start gap-3">
                  <CircleAlert
                    size={20}
                    className="mt-0.5 shrink-0 text-warn"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="text-[15px] font-semibold text-ink">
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
                          Needs review (
                          {failedCount === 1
                            ? "1 mismatch"
                            : `${failedCount} mismatches`}
                          )
                        </StatusText>
                      )
                    }
                  >
                    {checks.length === 0 ? (
                      <div className="flex items-start gap-2.5 text-[13.5px] text-muted">
                        <Info
                          size={17}
                          className="mt-0.5 shrink-0"
                          aria-hidden="true"
                        />
                        <span>
                          Not enough printed totals to cross-check automatically. Verify amounts against the photo.
                        </span>
                      </div>
                    ) : (
                      <>
                        {/* Segmented proportion bar */}
                        <div className="mb-3.5 flex h-2 w-full overflow-hidden rounded-full bg-sunken">
                          {passedCount > 0 && (
                            <div
                              style={{
                                width: `${(passedCount / checks.length) * 100}%`,
                              }}
                              className="bg-good transition-[width] duration-300 ease-[var(--ease-out)]"
                            />
                          )}
                          {failedCount > 0 && (
                            <div
                              style={{
                                width: `${(failedCount / checks.length) * 100}%`,
                              }}
                              className="bg-warn transition-[width] duration-300 ease-[var(--ease-out)]"
                            />
                          )}
                        </div>

                        <div className="mb-3 flex items-start gap-2.5">
                          {failedCount === 0 ? (
                            <CircleCheck
                              size={18}
                              className="mt-0.5 shrink-0 text-good"
                              aria-hidden="true"
                            />
                          ) : (
                            <CircleAlert
                              size={18}
                              className="mt-0.5 shrink-0 text-warn"
                              aria-hidden="true"
                            />
                          )}
                          <p className="text-[13.5px] text-ink">
                            {failedCount === 0
                              ? "Line items, subtotal, tax, and payment amounts agree."
                              : "A printed amount does not balance. Edit the highlighted value below to recalculate live."}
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
                          className="tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-semibold text-accent hover:bg-accent-soft"
                        >
                          <RotateCcw size={13} className="shrink-0" aria-hidden="true" />
                          <span>Undo edits</span>
                        </button>
                      ) : differsFromScan ? (
                        <button
                          type="button"
                          onClick={resetToScan}
                          className="tactile inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-2.5 py-1 text-[13px] font-medium text-muted hover:bg-sunken hover:text-ink"
                        >
                          <RotateCcw size={13} className="shrink-0" aria-hidden="true" />
                          <span>Reset scan</span>
                        </button>
                      ) : seconds !== null ? (
                        <span className="tabular text-[12.5px] text-muted">
                          {seconds} s
                        </span>
                      ) : null
                    }
                  >
                    <ReceiptFields value={reading} update={updateReading} />

                    <div className="mt-5 flex flex-wrap items-center gap-2.5 border-t border-line pt-4">
                      {current.kind === "sample" ? (
                        <>
                          <Button
                            tone="primary"
                            onClick={() => recordDecision("approved")}
                          >
                            {saveFeedback?.action === "approved" &&
                            saveFeedback.phase === "saving" ? (
                              <>
                                <LoaderCircle
                                  size={15}
                                  className="shrink-0 animate-spin"
                                  aria-hidden="true"
                                />
                                <span>Saving…</span>
                              </>
                            ) : saveFeedback?.action === "approved" &&
                              saveFeedback.phase === "saved" ? (
                              <>
                                <Check size={15} className="shrink-0" aria-hidden="true" />
                                <span>Saved</span>
                              </>
                            ) : (
                              <>
                                <Check size={15} className="shrink-0" aria-hidden="true" />
                                <span>Approve receipt</span>
                              </>
                            )}
                          </Button>

                          <Button
                            tone={failedCount > 0 ? "warn" : "secondary"}
                            onClick={() => recordDecision("review")}
                          >
                            {saveFeedback?.action === "review" &&
                            saveFeedback.phase === "saving" ? (
                              <>
                                <LoaderCircle
                                  size={14}
                                  className="shrink-0 animate-spin"
                                  aria-hidden="true"
                                />
                                <span>Saving…</span>
                              </>
                            ) : saveFeedback?.action === "review" &&
                              saveFeedback.phase === "saved" ? (
                              <>
                                <Check size={14} className="shrink-0" aria-hidden="true" />
                                <span>Saved</span>
                              </>
                            ) : (
                              <>
                                <Flag size={14} className="shrink-0" aria-hidden="true" />
                                <span>Flag for review</span>
                              </>
                            )}
                          </Button>

                          <Button onClick={downloadCsv} className="ml-auto">
                            <Download size={14} className="shrink-0" aria-hidden="true" />
                            <span>Export CSV</span>
                          </Button>
                        </>
                      ) : (
                        <Button tone="primary" onClick={downloadCsv}>
                          <Download size={15} className="shrink-0" aria-hidden="true" />
                          <span>Export CSV</span>
                        </Button>
                      )}
                    </div>
                  </Card>
                </>
              )
            )}
          </div>
        </div>
      )}

      {/* Floating Undo Toast */}
      {notice && (
        <div
          role="status"
          aria-live="polite"
          className="glass-toast fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 items-center gap-3 rounded-full px-4 py-2.5 text-[13.5px] font-medium text-ink"
        >
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              notice.tone === "warn" ? "bg-warn" : "bg-good"
            }`}
            aria-hidden="true"
          />
          <span>{notice.text}</span>
          <button
            type="button"
            onClick={undoDecision}
            className="tactile cursor-pointer rounded-full bg-accent-soft px-2.5 py-0.5 text-[12.5px] font-semibold text-accent hover:bg-accent-fill hover:text-white"
          >
            Undo
          </button>
        </div>
      )}
    </div>
  );
}
