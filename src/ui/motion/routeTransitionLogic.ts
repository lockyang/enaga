import type { AppSection } from '../../state/appStore';

export type RouteTransitionMode = 'desktop' | 'mobile';
export type TransitionDirection = -1 | 0 | 1;

export const DESKTOP_SECTION_ORDER: Readonly<Record<AppSection, number>> = {
  tasks: 0,
  calendar: 1,
  eisenhower: 2,
  pomodoro: 3,
  habits: 4,
};

export const MOBILE_TAB_ORDER: Readonly<Record<string, number>> = {
  today: 0,
  eisenhower: 0.5,
  calendar: 1,
  pomodoro: 2,
  habits: 3,
};

/** Computes spatial slide direction (-1, 0, 1) between two top-level navigation keys. */
export function computeRouteTransitionDirection(
  prevKey: string,
  nextKey: string,
  mode: RouteTransitionMode,
): TransitionDirection {
  if (prevKey === nextKey) return 0;
  const table: Readonly<Record<string, number>> =
    mode === 'desktop' ? DESKTOP_SECTION_ORDER : MOBILE_TAB_ORDER;
  const prevIdx = table[prevKey];
  const nextIdx = table[nextKey];
  if (prevIdx === undefined || nextIdx === undefined) return 0;
  if (nextIdx === prevIdx) return 0;
  return nextIdx > prevIdx ? 1 : -1;
}
