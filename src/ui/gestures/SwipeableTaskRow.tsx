import { useCallback, useEffect, useRef, useState } from 'react';
import type { MouseEvent, PointerEvent, ReactNode } from 'react';
import { damp } from '../../core/damp';
import { useI18n } from '../../i18n';

export interface SwipeableTaskRowProps {
  children: ReactNode;
  onRescheduleToday: () => void;
  onDelete: () => void;
  enabled?: boolean | undefined;
  rescheduleLabel?: string | undefined;
  deleteLabel?: string | undefined;
  className?: string | undefined;
  testId?: string | undefined;
}

const ACTION_ZONE_WIDTH = 144;
const SNAP_OPEN_THRESHOLD = -56;
const EDGE_GUARD_PX = 24;
const DIRECTION_LOCK_PX = 12;
const DIRECTION_RATIO = 1.5;
const OVERSWIPE_RESISTANCE = 0.3;
const SWIPE_LAMBDA = 22;

type LockState = 'idle' | 'pending' | 'horizontal' | 'vertical';

interface SwipeTrackState {
  lock: LockState;
  pointerId: number | null;
  startX: number;
  startY: number;
  baseOffset: number;
  currentX: number;
  targetX: number;
  lastDx: number;
  didDrag: boolean;
}

function createInitialTrackState(): SwipeTrackState {
  return {
    lock: 'idle',
    pointerId: null,
    startX: 0,
    startY: 0,
    baseOffset: 0,
    currentX: 0,
    targetX: 0,
    lastDx: 0,
    didDrag: false,
  };
}

function computeSwipeTarget(baseOffset: number, dx: number): number {
  const raw = baseOffset + dx;
  if (raw >= 0) return 0;
  if (raw < -ACTION_ZONE_WIDTH) {
    return -ACTION_ZONE_WIDTH + (raw + ACTION_ZONE_WIDTH) * OVERSWIPE_RESISTANCE;
  }
  return raw;
}

function isWithinSafeHorizontalBounds(clientX: number): boolean {
  if (typeof window === 'undefined') return true;
  return clientX >= EDGE_GUARD_PX && clientX <= window.innerWidth - EDGE_GUARD_PX;
}

