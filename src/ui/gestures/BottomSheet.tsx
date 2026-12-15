import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent, ReactNode } from 'react';
import { damp } from '../../core/damp';
import { useI18n } from '../../i18n';
import { useVisualViewport } from '../layout/useVisualViewport';
import { ScrollShadowContainer } from '../primitives/ScrollShadowContainer';

export interface BottomSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string | undefined;
  ariaLabel?: string | undefined;
  dockToKeyboard?: boolean | undefined;
  children: ReactNode;
  className?: string | undefined;
  testId?: string | undefined;
}

const SHEET_DISMISS_DY = 80;
const SHEET_DISMISS_VY = 0.5;
const SHEET_DAMP_LAMBDA = 22;
const EXIT_DURATION_MS = 220;

interface DragMetrics {
  active: boolean;
  pointerId: number | null;
  startY: number;
  lastY: number;
  lastTime: number;
  vy: number;
  currentY: number;
  targetY: number;
}

function createInitialDragMetrics(): DragMetrics {
  return {
    active: false,
    pointerId: null,
    startY: 0,
    lastY: 0,
    lastTime: 0,
    vy: 0,
    currentY: 0,
    targetY: 0,
  };
}

function useSheetMountState(open: boolean) {
  const [rendered, setRendered] = useState(open);
  const [entered, setEntered] = useState(false);

  useEffect(() => {
    let rafId = 0;
    let timerId = 0;

    if (open) {
      rafId = window.requestAnimationFrame(() => {
        setRendered(true);
        rafId = window.requestAnimationFrame(() => {
          setEntered(true);
        });
      });
    } else {
      rafId = window.requestAnimationFrame(() => {
        setEntered(false);
      });
      timerId = window.setTimeout(() => {
        setRendered(false);
      }, EXIT_DURATION_MS);
    }

    return () => {
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
      if (timerId !== 0) window.clearTimeout(timerId);
    };
  }, [open]);

  return { rendered: open || rendered, entered };
}

function useSheetDampedMotion(open: boolean) {
  const sheetRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef(0);
  const dragRef = useRef<DragMetrics>(createInitialDragMetrics());

  const applyDragOffset = useCallback((offsetY: number) => {
    const el = sheetRef.current;
    if (!el) return;
    el.style.transform = offsetY > 0 ? `translate3d(0, ${offsetY}px, 0)` : '';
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
      const state = dragRef.current;

      state.currentY = damp(state.currentY, state.targetY, dt, SHEET_DAMP_LAMBDA);
      applyDragOffset(state.currentY);

      if (state.active || Math.abs(state.currentY - state.targetY) > 0.35) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        state.currentY = state.targetY;
        applyDragOffset(state.currentY);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [applyDragOffset]);

  useEffect(() => {
    if (open) {
      dragRef.current.currentY = 0;
      dragRef.current.targetY = 0;
      applyDragOffset(0);
    }
  }, [applyDragOffset, open]);

  useEffect(() => stopRaf, [stopRaf]);

  return { sheetRef, dragRef, ensureRaf, stopRaf };
}

function useSheetPullDown(open: boolean, onClose: () => void) {
  const { sheetRef, dragRef, ensureRaf, stopRaf } = useSheetDampedMotion(open);

  const onHandlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const state = dragRef.current;
    const now = performance.now();
    state.active = true;
    state.pointerId = event.pointerId;
    state.startY = event.clientY;
    state.lastY = event.clientY;
    state.lastTime = now;
    state.vy = 0;
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic capture failures
    }
    ensureRaf();
  };

  const onHandlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state.active || state.pointerId !== event.pointerId) return;
    const now = performance.now();
    const dtMs = Math.max(1, now - state.lastTime);
    state.vy = (event.clientY - state.lastY) / dtMs;
    state.lastY = event.clientY;
    state.lastTime = now;
    state.targetY = Math.max(0, event.clientY - state.startY);
  };

  const onHandlePointerUp = (event: PointerEvent<HTMLDivElement>) => {
    const state = dragRef.current;
    if (!state.active || state.pointerId !== event.pointerId) return;
    state.active = false;
    state.pointerId = null;

    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release failures
    }

    const totalDy = Math.max(0, event.clientY - state.startY);
    if (totalDy > SHEET_DISMISS_DY || state.vy > SHEET_DISMISS_VY) {
      stopRaf();
      onClose();
      return;
    }
    state.targetY = 0;
    ensureRaf();
  };

  return { sheetRef, onHandlePointerDown, onHandlePointerMove, onHandlePointerUp };
}

