import type { AppSection } from '../state/appStore';

export const loadCalendarPage = () =>
  import('../pages/CalendarPage').then((m) => ({ default: m.CalendarPage }));

export const loadEisenhowerPage = () =>
  import('../pages/EisenhowerPage').then((m) => ({ default: m.EisenhowerPage }));

export const loadPomodoroPage = () =>
  import('../pages/PomodoroPage').then((m) => ({ default: m.PomodoroPage }));

export const loadHabitsPage = () =>
  import('../pages/HabitsPage').then((m) => ({ default: m.HabitsPage }));

export const loadSearchModal = () =>
  import('../features/search/SearchModal').then((m) => ({ default: m.SearchModal }));

export const loadSettingsModal = () =>
  import('../features/settings/SettingsModal').then((m) => ({ default: m.SettingsModal }));

export const loadUserGuideModal = () =>
  import('../features/onboarding/UserGuideModal').then((m) => ({ default: m.UserGuideModal }));

const prefetched = new Set<string>();

function runPrefetch(key: string, loader: () => Promise<unknown>): void {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
  if (prefetched.has(key)) return;
  prefetched.add(key);
  void loader().catch(() => {
    prefetched.delete(key);
  });
}

/** Preloads a V2 section route chunk before navigation on pointer hover or touch start. */
export function prefetchSection(section: AppSection): void {
  switch (section) {
    case 'calendar':
      runPrefetch('section:calendar', loadCalendarPage);
      break;
    case 'eisenhower':
      runPrefetch('section:eisenhower', loadEisenhowerPage);
      break;
    case 'pomodoro':
      runPrefetch('section:pomodoro', loadPomodoroPage);
      break;
    case 'habits':
      runPrefetch('section:habits', loadHabitsPage);
      break;
    default:
      break;
  }
}

/** Preloads a global modal chunk before opening on pointer hover or focus. */
export function prefetchModal(modal: 'search' | 'settings' | 'guide'): void {
  if (modal === 'search') {
    runPrefetch('modal:search', loadSearchModal);
    return;
  }
  if (modal === 'guide') {
    runPrefetch('modal:guide', loadUserGuideModal);
    return;
  }
  runPrefetch('modal:settings', loadSettingsModal);
}

/** Preloads secondary V2 route chunks right after initial mount while online so offline transitions succeed. */
export function prefetchV2RoutesOnIdle(): () => void {
  if (typeof window === 'undefined') return () => undefined;
  const timerId = window.setTimeout(() => {
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    prefetchSection('calendar');
    prefetchSection('eisenhower');
    prefetchSection('pomodoro');
    prefetchSection('habits');
  }, 0);
  return () => {
    window.clearTimeout(timerId);
  };
}
