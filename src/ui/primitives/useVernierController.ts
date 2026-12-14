import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent } from 'react';
import { damp } from '../../core/damp';
import { drawVernierCanvas, getVernierGeometry, type VernierVariant } from './vernierCanvas';

const VERNIER_LAMBDA = 14;
const SETTLE_THRESHOLD = 0.015;
const INERTIA_SECONDS = 0.16;
const INERTIA_MIN_VELOCITY = 120;
const INERTIA_MAX_MAJOR_STEPS = 3;

export interface VernierConfig {
  value: number;
  min: number;
  max: number;
  step: number;
  majorInterval: number;
  tickSpacingPx: number | undefined;
  height: number;
  variant: VernierVariant;
  width: number;
  onChange: (value: number) => void;
  onCommit?: ((value: number) => void) | undefined;
}

interface VernierMotionState {
  currentVal: number;
  targetVal: number;
  dragging: boolean;
  gliding: boolean;
  pendingCommit: boolean;
  startX: number;
  startVal: number;
  lastEmitted: number;
  lastFrameTime: number;
  lastPointerX: number;
  lastPointerTime: number;
  velocityX: number;
}

function clampNumber(val: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, val));
}

export function snapToStep(val: number, min: number, max: number, step: number): number {
  const stepped = min + Math.round((val - min) / step) * step;
  const clamped = clampNumber(stepped, min, max);
  return Math.round(clamped * 1000) / 1000;
}

function applyMagneticMajorSnap(
  rawVal: number,
  min: number,
  max: number,
  step: number,
  majorInterval: number,
): number {
  const majorStep = step * majorInterval;
  const anchor = min < 0 && max > 0 ? 0 : min;
  const nearestMajor = clampNumber(
    anchor + Math.round((rawVal - anchor) / majorStep) * majorStep,
    min,
    max,
  );
  const distance = Math.abs(rawVal - nearestMajor);
  if (distance < step * 0.35) {
    return rawVal + (nearestMajor - rawVal) * 0.4;
  }
  return rawVal;
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function resolveTickSpacing(cfg: VernierConfig): number {
  return getVernierGeometry(cfg.width, cfg.height, cfg.variant, cfg.tickSpacingPx).tickSpacing;
}

function createMotionState(value: number): VernierMotionState {
  return {
    currentVal: value,
    targetVal: value,
    dragging: false,
    gliding: false,
    pendingCommit: false,
    startX: 0,
    startVal: value,
    lastEmitted: value,
    lastFrameTime: 0,
    lastPointerX: 0,
    lastPointerTime: 0,
    velocityX: 0,
  };
}

function computeReleaseTarget(m: VernierMotionState, cfg: VernierConfig): number {
  let target = m.targetVal;
  if (!prefersReducedMotion() && Math.abs(m.velocityX) >= INERTIA_MIN_VELOCITY) {
    const spacing = resolveTickSpacing(cfg);
    const valueVelocity = (-m.velocityX / spacing) * cfg.step;
    const maxTravel = cfg.step * cfg.majorInterval * INERTIA_MAX_MAJOR_STEPS;
    const travel = clampNumber(valueVelocity * INERTIA_SECONDS, -maxTravel, maxTravel);
    target = clampNumber(target + travel, cfg.min, cfg.max);
  }
  return snapToStep(target, cfg.min, cfg.max, cfg.step);
}

function stepVernierFrame(
  m: VernierMotionState,
  now: number,
  bounds: Pick<VernierConfig, 'min' | 'max' | 'step' | 'onChange' | 'onCommit'>,
  renderFrame: (val: number) => void,
  setDisplayReadout: (val: number) => void,
): boolean {
  const { min, max, step, onChange, onCommit } = bounds;
  const dt = Math.max(0, (now - m.lastFrameTime) / 1000);
  m.lastFrameTime = now;
  m.currentVal = damp(m.currentVal, m.targetVal, dt, VERNIER_LAMBDA);
  renderFrame(m.currentVal);

  if (m.dragging || m.gliding) {
    const snapped = snapToStep(m.currentVal, min, max, step);
    if (snapped !== m.lastEmitted) {
      m.lastEmitted = snapped;
      setDisplayReadout(snapped);
      onChange(snapped);
    }
  }

  if (m.dragging || Math.abs(m.currentVal - m.targetVal) > SETTLE_THRESHOLD) {
    return true;
  }

  const settled = snapToStep(m.targetVal, min, max, step);
  m.currentVal = m.targetVal;
  m.gliding = false;
  renderFrame(m.targetVal);
  setDisplayReadout(settled);
  if (settled !== m.lastEmitted) {
    m.lastEmitted = settled;
    onChange(settled);
  }
  if (m.pendingCommit) {
    m.pendingCommit = false;
    onCommit?.(settled);
  }
  return false;
}

function useVernierRafLoop(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  cfg: VernierConfig,
  setDisplayReadout: (val: number) => void,
) {
  const { value, min, max, step, majorInterval, tickSpacingPx, height, variant, width } = cfg;
  const { onChange, onCommit } = cfg;
  const rafRef = useRef<number | null>(null);
  const motionRef = useRef<VernierMotionState>(createMotionState(value));

  const renderFrame = useCallback(
    (val: number) => {
      if (!canvasRef.current) return;
      drawVernierCanvas({
        canvas: canvasRef.current,
        width,
        height,
        displayValue: val,
        min,
        max,
        step,
        majorInterval,
        variant,
        tickSpacingPx,
      });
    },
    [canvasRef, height, majorInterval, max, min, step, tickSpacingPx, variant, width],
  );

  const ensureRaf = useCallback(() => {
    if (rafRef.current !== null) return;
    motionRef.current.lastFrameTime = performance.now();

    const tick = (now: number) => {
      const keepRunning = stepVernierFrame(
        motionRef.current,
        now,
        { min, max, step, onChange, onCommit },
        renderFrame,
        setDisplayReadout,
      );
      rafRef.current = keepRunning ? window.requestAnimationFrame(tick) : null;
    };

    rafRef.current = window.requestAnimationFrame(tick);
  }, [max, min, onChange, onCommit, renderFrame, setDisplayReadout, step]);

  useEffect(() => {
    const m = motionRef.current;
    if (m.dragging || m.gliding) return;
    const clamped = snapToStep(value, min, max, step);
    m.targetVal = clamped;
    m.lastEmitted = clamped;
    window.queueMicrotask(() => setDisplayReadout(clamped));
    if (Math.abs(m.currentVal - clamped) > SETTLE_THRESHOLD) {
      ensureRaf();
    } else {
      m.currentVal = clamped;
      renderFrame(clamped);
    }
  }, [ensureRaf, max, min, renderFrame, setDisplayReadout, step, value]);

  useEffect(() => {
    renderFrame(motionRef.current.currentVal);
    if (typeof MutationObserver === 'undefined' || typeof document === 'undefined') return;
    const observer = new MutationObserver(() => renderFrame(motionRef.current.currentVal));
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['data-theme'],
    });
    return () => observer.disconnect();
  }, [renderFrame]);

  useEffect(
    () => () => {
      if (rafRef.current !== null) window.cancelAnimationFrame(rafRef.current);
    },
    [],
  );

  return { motionRef, ensureRaf };
}

