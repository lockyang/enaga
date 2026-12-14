import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { damp } from '../../../core/damp';
import { MIN_TIMED_DURATION_MINUTES, snapDuration15 } from './calendarLogic';

const DURATIONS_STORAGE_KEY = 'enaga-v2-calendar-durations';
const RESIZE_DAMP_LAMBDA = 22;

export function loadStoredDurations(): Record<string, number> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(DURATIONS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') return {};
    const clean: Record<string, number> = {};
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof val === 'number' && Number.isFinite(val) && val >= MIN_TIMED_DURATION_MINUTES) {
        clean[key] = val;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function persistStoredDurations(durations: Readonly<Record<string, number>>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(DURATIONS_STORAGE_KEY, JSON.stringify(durations));
  } catch {
    // Ignore quota or storage restriction errors
  }
}

interface ResizeMotionState {
  active: boolean;
  startY: number;
  baseDuration: number;
  targetDeltaPx: number;
  currentDeltaPx: number;
  lastFrameMs: number;
  rafId: number;
}

export interface DampedResizeResult {
  resizing: boolean;
  dampedDeltaPx: number;
  previewDurationMinutes: number;
  onResizePointerDown: (event: ReactPointerEvent<HTMLDivElement>) => void;
}

function startResizeSession(params: {
  clientY: number;
  motion: ResizeMotionState;
  startMinutes: number;
  durationMinutes: number;
  hourHeightPx: number;
  onFrame: (deltaPx: number) => void;
  onPreview: (duration: number) => void;
  onFinish: (finalDuration: number) => void;
}): void {
  const {
    clientY,
    motion,
    startMinutes,
    durationMinutes,
    hourHeightPx,
    onFrame,
    onPreview,
    onFinish,
  } = params;
  const pxPerMinute = hourHeightPx / 60;
  const maxDuration = Math.max(MIN_TIMED_DURATION_MINUTES, 1440 - startMinutes);
  const minDeltaPx = (MIN_TIMED_DURATION_MINUTES - durationMinutes) * pxPerMinute;
  const maxDeltaPx = (maxDuration - durationMinutes) * pxPerMinute;

  motion.active = true;
  motion.startY = clientY;
  motion.baseDuration = durationMinutes;
  motion.targetDeltaPx = 0;
  motion.currentDeltaPx = 0;
  motion.lastFrameMs = performance.now();

  const step = (now: number) => {
    if (!motion.active) return;
    const dt = (now - motion.lastFrameMs) / 1000;
    motion.lastFrameMs = now;
    motion.currentDeltaPx = damp(
      motion.currentDeltaPx,
      motion.targetDeltaPx,
      dt,
      RESIZE_DAMP_LAMBDA,
    );
    onFrame(motion.currentDeltaPx);
    motion.rafId = window.requestAnimationFrame(step);
  };
  motion.rafId = window.requestAnimationFrame(step);

  const handleMove = (moveEvent: PointerEvent) => {
    const rawDelta = moveEvent.clientY - motion.startY;
    const clampedDelta = Math.max(minDeltaPx, Math.min(maxDeltaPx, rawDelta));
    motion.targetDeltaPx = clampedDelta;
    onPreview(snapDuration15(motion.baseDuration + clampedDelta / pxPerMinute, maxDuration));
  };

  const finish = () => {
    motion.active = false;
    if (motion.rafId !== 0) {
      window.cancelAnimationFrame(motion.rafId);
      motion.rafId = 0;
    }
    window.removeEventListener('pointermove', handleMove);
    window.removeEventListener('pointerup', finish);
    window.removeEventListener('pointercancel', finish);
    onFinish(snapDuration15(motion.baseDuration + motion.targetDeltaPx / pxPerMinute, maxDuration));
  };

  window.addEventListener('pointermove', handleMove);
  window.addEventListener('pointerup', finish);
  window.addEventListener('pointercancel', finish);
}

export function useDampedResize(params: {
  startMinutes: number;
  durationMinutes: number;
  hourHeightPx: number;
  onCommitDuration: (nextDurationMinutes: number) => void;
}): DampedResizeResult {
  const { startMinutes, durationMinutes, hourHeightPx, onCommitDuration } = params;
  const [resizing, setResizing] = useState(false);
  const [dampedDeltaPx, setDampedDeltaPx] = useState(0);
  const [previewDurationMinutes, setPreviewDurationMinutes] = useState(durationMinutes);

  const motionRef = useRef<ResizeMotionState>({
    active: false,
    startY: 0,
    baseDuration: durationMinutes,
    targetDeltaPx: 0,
    currentDeltaPx: 0,
    lastFrameMs: 0,
    rafId: 0,
  });

  useEffect(() => {
    const motion = motionRef.current;
    return () => {
      if (motion.rafId !== 0) window.cancelAnimationFrame(motion.rafId);
    };
  }, []);

  const onResizePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.stopPropagation();
    event.preventDefault();
    setResizing(true);
    setDampedDeltaPx(0);
    setPreviewDurationMinutes(durationMinutes);
    startResizeSession({
      clientY: event.clientY,
      motion: motionRef.current,
      startMinutes,
      durationMinutes,
      hourHeightPx,
      onFrame: setDampedDeltaPx,
      onPreview: setPreviewDurationMinutes,
      onFinish: (finalDuration) => {
        setResizing(false);
        setDampedDeltaPx(0);
        setPreviewDurationMinutes(finalDuration);
        onCommitDuration(finalDuration);
      },
    });
  };

  return {
    resizing,
    dampedDeltaPx: resizing ? dampedDeltaPx : 0,
    previewDurationMinutes: resizing ? previewDurationMinutes : durationMinutes,
    onResizePointerDown,
  };
}
