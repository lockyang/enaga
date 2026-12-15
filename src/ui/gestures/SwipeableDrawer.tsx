import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  type PointerEvent,
  type ReactNode,
} from 'react';
import { damp } from '../../core/damp';
import { useI18n } from '../../i18n';
import { EASE_ENTER, EASE_EXIT, SPRING_DRAWER } from '../motion/presets';

export interface SwipeableDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly ariaLabel: string;
  readonly widthPx: number;
  readonly asideClassName: string;
  readonly children: ReactNode;
  readonly testId?: string | undefined;
}

const DIRECTION_LOCK_PX = 10;
const DIRECTION_RATIO = 1.3;
const DRAWER_DAMP_LAMBDA = 24;

interface DrawerDragState {
  lock: 'idle' | 'pending' | 'horizontal' | 'vertical';
  pointerId: number | null;
  startX: number;
  startY: number;
  lastX: number;
  lastTime: number;
  vx: number;
  currentX: number;
  targetX: number;
}

function createInitialDragState(): DrawerDragState {
  return {
    lock: 'idle',
    pointerId: null,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastTime: 0,
    vx: 0,
    currentX: 0,
    targetX: 0,
  };
}

/** Returns true when a left-swipe on the drawer exceeded distance or velocity dismissal thresholds. */
export function shouldDismissDrawer(
  offsetX: number,
  velocityX: number,
  drawerWidth: number,
): boolean {
  const threshold = Math.min(72, Math.max(40, drawerWidth * 0.28));
  return offsetX <= -threshold || velocityX <= -0.45;
}

function useDrawerDampedTransform(open: boolean, widthPx: number) {
  const asideRef = useRef<HTMLElement | null>(null);
  const backdropRef = useRef<HTMLDivElement | null>(null);
  const rafRef = useRef<number | null>(null);
  const lastFrameRef = useRef(0);
  const dragRef = useRef<DrawerDragState>(createInitialDragState());

  const applyVisualOffset = useCallback(
    (offsetX: number) => {
      if (asideRef.current) {
        asideRef.current.style.translate = offsetX < 0 ? `${offsetX}px 0` : '';
      }
      if (backdropRef.current) {
        const ratio = Math.max(0, Math.min(1, 1 + offsetX / Math.max(1, widthPx)));
        backdropRef.current.style.opacity = offsetX < 0 ? String(ratio) : '';
      }
    },
    [widthPx],
  );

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

      state.currentX = damp(state.currentX, state.targetX, dt, DRAWER_DAMP_LAMBDA);
      applyVisualOffset(state.currentX);

      if (state.lock === 'horizontal' || Math.abs(state.currentX - state.targetX) > 0.35) {
        rafRef.current = window.requestAnimationFrame(step);
      } else {
        state.currentX = state.targetX;
        applyVisualOffset(state.currentX);
        rafRef.current = null;
      }
    };

    rafRef.current = window.requestAnimationFrame(step);
  }, [applyVisualOffset]);

  useEffect(() => {
    if (open) {
      dragRef.current = createInitialDragState();
      applyVisualOffset(0);
    } else {
      stopRaf();
    }
  }, [applyVisualOffset, open, stopRaf]);

  useEffect(() => stopRaf, [stopRaf]);

  return { asideRef, backdropRef, dragRef, ensureRaf, stopRaf };
}

function useDrawerPointerHandlers(params: {
  readonly widthPx: number;
  readonly onClose: () => void;
  readonly asideRef: React.RefObject<HTMLElement | null>;
  readonly dragRef: React.RefObject<DrawerDragState>;
  readonly ensureRaf: () => void;
  readonly stopRaf: () => void;
}) {
  const { widthPx, onClose, asideRef, dragRef, ensureRaf, stopRaf } = params;

  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button !== 0 && event.pointerType === 'mouse') return;
    const state = dragRef.current;
    const now = performance.now();
    state.lock = 'pending';
    state.pointerId = event.pointerId;
    state.startX = event.clientX;
    state.startY = event.clientY;
    state.lastX = event.clientX;
    state.lastTime = now;
    state.vx = 0;
  };

  const onPointerMove = (event: PointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (state.pointerId !== event.pointerId) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;

    if (state.lock === 'pending') {
      if (Math.hypot(dx, dy) < DIRECTION_LOCK_PX) return;
      if (dx < 0 && Math.abs(dx) > Math.abs(dy) * DIRECTION_RATIO) {
        state.lock = 'horizontal';
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Ignore unsupported pointer capture environments.
        }
        ensureRaf();
      } else {
        state.lock = 'vertical';
        return;
      }
    }

    if (state.lock !== 'horizontal') return;
    const now = performance.now();
    const dt = now - state.lastTime;
    if (dt > 0) state.vx = (event.clientX - state.lastX) / dt;
    state.lastX = event.clientX;
    state.lastTime = now;
    state.targetX = Math.max(-widthPx, Math.min(0, dx));
    ensureRaf();
  };

  const finishSwipe = (event: PointerEvent<HTMLElement>) => {
    const state = dragRef.current;
    if (state.pointerId !== event.pointerId) return;
    try {
      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
        event.currentTarget.releasePointerCapture(event.pointerId);
      }
    } catch {
      // Ignore release errors.
    }
    const wasHorizontal = state.lock === 'horizontal';
    state.lock = 'idle';
    state.pointerId = null;
    if (!wasHorizontal) return;

    const width = asideRef.current?.offsetWidth ?? widthPx;
    if (shouldDismissDrawer(state.targetX, state.vx, width)) {
      stopRaf();
      onClose();
      return;
    }
    state.targetX = 0;
    ensureRaf();
  };

  return { onPointerDown, onPointerMove, onPointerUp: finishSwipe, onPointerCancel: finishSwipe };
}