function updatePointerVelocity(m: VernierMotionState, clientX: number): void {
  const now = performance.now();
  const elapsed = now - m.lastPointerTime;
  if (elapsed > 0 && elapsed < 120) {
    const instant = ((clientX - m.lastPointerX) / elapsed) * 1000;
    m.velocityX = m.velocityX * 0.35 + instant * 0.65;
  } else {
    m.velocityX = 0;
  }
  m.lastPointerX = clientX;
  m.lastPointerTime = now;
}

export function useVernierController(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  cfg: VernierConfig,
) {
  const { value, min, max, step, majorInterval, onChange, onCommit } = cfg;
  const [displayReadout, setDisplayReadout] = useState(() => snapToStep(value, min, max, step));
  const { motionRef, ensureRaf } = useVernierRafLoop(canvasRef, cfg, setDisplayReadout);

  const commitValue = (next: number) => {
    const m = motionRef.current;
    const snapped = snapToStep(next, min, max, step);
    m.targetVal = snapped;
    m.lastEmitted = snapped;
    m.gliding = false;
    m.pendingCommit = false;
    setDisplayReadout(snapped);
    onChange(snapped);
    onCommit?.(snapped);
    ensureRaf();
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const m = motionRef.current;
    m.dragging = true;
    m.gliding = false;
    m.pendingCommit = false;
    m.startX = event.clientX;
    m.startVal = m.currentVal;
    m.lastPointerX = event.clientX;
    m.lastPointerTime = performance.now();
    m.velocityX = 0;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
    ensureRaf();
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const m = motionRef.current;
    if (!m.dragging) return;
    updatePointerVelocity(m, event.clientX);
    const dx = event.clientX - m.startX;
    const rawTarget = clampNumber(m.startVal - (dx / resolveTickSpacing(cfg)) * step, min, max);
    m.targetVal = applyMagneticMajorSnap(rawTarget, min, max, step, majorInterval);
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const m = motionRef.current;
    if (!m.dragging) return;
    m.dragging = false;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    const finalValue = computeReleaseTarget(m, cfg);
    m.velocityX = 0;
    m.targetVal = finalValue;
    if (prefersReducedMotion() || Math.abs(m.currentVal - finalValue) <= SETTLE_THRESHOLD) {
      commitValue(finalValue);
    } else {
      m.gliding = true;
      m.pendingCommit = true;
      ensureRaf();
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const deltaStep = event.shiftKey ? step * majorInterval : step;
    if (event.key === 'ArrowRight' || event.key === 'ArrowUp') {
      event.preventDefault();
      commitValue(snapToStep(displayReadout + deltaStep, min, max, step));
    } else if (event.key === 'ArrowLeft' || event.key === 'ArrowDown') {
      event.preventDefault();
      commitValue(snapToStep(displayReadout - deltaStep, min, max, step));
    }
  };

  return { displayReadout, onPointerDown, onPointerMove, onPointerEnd, onKeyDown };
}
