import type { MouseEvent as ReactMouseEvent } from 'react';
import { flushSync } from 'react-dom';
import { repos } from '../../db/singleton';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';

export interface ThemeRevealOrigin {
  readonly clientX?: number | undefined;
  readonly clientY?: number | undefined;
}

interface ViewTransitionLike {
  readonly ready: Promise<void>;
  readonly finished: Promise<void>;
}

type ViewTransitionDocument = Document & {
  startViewTransition?: (updateCallback: () => void) => ViewTransitionLike;
};

const REVEAL_CLASS = 'enaga-theme-transitioning';
const REVEAL_DURATION_MS = 380;
const REVEAL_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/** Computes clamped origin coordinates and max distance to any viewport corner for circular clip-path reveal. */
export function computeCircularRevealGeometry(
  x: number,
  y: number,
  viewportWidth: number,
  viewportHeight: number,
): { x: number; y: number; maxRadius: number } {
  const safeW = Math.max(0, viewportWidth);
  const safeH = Math.max(0, viewportHeight);
  const cx = clamp(Number.isFinite(x) ? x : safeW / 2, 0, safeW);
  const cy = clamp(Number.isFinite(y) ? y : safeH / 2, 0, safeH);
  const maxRadius = Math.hypot(Math.max(cx, safeW - cx), Math.max(cy, safeH - cy));
  return { x: cx, y: cy, maxRadius };
}

function resolveClickOrigin(
  source?: ReactMouseEvent<HTMLElement> | ThemeRevealOrigin | null,
): { clientX: number; clientY: number } | null {
  if (!source) return null;
  if (
    typeof source.clientX === 'number' &&
    typeof source.clientY === 'number' &&
    (source.clientX !== 0 || source.clientY !== 0)
  ) {
    return { clientX: source.clientX, clientY: source.clientY };
  }
  if ('currentTarget' in source && source.currentTarget instanceof Element) {
    const rect = source.currentTarget.getBoundingClientRect();
    return {
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    };
  }
  return null;
}

function commitThemeToggle(): void {
  useAppStore.getState().toggleTheme();
  const nextTheme = useAppStore.getState().themePreference;
  void repos
    .updateSettings({ theme: nextTheme })
    .then(() => {
      syncController.notifyLocalChange();
    })
    .catch(() => undefined);
}

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

/** Toggles theme with a View Transitions circular reveal from the click point when supported. */
export function toggleAndPersistTheme(
  origin?: ReactMouseEvent<HTMLElement> | ThemeRevealOrigin | null,
): void {
  if (typeof document === 'undefined' || prefersReducedMotion()) {
    commitThemeToggle();
    return;
  }

  const doc = document as ViewTransitionDocument;
  if (typeof doc.startViewTransition !== 'function') {
    commitThemeToggle();
    return;
  }

  const root = document.documentElement;
  const resolved = resolveClickOrigin(origin);
  const vw = typeof window !== 'undefined' ? window.innerWidth : 0;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 0;
  const { x, y, maxRadius } = computeCircularRevealGeometry(
    resolved?.clientX ?? vw / 2,
    resolved?.clientY ?? vh / 2,
    vw,
    vh,
  );

  root.classList.add(REVEAL_CLASS);

  let transition: ViewTransitionLike;
  try {
    transition = doc.startViewTransition(() => {
      flushSync(() => {
        commitThemeToggle();
      });
    });
  } catch {
    root.classList.remove(REVEAL_CLASS);
    commitThemeToggle();
    return;
  }

  void transition.ready
    .then(() => {
      if (typeof root.animate !== 'function') return;
      root.animate(
        {
          clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${maxRadius}px at ${x}px ${y}px)`],
        },
        {
          duration: REVEAL_DURATION_MS,
          easing: REVEAL_EASING,
          pseudoElement: '::view-transition-new(root)',
        },
      );
    })
    .catch(() => undefined);

  void transition.finished
    .catch(() => undefined)
    .finally(() => {
      root.classList.remove(REVEAL_CLASS);
    });
}
