import { type ReactNode, type RefObject, useCallback, useEffect, useState } from 'react';
import { cn } from '../../lib/utils';

export interface ScrollShadowMetrics {
  scrollTop: number;
  clientHeight: number;
  scrollHeight: number;
  threshold?: number | undefined;
}

export interface ScrollShadowState {
  showTop: boolean;
  showBottom: boolean;
}

export interface ScrollShadowContainerProps {
  children: ReactNode;
  className?: string | undefined;
  scrollClassName?: string | undefined;
  overflowMode?: 'y' | 'both' | undefined;
  as?: 'div' | 'ul' | undefined;
  scrollRef?: RefObject<HTMLDivElement | null> | undefined;
  shadowSize?: 'sm' | 'md' | undefined;
  testId?: string | undefined;
  ariaLabel?: string | undefined;
}

export function computeScrollShadowState({
  scrollTop,
  clientHeight,
  scrollHeight,
  threshold = 2,
}: ScrollShadowMetrics): ScrollShadowState {
  const canScroll = scrollHeight - clientHeight > threshold;
  const showTop = canScroll && scrollTop > threshold;
  const showBottom = canScroll && scrollTop + clientHeight < scrollHeight - threshold;
  return { showTop, showBottom };
}

function useScrollShadowState(scrollElement: HTMLElement | null): ScrollShadowState {
  const [shadowState, setShadowState] = useState<ScrollShadowState>({
    showTop: false,
    showBottom: false,
  });

  useEffect(() => {
    if (!scrollElement) return;

    const update = () => {
      const next = computeScrollShadowState({
        scrollTop: scrollElement.scrollTop,
        clientHeight: scrollElement.clientHeight,
        scrollHeight: scrollElement.scrollHeight,
      });
      setShadowState((prev) =>
        prev.showTop === next.showTop && prev.showBottom === next.showBottom ? prev : next,
      );
    };

    let rafId: number | null = null;
    const scheduleUpdate = () => {
      if (rafId !== null) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = null;
        update();
      });
    };

    update();
    const initialRafId = window.requestAnimationFrame(update);
    scrollElement.addEventListener('scroll', update, { passive: true });

    const resizeObserver =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(scheduleUpdate);
    resizeObserver?.observe(scrollElement);

    const mutationObserver =
      typeof MutationObserver === 'undefined' ? null : new MutationObserver(scheduleUpdate);
    mutationObserver?.observe(scrollElement, { childList: true, subtree: true });

    return () => {
      window.cancelAnimationFrame(initialRafId);
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      scrollElement.removeEventListener('scroll', update);
      resizeObserver?.disconnect();
      mutationObserver?.disconnect();
    };
  }, [scrollElement]);

  return shadowState;
}

interface ScrollShadowOverlayProps {
  edge: 'top' | 'bottom';
  visible: boolean;
  shadowSize: 'sm' | 'md';
}

function ScrollShadowOverlay({ edge, visible, shadowSize }: ScrollShadowOverlayProps) {
  const isTop = edge === 'top';
  return (
    <div
      aria-hidden="true"
      data-scroll-shadow={edge}
      data-visible={visible ? 'true' : 'false'}
      className={cn(
        'pointer-events-none absolute inset-x-0 z-20 transition-opacity duration-[var(--dur-fast)]',
        isTop ? 'top-0' : 'bottom-0',
        shadowSize === 'sm' ? 'h-4' : 'h-6',
        visible ? 'opacity-100' : 'opacity-0',
      )}
      style={{
        background: isTop ? 'var(--scroll-shadow-top)' : 'var(--scroll-shadow-bottom)',
        boxShadow: isTop
          ? 'inset 0 1px 0 var(--scroll-shadow-edge)'
          : 'inset 0 -1px 0 var(--scroll-shadow-edge)',
      }}
    />
  );
}

export function ScrollShadowContainer({
  children,
  className = 'min-h-0 flex-1',
  scrollClassName,
  overflowMode = 'y',
  as = 'div',
  scrollRef,
  shadowSize = 'md',
  testId,
  ariaLabel,
}: ScrollShadowContainerProps) {
  const [scrollElement, setScrollElement] = useState<HTMLElement | null>(null);
  const shadowState = useScrollShadowState(scrollElement);

  const setDivRef = useCallback(
    (node: HTMLDivElement | null) => {
      setScrollElement(node);
      if (scrollRef) {
        scrollRef.current = node;
      }
    },
    [scrollRef],
  );

  const setUlRef = useCallback(
    (node: HTMLUListElement | null) => {
      setScrollElement(node);
      if (scrollRef && node === null) {
        scrollRef.current = null;
      }
    },
    [scrollRef],
  );

  const resolvedScrollClassName = cn(
    'enaga-scrollbar min-h-0 flex-1',
    overflowMode === 'both' ? 'overflow-auto' : 'overflow-y-auto overflow-x-hidden',
    scrollClassName,
  );

  return (
    <div className={cn('relative flex flex-col overflow-hidden', className)}>
      <ScrollShadowOverlay edge="top" visible={shadowState.showTop} shadowSize={shadowSize} />

      {as === 'ul' ? (
        <ul
          ref={setUlRef}
          className={resolvedScrollClassName}
          data-testid={testId}
          aria-label={ariaLabel}
        >
          {children}
        </ul>
      ) : (
        <div
          ref={setDivRef}
          className={resolvedScrollClassName}
          data-testid={testId}
          aria-label={ariaLabel}
        >
          {children}
        </div>
      )}

      <ScrollShadowOverlay edge="bottom" visible={shadowState.showBottom} shadowSize={shadowSize} />
    </div>
  );
}