function BottomSheetHeader({
  title,
  ariaLabel,
  onPointerDown,
  onPointerMove,
  onPointerUp,
}: {
  title?: string | undefined;
  ariaLabel?: string | undefined;
  onPointerDown: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerMove: (event: PointerEvent<HTMLDivElement>) => void;
  onPointerUp: (event: PointerEvent<HTMLDivElement>) => void;
}) {
  const { t } = useI18n();
  return (
    <div
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      style={{ touchAction: 'none' }}
      className="relative flex shrink-0 cursor-grab flex-col items-center pt-2.5 pb-2 active:cursor-grabbing"
    >
      <span
        aria-hidden="true"
        className="h-1 w-9 rounded-[var(--radius-pill)] bg-[var(--border-strong)]"
      />
      {title ? (
        <DialogPrimitive.Title asChild>
          <h2 className="mt-2.5 max-w-full truncate px-10 text-[15px] leading-5 font-semibold text-[var(--text-primary)]">
            {title}
          </h2>
        </DialogPrimitive.Title>
      ) : (
        <DialogPrimitive.Title className="sr-only">
          {ariaLabel ?? t('gesture.bottomSheetDefaultTitle')}
        </DialogPrimitive.Title>
      )}
      <DialogPrimitive.Close asChild>
        <button
          type="button"
          aria-label={t('common.close')}
          onPointerDown={(e) => e.stopPropagation()}
          className="absolute top-2 right-3 flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:outline-none"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </DialogPrimitive.Close>
    </div>
  );
}

function useSheetDismissGuard(open: boolean) {
  const openRef = useRef(open);
  const openedAtRef = useRef(0);

  useLayoutEffect(() => {
    openRef.current = open;
    if (open) {
      openedAtRef.current = performance.now();
    }
  }, [open]);

  return useCallback(
    (event: { preventDefault: () => void; detail: { originalEvent: { timeStamp: number } } }) => {
      if (!openRef.current || event.detail.originalEvent.timeStamp <= openedAtRef.current) {
        event.preventDefault();
      }
    },
    [],
  );
}

export function BottomSheet({
  open,
  onOpenChange,
  title,
  ariaLabel,
  dockToKeyboard = false,
  children,
  className = '',
  testId,
}: BottomSheetProps) {
  const { rendered, entered } = useSheetMountState(open);
  const viewport = useVisualViewport();
  const handleClose = useCallback(() => onOpenChange(false), [onOpenChange]);
  const guardOutsideEvent = useSheetDismissGuard(open);
  const { sheetRef, onHandlePointerDown, onHandlePointerMove, onHandlePointerUp } =
    useSheetPullDown(open, handleClose);

  const keyboardOffset = dockToKeyboard ? viewport.keyboardHeight : 0;
  const maxSheetHeight =
    dockToKeyboard && viewport.isKeyboardOpen
      ? `${Math.max(220, viewport.height - 16)}px`
      : '88dvh';

  return (
    <DialogPrimitive.Root open={open} onOpenChange={onOpenChange}>
      {rendered && typeof document !== 'undefined' ? (
        <DialogPrimitive.Portal forceMount>
          <DialogPrimitive.Overlay
            forceMount
            onClick={handleClose}
            style={{
              backgroundColor: 'var(--bg-overlay)',
              opacity: entered ? 1 : 0,
              transition: 'opacity 220ms var(--ease-standard)',
              pointerEvents: open ? 'auto' : 'none',
            }}
            className="fixed inset-0 z-50"
          />

          <DialogPrimitive.Content
            forceMount
            ref={sheetRef}
            aria-describedby={undefined}
            data-testid={testId}
            onPointerDownOutside={guardOutsideEvent}
            onInteractOutside={guardOutsideEvent}
            style={{
              bottom: `${keyboardOffset}px`,
              maxHeight: maxSheetHeight,
              backgroundColor: 'var(--bg-elevated)',
              boxShadow: 'var(--shadow-elevated)',
              transform: entered ? 'translate3d(0, 0, 0)' : 'translate3d(0, 100%, 0)',
              ...(open ? {} : { pointerEvents: 'none' }),
            }}
            className={`safe-area-x fixed inset-x-0 z-50 mx-auto flex w-full max-w-lg flex-col rounded-t-[var(--radius-sheet)] outline-none motion-safe:transition-[transform,bottom] motion-safe:duration-[280ms] motion-safe:ease-[var(--ease-enter)] ${
              keyboardOffset === 0 ? 'safe-area-bottom' : ''
            } ${className}`}
          >
            <BottomSheetHeader
              title={title}
              ariaLabel={ariaLabel}
              onPointerDown={onHandlePointerDown}
              onPointerMove={onHandlePointerMove}
              onPointerUp={onHandlePointerUp}
            />

            <ScrollShadowContainer shadowSize="sm" scrollClassName="overscroll-contain px-4 pb-4">
              {children}
            </ScrollShadowContainer>
          </DialogPrimitive.Content>
        </DialogPrimitive.Portal>
      ) : null}
    </DialogPrimitive.Root>
  );
}