function DrawerBackdrop({
  backdropRef,
  open,
  onClose,
}: {
  readonly backdropRef: React.RefObject<HTMLDivElement | null>;
  readonly open: boolean;
  readonly onClose: () => void;
}) {
  return (
    <DialogPrimitive.Overlay forceMount asChild>
      <m.div
        ref={backdropRef}
        aria-hidden="true"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, pointerEvents: 'none' }}
        transition={{ duration: 0.16, ease: EASE_ENTER }}
        onClick={onClose}
        style={{ pointerEvents: open ? 'auto' : 'none' }}
        className="fixed inset-0 bg-[var(--bg-overlay)]"
      />
    </DialogPrimitive.Overlay>
  );
}

function DrawerCloseHeader({ ariaLabel }: { readonly ariaLabel: string }) {
  const { t } = useI18n();
  return (
    <>
      <DialogPrimitive.Title className="sr-only">{ariaLabel}</DialogPrimitive.Title>
      <div className="flex shrink-0 items-center justify-end px-2.5 pt-2">
        <DialogPrimitive.Close asChild>
          <button
            type="button"
            aria-label={t('nav.closeDrawer')}
            onPointerDown={(e) => e.stopPropagation()}
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:outline-none"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </DialogPrimitive.Close>
      </div>
    </>
  );
}

function useOpenDismissGuard(open: boolean) {
  const openRef = useRef(open);
  const openedAtRef = useRef(0);

  useLayoutEffect(() => {
    openRef.current = open;
    if (open) {
      openedAtRef.current = performance.now();
    }
  }, [open]);

  const guardOutsideEvent = useCallback(
    (event: { preventDefault: () => void; detail: { originalEvent: { timeStamp: number } } }) => {
      if (!openRef.current || event.detail.originalEvent.timeStamp <= openedAtRef.current) {
        event.preventDefault();
      }
    },
    [],
  );

  return { openRef, guardOutsideEvent };
}

/** Navigation drawer supporting smooth left-swipe gesture dismissal with velocity & damping. */
export function SwipeableDrawer({
  open,
  onClose,
  ariaLabel,
  widthPx,
  asideClassName,
  children,
  testId,
}: SwipeableDrawerProps) {
  const { asideRef, backdropRef, dragRef, ensureRaf, stopRaf } = useDrawerDampedTransform(
    open,
    widthPx,
  );
  const handlers = useDrawerPointerHandlers({
    widthPx,
    onClose,
    asideRef,
    dragRef,
    ensureRaf,
    stopRaf,
  });

  const { openRef, guardOutsideEvent } = useOpenDismissGuard(open);

  const handleAsideRef = useCallback(
    (node: HTMLElement | null) => {
      asideRef.current = node;
    },
    [asideRef],
  );

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(next) => {
        if (!next && openRef.current) onClose();
      }}
    >
      <DialogPrimitive.Portal forceMount>
        <div className="contents">
          <AnimatePresence>
            {open ? (
              <m.div
                key="swipeable-drawer"
                initial={{ opacity: 1 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0, pointerEvents: 'none' }}
                transition={{ duration: 0.16, ease: EASE_EXIT }}
                className={`fixed inset-0 z-50 flex ${open ? '' : 'pointer-events-none'}`}
              >
                <DrawerBackdrop backdropRef={backdropRef} open={open} onClose={onClose} />
                <DialogPrimitive.Content
                  forceMount
                  asChild
                  aria-describedby={undefined}
                  aria-label={ariaLabel}
                  onPointerDownOutside={guardOutsideEvent}
                  onInteractOutside={guardOutsideEvent}
                >
                  <m.aside
                    ref={handleAsideRef}
                    data-testid={testId}
                    initial={{ x: -(widthPx + 8) }}
                    animate={{ x: 0 }}
                    exit={{ x: -(widthPx + 8), transition: { duration: 0.16, ease: EASE_EXIT } }}
                    transition={SPRING_DRAWER}
                    style={{
                      boxShadow: 'var(--shadow-elevated)',
                      touchAction: 'pan-y',
                      ...(open ? {} : { pointerEvents: 'none' }),
                    }}
                    className={`flex flex-col outline-none ${asideClassName}`}
                    {...handlers}
                  >
                    <DrawerCloseHeader ariaLabel={ariaLabel} />
                    <div className="min-h-0 flex-1">{children}</div>
                  </m.aside>
                </DialogPrimitive.Content>
              </m.div>
            ) : null}
          </AnimatePresence>
        </div>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}
