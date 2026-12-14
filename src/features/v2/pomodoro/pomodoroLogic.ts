import type { PomodoroSessionEntity } from '../../../core/types';
import { addDaysIso, getTodayIso } from '../../tasks/taskDateUtils';

export type TimerMode = 'countdown' | 'stopwatch';
export type TimerPhase = 'idle' | 'running' | 'paused';

export interface FocusStats {
  todayMinutes: number;
  todaySessions: number;
  weekMinutes: number;
  weekSessions: number;
}

export function computeCountdownRemainingMs(
  startedAt: number,
  durationMs: number,
  accumulatedPauseMs: number,
  now: number,
): number {
  if (durationMs <= 0) return 0;
  const safePauseMs = Math.max(0, accumulatedPauseMs);
  const elapsedMs = Math.max(0, now - startedAt - safePauseMs);
  return Math.max(0, durationMs - elapsedMs);
}

export function computeStopwatchElapsedSec(
  startedAt: number,
  accumulatedPauseMs: number,
  now: number,
): number {
  const safePauseMs = Math.max(0, accumulatedPauseMs);
  const elapsedMs = Math.max(0, now - startedAt - safePauseMs);
  return Math.floor(elapsedMs / 1000);
}

export function formatClockSeconds(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, Math.floor(totalSeconds)) : 0;
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function getWeekStartIso(todayIso: string, weekStart: 0 | 1 = 1): string {
  const [y = 1970, m = 1, d = 1] = todayIso.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const offset = (weekday - weekStart + 7) % 7;
  return addDaysIso(todayIso, -offset);
}

export function computeFocusStats(
  sessions: readonly PomodoroSessionEntity[],
  todayIso: string,
  weekStart: 0 | 1 = 1,
): FocusStats {
  const weekStartIso = getWeekStartIso(todayIso, weekStart);
  const weekEndIso = addDaysIso(weekStartIso, 6);

  let todaySec = 0;
  let todaySessions = 0;
  let weekSec = 0;
  let weekSessions = 0;

  for (const session of sessions) {
    if (session.deletedAt !== null) continue;
    const sec = Number.isFinite(session.durationSec) ? Math.max(0, session.durationSec) : 0;
    const sessionIso = getTodayIso(new Date(session.startedAt));

    if (sessionIso === todayIso) {
      todaySec += sec;
      todaySessions += 1;
    }

    if (sessionIso >= weekStartIso && sessionIso <= weekEndIso) {
      weekSec += sec;
      weekSessions += 1;
    }
  }

  return {
    todayMinutes: Math.round(todaySec / 60),
    todaySessions,
    weekMinutes: Math.round(weekSec / 60),
    weekSessions,
  };
}
