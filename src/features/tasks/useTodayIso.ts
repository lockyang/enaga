import { useEffect, useState } from 'react';
import { getTodayIso } from './taskDateUtils';

function msUntilNextLocalMidnight(now: Date = new Date()): number {
  const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 1);
  return Math.max(1_000, nextMidnight.getTime() - now.getTime());
}

/**
 * Returns the current local calendar date (YYYY-MM-DD) and automatically updates
 * at local midnight or when the tab/PWA returns to foreground.
 */
export function useTodayIso(): string {
  const [todayIso, setTodayIso] = useState<string>(() => getTodayIso());

  useEffect(() => {
    let timerId: number | null = null;

    const syncDate = () => {
      const next = getTodayIso();
      setTodayIso((prev) => (prev === next ? prev : next));
    };

    const scheduleNextMidnight = () => {
      if (timerId !== null) window.clearTimeout(timerId);
      timerId = window.setTimeout(() => {
        syncDate();
        scheduleNextMidnight();
      }, msUntilNextLocalMidnight());
    };

    const handleVisible = () => {
      if (document.visibilityState === 'visible') {
        syncDate();
        scheduleNextMidnight();
      }
    };

    scheduleNextMidnight();
    document.addEventListener('visibilitychange', handleVisible);
    window.addEventListener('focus', syncDate);

    return () => {
      if (timerId !== null) window.clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleVisible);
      window.removeEventListener('focus', syncDate);
    };
  }, []);

  return todayIso;
}