function useSwipePhysics(onOpenChange: (open: boolean) => void) {
  const foregroundRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef(0);
  const trackRef = useRef<SwipeTrackState>(createInitialTrackState());

  const applyTransform = useCallback((x: number) => {
    if (foregroundRef.current) {
      foregroundRef.current.style.transform = `translate3d(${x}px, 0, 0)`;
      foregroundRef.current.style.willChange =
        Math.abs(x) > 0.01 || trackRef.current.lock === 'horizontal' ? 'transform' : '';
    }
  }, []);

  const stopRaf = useCallback(() => {
    if (rafRef.current !== null) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const ensureRaf = useCallback(() => {
    if (rafRef.current !== null) return;
    lastFrameRef.current = performance.now();

    const step = (now: number) => {
      const dt = Math.max(0, (now - lastFrameRef.current) / 1000);
      lastFrameRef.current = now;

      const state = trackRef.current;
      state.currentX = damp(state.currentX, state.targetX, dt, SWIPE_LAMBDA);
      applyTransform(state.currentX);

      const isDragging = state.lock === 'horizontal';
      if (isDragging || Math.abs(state.currentX - state.targetX) > 0.35) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        state.currentX = state.targetX;
        applyTransform(state.currentX);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [applyTransform]);

  const snapTo = useCallback(
    (open: boolean) => {
      trackRef.current.targetX = open ? -ACTION_ZONE_WIDTH : 0;
      onOpenChange(open);
      ensureRaf();
    },
    [ensureRaf, onOpenChange],
  );

  useEffect(() => stopRaf, [stopRaf]);

  return { foregroundRef, trackRef, ensureRaf, snapTo };
}

function SwipeActionsZone({
  isOpen,
  actionsVisible,
  rescheduleLabel,
  deleteLabel,
  onReschedule,
  onDelete,
}: {
  isOpen: boolean;
  actionsVisible: boolean;
  rescheduleLabel: string;
  deleteLabel: string;
  onReschedule: () => void;
  onDelete: () => void;
}) {
  return (
    <div
      data-testid={isOpen ? 'swipe-actions' : undefined}
      aria-hidden={!isOpen}
      className={`absolute inset-y-0 right-0 flex w-[144px] items-stretch ${
        actionsVisible || isOpen ? 'opacity-100' : 'pointer-events-none opacity-0'
      }`}
    >
      <button
        type="button"
        tabIndex={isOpen ? 0 : -1}
        onClick={onReschedule}
        style={{ backgroundColor: 'var(--swipe-reschedule)' }}
        className="text-over-motion flex w-[72px] shrink-0 items-center justify-center text-[13px] font-medium text-[var(--accent-on-primary)] transition-opacity duration-[var(--dur-instant)] active:opacity-90"
      >
        {rescheduleLabel}
      </button>
      <button
        type="button"
        tabIndex={isOpen ? 0 : -1}
        onClick={onDelete}
        style={{ backgroundColor: 'var(--swipe-delete)' }}
        className="text-over-motion flex w-[72px] shrink-0 items-center justify-center text-[13px] font-medium text-[var(--accent-on-primary)] transition-opacity duration-[var(--dur-instant)] active:opacity-90"
      >
        {deleteLabel}
      </button>
    </div>
  );
}

function useSwipeHandlers(
  enabled: boolean,
  isOpen: boolean,
  setActionsVisible: (visible: boolean) => void,
  trackRef: React.RefObject<SwipeTrackState>,
  ensureRaf: () => void,
  snapTo: (open: boolean) => void,
) {
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (!enabled) return;
    if (event.target instanceof Element && event.target.closest('[data-drag-handle="true"]')) {
      return;
    }
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    if (!isWithinSafeHorizontalBounds(event.clientX)) return;

    const state = trackRef.current;
    state.lock = 'pending';
    state.pointerId = event.pointerId;
    state.startX = event.clientX;
    state.startY = event.clientY;
    state.baseOffset = isOpen ? -ACTION_ZONE_WIDTH : 0;
    state.lastDx = 0;
    state.didDrag = false;
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = trackRef.current;
    if (!enabled || state.pointerId !== event.pointerId) return;
    if (state.lock === 'idle' || state.lock === 'vertical') return;

    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    state.lastDx = dx;

    if (state.lock === 'pending') {
      if (Math.abs(dy) > DIRECTION_LOCK_PX && Math.abs(dy) >= Math.abs(dx)) {
        state.lock = 'vertical';
        return;
      }
      if (Math.abs(dx) > DIRECTION_LOCK_PX && Math.abs(dx) > DIRECTION_RATIO * Math.abs(dy)) {
        state.lock = 'horizontal';
        state.didDrag = true;
        setActionsVisible(true);
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore synthetic pointer capture failures
        }
        ensureRaf();
      } else {
        return;
      }
    }

    state.targetX = computeSwipeTarget(state.baseOffset, dx);
  };

  const onPointerEnd = (event: PointerEvent<HTMLDivElement>) => {
    const state = trackRef.current;
    if (state.pointerId !== event.pointerId) return;
    const wasHorizontal = state.lock === 'horizontal';
    state.lock = 'idle';
    state.pointerId = null;

    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors
    }

    if (wasHorizontal) {
      const shouldOpen =
        state.baseOffset === 0
          ? state.lastDx < SNAP_OPEN_THRESHOLD
          : state.targetX < SNAP_OPEN_THRESHOLD;
      setActionsVisible(shouldOpen);
      snapTo(shouldOpen);
    }
  };

  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    if (trackRef.current.didDrag) {
      trackRef.current.didDrag = false;
      event.preventDefault();
      event.stopPropagation();
    }
  };

  return { onPointerDown, onPointerMove, onPointerEnd, onClickCapture };
}

export function SwipeableTaskRow({
  children,
  onRescheduleToday,
  onDelete,
  enabled = true,
  rescheduleLabel,
  deleteLabel,
  className = '',
  testId,
}: SwipeableTaskRowProps) {
  const { t } = useI18n();
  const resolvedRescheduleLabel = rescheduleLabel ?? t('gesture.swipeToday');
  const resolvedDeleteLabel = deleteLabel ?? t('common.delete');
  const [isOpen, setIsOpen] = useState(false);
  const [actionsVisible, setActionsVisible] = useState(false);
  const { foregroundRef, trackRef, ensureRaf, snapTo } = useSwipePhysics((open) => {
    setIsOpen(open);
    if (!open) setActionsVisible(false);
  });

  const handlers = useSwipeHandlers(
    enabled,
    isOpen,
    setActionsVisible,
    trackRef,
    ensureRaf,
    snapTo,
  );

  if (!enabled) {
    return (
      <div data-testid={testId} className={className}>
        {children}
      </div>
    );
  }

  return (
    <div
      data-testid={testId}
      className={`relative overflow-hidden ${className}`}
      onPointerDown={handlers.onPointerDown}
      onPointerMove={handlers.onPointerMove}
      onPointerUp={handlers.onPointerEnd}
      onPointerCancel={handlers.onPointerEnd}
      onClickCapture={handlers.onClickCapture}
    >
      <SwipeActionsZone
        isOpen={isOpen}
        actionsVisible={actionsVisible}
        rescheduleLabel={resolvedRescheduleLabel}
        deleteLabel={resolvedDeleteLabel}
        onReschedule={() => {
          snapTo(false);
          onRescheduleToday();
        }}
        onDelete={() => {
          snapTo(false);
          onDelete();
        }}
      />

      <div
        ref={foregroundRef}
        style={{ touchAction: 'pan-y', backgroundColor: 'var(--bg-canvas)' }}
        className="relative z-10"
      >
        {children}
      </div>
    </div>
  );
}
