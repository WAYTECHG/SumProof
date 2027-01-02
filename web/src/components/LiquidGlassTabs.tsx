"use client";

import { useEffect, useId, useRef, useState } from "react";

export type GlassTabItem = {
  id: string;
  label: string;
  badge?: number | string;
};

type LiquidGlassTabsProps = {
  items: GlassTabItem[];
  activeId: string;
  onTabChange: (id: string) => void;
  ariaLabel: string;
  tone?: "dock" | "subtle";
  className?: string;
};

// Critically damped spring: stiffness 480, damping 36, mass 0.75
const SPRING_STIFFNESS = 480;
const SPRING_DAMPING = 36;
const SPRING_MASS = 0.75;
const SUB_STEP_DT = 0.004;

function prefersReducedMotion(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export function LiquidGlassTabs({
  items,
  activeId,
  onTabChange,
  ariaLabel,
  tone = "dock",
  className = "",
}: LiquidGlassTabsProps) {
  const baseId = useId();
  const trackRef = useRef<HTMLDivElement>(null);
  const outerLensRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const activeIdRef = useRef(activeId);
  const pendingIdRef = useRef<string | null>(null);
  const itemsRef = useRef(items);
  activeIdRef.current = activeId;
  itemsRef.current = items;
  if (pendingIdRef.current === activeId) {
    pendingIdRef.current = null;
  }

  const [pressed, setPressed] = useState(false);
  const [ready, setReady] = useState(false);

  const springRef = useRef({
    x: 0,
    w: 0,
    vx: 0,
    vw: 0,
    tx: 0,
    tw: 0,
    initialized: false,
    rafId: 0,
    lastTime: 0,
  });

  const dragRef = useRef({
    active: false,
    pointerId: -1,
    startX: 0,
    scrubbing: false,
  });

  const measureTarget = (id: string): { x: number; w: number } | null => {
    const track = trackRef.current;
    const btn = tabRefs.current.get(id);
    if (!track || !btn) return null;
    return {
      x: btn.offsetLeft,
      w: btn.offsetWidth,
    };
  };

  const applyTransform = (x: number, w: number) => {
    const el = outerLensRef.current;
    if (!el) return;
    el.style.transform = `translate3d(${x.toFixed(2)}px, 0, 0)`;
    el.style.width = `${w.toFixed(2)}px`;
  };

  const runSpringTo = (targetX: number, targetW: number, instant = false) => {
    const state = springRef.current;
    state.tx = targetX;
    state.tw = targetW;

    if (instant || !state.initialized || prefersReducedMotion()) {
      if (state.rafId) {
        cancelAnimationFrame(state.rafId);
        state.rafId = 0;
      }
      state.x = targetX;
      state.w = targetW;
      state.vx = 0;
      state.vw = 0;
      state.initialized = true;
      applyTransform(state.x, state.w);
      setReady(true);
      return;
    }

    if (state.rafId) {
      return;
    }

    state.lastTime = 0;

    const step = (now: number) => {
      const rawDt = state.lastTime === 0 ? 1 / 60 : (now - state.lastTime) / 1000;
      let remaining = Math.min(Math.max(rawDt, 1 / 120), 0.032);
      state.lastTime = now;

      // Sub-stepped integration keeps spring trajectory exact even if a frame stalls.
      while (remaining > 0) {
        const dt = Math.min(remaining, SUB_STEP_DT);
        const fx = -SPRING_STIFFNESS * (state.x - state.tx) - SPRING_DAMPING * state.vx;
        const fw = -SPRING_STIFFNESS * (state.w - state.tw) - SPRING_DAMPING * state.vw;

        state.vx += (fx / SPRING_MASS) * dt;
        state.vw += (fw / SPRING_MASS) * dt;
        state.x += state.vx * dt;
        state.w += state.vw * dt;
        remaining -= dt;
      }

      applyTransform(state.x, state.w);

      const settled =
        Math.abs(state.x - state.tx) < 0.12 &&
        Math.abs(state.w - state.tw) < 0.12 &&
        Math.abs(state.vx) < 0.35 &&
        Math.abs(state.vw) < 0.35;

      if (settled) {
        state.x = state.tx;
        state.w = state.tw;
        state.vx = 0;
        state.vw = 0;
        applyTransform(state.x, state.w);
        state.rafId = 0;
        return;
      }

      state.rafId = requestAnimationFrame(step);
    };

    state.rafId = requestAnimationFrame(step);
  };

  const selectTabImmediate = (nextId: string) => {
    const currentId = pendingIdRef.current ?? activeIdRef.current;
    if (nextId === currentId) return;
    pendingIdRef.current = nextId;
    const target = measureTarget(nextId);
    if (target) {
      runSpringTo(target.x, target.w);
    }
    onTabChange(nextId);
  };

  const itemKey = items.map((i) => `${i.id}:${i.badge ?? ""}`).join("|");
  useEffect(() => {
    const targetId = pendingIdRef.current ?? activeId;
    const target = measureTarget(targetId);
    if (!target) return;
    runSpringTo(target.x, target.w);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, itemKey]);

  // Mount-only ResizeObserver: only snaps if the pill container genuinely resizes.
  useEffect(() => {
    const track = trackRef.current;
    const spring = springRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    let lastTrackWidth = track.offsetWidth;

    const observer = new ResizeObserver(() => {
      const nextTrackWidth = track.offsetWidth;
      if (nextTrackWidth === lastTrackWidth) return;
      lastTrackWidth = nextTrackWidth;
      const targetId = pendingIdRef.current ?? activeIdRef.current;
      const target = measureTarget(targetId);
      if (!target) return;
      runSpringTo(target.x, target.w, true);
    });

    observer.observe(track);
    return () => {
      observer.disconnect();
      if (spring.rafId) {
        cancelAnimationFrame(spring.rafId);
        spring.rafId = 0;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tabAtClientX = (clientX: number): string | null => {
    const list = itemsRef.current;
    if (list.length === 0) return null;
    let closestId = list[0].id;
    let closestDist = Infinity;

    for (const item of list) {
      const btn = tabRefs.current.get(item.id);
      if (!btn) continue;
      const rect = btn.getBoundingClientRect();
      if (clientX >= rect.left && clientX <= rect.right) {
        return item.id;
      }
      const center = (rect.left + rect.right) / 2;
      const dist = Math.abs(clientX - center);
      if (dist < closestDist) {
        closestDist = dist;
        closestId = item.id;
      }
    }
    return closestId;
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    dragRef.current = {
      active: true,
      pointerId: event.pointerId,
      startX: event.clientX,
      scrubbing: false,
    };
    setPressed(true);
    const hitId = tabAtClientX(event.clientX);
    if (hitId) {
      selectTabImmediate(hitId);
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    if (!drag.scrubbing && Math.abs(event.clientX - drag.startX) >= 14) {
      drag.scrubbing = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    if (drag.scrubbing) {
      const track = trackRef.current;
      const hitId = tabAtClientX(event.clientX);
      if (hitId) {
        selectTabImmediate(hitId);
      }
      if (track && hitId) {
        const target = measureTarget(hitId);
        if (target) {
          const trackRect = track.getBoundingClientRect();
          const minX = 4;
          const maxX = Math.max(minX, track.offsetWidth - target.w - 4);
          const rawX = event.clientX - trackRect.left - target.w / 2;
          const clampedX = Math.min(maxX, Math.max(minX, rawX));
          const blendedX = target.x * 0.65 + clampedX * 0.35;
          runSpringTo(blendedX, target.w);
        }
      }
    }
  };

  const endPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.active || drag.pointerId !== event.pointerId) return;
    const wasScrubbing = drag.scrubbing;
    if (wasScrubbing && event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    dragRef.current = { active: false, pointerId: -1, startX: 0, scrubbing: false };
    setPressed(false);
    // Only need to re-settle if scrubbing deflected the lens off the slot center.
    if (wasScrubbing) {
      const targetId = pendingIdRef.current ?? activeIdRef.current;
      const target = measureTarget(targetId);
      if (target) {
        runSpringTo(target.x, target.w);
      }
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const currentId = pendingIdRef.current ?? activeId;
    const currentIndex = items.findIndex((item) => item.id === currentId);
    if (currentIndex < 0) return;

    let nextIndex = currentIndex;
    if (event.key === "ArrowRight") {
      nextIndex = (currentIndex + 1) % items.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (currentIndex - 1 + items.length) % items.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = items.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    const nextItem = items[nextIndex];
    selectTabImmediate(nextItem.id);
    tabRefs.current.get(nextItem.id)?.focus();
  };

  const shellClass =
    tone === "dock"
      ? "liquid-dock-shell rounded-full p-1"
      : "liquid-subtle-shell rounded-full p-1";

  const lensClass =
    tone === "dock"
      ? "liquid-dock-lens"
      : "liquid-subtle-lens";

  return (
    <div
      ref={trackRef}
      role="tablist"
      aria-label={ariaLabel}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onKeyDown={handleKeyDown}
      className={`relative inline-flex select-none items-center touch-pan-y ${shellClass} ${className}`}
    >
      {/* Outer rAF spring positioner (zero CSS transition on transform/width) */}
      <div
        ref={outerLensRef}
        aria-hidden="true"
        className={`pointer-events-none absolute top-1 bottom-1 left-0 z-0 will-change-transform ${
          ready ? "opacity-100" : "opacity-0"
        }`}
      >
        {/* Inner optical lens (press/scrub scale + optical lift) */}
        <div
          data-pressed={pressed ? "true" : "false"}
          className={`h-full w-full rounded-full ${lensClass}`}
        />
      </div>

      {items.map((item) => {
        const isActive = item.id === activeId;
        return (
          <button
            key={item.id}
            id={`${baseId}-${item.id}`}
            ref={(node) => {
              if (node) {
                tabRefs.current.set(item.id, node);
              } else {
                tabRefs.current.delete(item.id);
              }
            }}
            type="button"
            role="tab"
            aria-selected={isActive}
            tabIndex={isActive ? 0 : -1}
            onClick={(e) => {
              // Mouse/touch already switched on pointerdown; handle keyboard/assistive click only.
              if (e.detail === 0) {
                selectTabImmediate(item.id);
              }
            }}
            className={`relative z-10 inline-flex min-h-[40px] cursor-pointer items-center justify-center gap-1.5 rounded-full px-3 text-[14px] tracking-[-0.01em] transition-colors duration-150 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent-link)] sm:px-4 sm:text-[14.5px] ${
              isActive
                ? "font-semibold text-ink"
                : "font-medium text-muted hover:text-ink"
            }`}
          >
            <span
              data-label={item.label}
              className="inline-flex flex-col items-center after:block after:h-0 after:overflow-hidden after:invisible after:font-semibold after:content-[attr(data-label)]"
            >
              {item.label}
            </span>
            {item.badge !== undefined && (
              <span
                className={`tabular rounded-full px-1.5 py-0.5 text-[11.5px] leading-none font-semibold ${
                  isActive
                    ? "bg-accent-soft text-accent"
                    : "bg-sunken/80 text-muted"
                }`}
              >
                {item.badge}
              </span>
            )}
          </button>
        );
      })}
    </div>
  );
}
