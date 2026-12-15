import { useCallback, useEffect, useRef, useState } from 'react';
import type { KeyboardEvent, PointerEvent as ReactPointerEvent } from 'react';
import { useI18n } from '../../i18n';

export interface UsePaneResizeOptions {
  storageKey?: string | undefined;
  defaultWidth?: number | undefined;
  minWidth?: number | undefined;
  maxWidth?: number | undefined;
}

export interface PaneResizeHandleProps {
  role: 'separator';
  tabIndex: number;
  'aria-orientation': 'vertical';
  'aria-label': string;
  'aria-valuemin': number;
  'aria-valuemax': number;
  'aria-valuenow': number;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>) => void;
  onDoubleClick: () => void;
  onKeyDown: (event: KeyboardEvent<HTMLElement>) => void;
}

export interface UsePaneResizeResult {
  width: number;
  isDragging: boolean;
  handleProps: PaneResizeHandleProps;
}

const DEFAULT_STORAGE_KEY = 'enaga:detail-pane-width';
const DEFAULT_WIDTH = 380;
const DEFAULT_MIN_WIDTH = 320;
const DEFAULT_MAX_WIDTH = 520;
const KEYBOARD_STEP_PX = 16;

function clampWidth(value: number, minWidth: number, maxWidth: number): number {
  return Math.min(maxWidth, Math.max(minWidth, Math.round(value)));
}

function readStoredWidth(
  storageKey: string,
  defaultWidth: number,
  minWidth: number,
  maxWidth: number,
): number {
  const fallback = clampWidth(defaultWidth, minWidth, maxWidth);
  if (typeof window === 'undefined') return fallback;
  try {
    const raw = window.localStorage.getItem(storageKey);
    if (!raw) return fallback;
    const parsed = Number(raw);
    return Number.isFinite(parsed) ? clampWidth(parsed, minWidth, maxWidth) : fallback;
  } catch {
    return fallback;
  }
}

function writeStoredWidth(storageKey: string, width: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(storageKey, String(Math.round(width)));
  } catch {
    // Ignore storage quota or privacy-mode errors
  }
}

function attachWindowDragListeners(params: {
  startX: number;
  startWidth: number;
  minWidth: number;
  maxWidth: number;
  onWidthChange: (width: number) => void;
  onDragEnd: () => void;
}): () => void {
  const { startX, startWidth, minWidth, maxWidth, onWidthChange, onDragEnd } = params;
  const prevUserSelect = document.body.style.userSelect;
  const prevCursor = document.body.style.cursor;
  document.body.style.userSelect = 'none';
  document.body.style.cursor = 'col-resize';

  const handlePointerMove = (moveEvent: PointerEvent) => {
    const next = clampWidth(startWidth + (startX - moveEvent.clientX), minWidth, maxWidth);
    onWidthChange(next);
  };

  const cleanup = () => {
    window.removeEventListener('pointermove', handlePointerMove);
    window.removeEventListener('pointerup', handlePointerEnd);
    window.removeEventListener('pointercancel', handlePointerEnd);
    document.body.style.userSelect = prevUserSelect;
    document.body.style.cursor = prevCursor;
  };

  const handlePointerEnd = () => {
    cleanup();
    onDragEnd();
  };

  window.addEventListener('pointermove', handlePointerMove);
  window.addEventListener('pointerup', handlePointerEnd);
  window.addEventListener('pointercancel', handlePointerEnd);
  return cleanup;
}

/** Manages resizable right-hand detail pane width with pointer drag, double-click reset, and localStorage persistence. */
export function usePaneResize(options: UsePaneResizeOptions = {}): UsePaneResizeResult {
  const { t } = useI18n();
  const {
    storageKey = DEFAULT_STORAGE_KEY,
    defaultWidth = DEFAULT_WIDTH,
    minWidth = DEFAULT_MIN_WIDTH,
    maxWidth = DEFAULT_MAX_WIDTH,
  } = options;

  const [width, setWidth] = useState(() =>
    readStoredWidth(storageKey, defaultWidth, minWidth, maxWidth),
  );
  const [isDragging, setIsDragging] = useState(false);
  const widthRef = useRef(width);
  const cleanupDragRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    widthRef.current = width;
  }, [width]);

  useEffect(() => () => cleanupDragRef.current?.(), []);

  const commitWidth = useCallback(
    (nextWidth: number) => {
      const clamped = clampWidth(nextWidth, minWidth, maxWidth);
      widthRef.current = clamped;
      setWidth(clamped);
      writeStoredWidth(storageKey, clamped);
    },
    [maxWidth, minWidth, storageKey],
  );

  const onPointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      if (typeof window === 'undefined') return;
      event.preventDefault();
      cleanupDragRef.current?.();
      setIsDragging(true);

      cleanupDragRef.current = attachWindowDragListeners({
        startX: event.clientX,
        startWidth: widthRef.current,
        minWidth,
        maxWidth,
        onWidthChange: (next) => {
          widthRef.current = next;
          setWidth(next);
        },
        onDragEnd: () => {
          cleanupDragRef.current = null;
          setIsDragging(false);
          writeStoredWidth(storageKey, widthRef.current);
        },
      });
    },
    [maxWidth, minWidth, storageKey],
  );

  const onDoubleClick = useCallback(() => {
    commitWidth(defaultWidth);
  }, [commitWidth, defaultWidth]);

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        commitWidth(widthRef.current + KEYBOARD_STEP_PX);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        commitWidth(widthRef.current - KEYBOARD_STEP_PX);
      }
    },
    [commitWidth],
  );

  return {
    width,
    isDragging,
    handleProps: {
      role: 'separator',
      tabIndex: 0,
      'aria-orientation': 'vertical',
      'aria-label': t('ui.resizeDetailPane'),
      'aria-valuemin': minWidth,
      'aria-valuemax': maxWidth,
      'aria-valuenow': width,
      onPointerDown,
      onDoubleClick,
      onKeyDown,
    },
  };
}
