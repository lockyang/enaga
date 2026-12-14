import type { HabitEntity, HabitLogEntity } from '../../../core/types';
import { addDaysIso, diffDaysIso } from '../../tasks/taskDateUtils';

export interface HeatmapCell {
  date: string;
  doneCount: number;
  skippedCount: number;
  level: 0 | 1 | 2 | 3 | 4;
}

interface ParsedIsoDate {
  year: number;
  month: number;
  day: number;
}

function parseIsoDate(iso: string): ParsedIsoDate {
  const parts = iso.split('-').map(Number);
  const year = parts[0] ?? 1970;
  const month = parts[1] ?? 1;
  const day = parts[2] ?? 1;
  return { year, month, day };
}

function formatUtcIsoDate(year: number, month: number, day: number): string {
  const utc = new Date(Date.UTC(year, month - 1, day));
  const y = String(utc.getUTCFullYear()).padStart(4, '0');
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function getUtcWeekday(iso: string): number {
  const { year, month, day } = parseIsoDate(iso);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

export function getWeekMondayIso(iso: string): string {
  const weekday = getUtcWeekday(iso);
  const offsetFromMonday = (weekday + 6) % 7;
  return addDaysIso(iso, -offsetFromMonday);
}

function buildLogStatusMap(
  habitId: string,
  logs: readonly HabitLogEntity[],
  maxDateIso: string,
  minDateIso?: string,
): Map<string, HabitLogEntity['status']> {
  const latestByDate = new Map<string, HabitLogEntity>();
  for (const log of logs) {
    if (log.habitId !== habitId || log.deletedAt !== null) continue;
    if (log.date > maxDateIso) continue;
    if (minDateIso !== undefined && log.date < minDateIso) continue;
    const prev = latestByDate.get(log.date);
    if (
      !prev ||
      log.updatedAt > prev.updatedAt ||
      (log.updatedAt === prev.updatedAt && log.status === 'done')
    ) {
      latestByDate.set(log.date, log);
    }
  }
  const result = new Map<string, HabitLogEntity['status']>();
  for (const [date, log] of latestByDate) {
    result.set(date, log.status);
  }
  return result;
}

function getMinDateKey(statusByDate: ReadonlyMap<string, HabitLogEntity['status']>): string | null {
  let minDate: string | null = null;
  for (const date of statusByDate.keys()) {
    if (minDate === null || date < minDate) {
      minDate = date;
    }
  }
  return minDate;
}

function computeDailyStreak(
  statusByDate: ReadonlyMap<string, HabitLogEntity['status']>,
  todayIso: string,
  minDateIso: string,
): number {
  let cursor = statusByDate.has(todayIso) ? todayIso : addDaysIso(todayIso, -1);
  let streak = 0;
  while (cursor >= minDateIso) {
    const status = statusByDate.get(cursor);
    if (status === 'done') {
      streak += 1;
    } else if (status !== 'skipped') {
      break;
    }
    cursor = addDaysIso(cursor, -1);
  }
  return streak;
}

function computeWeeklyDaysStreak(
  targetDays: readonly number[],
  statusByDate: ReadonlyMap<string, HabitLogEntity['status']>,
  todayIso: string,
  minDateIso: string,
): number {
  const targetSet = new Set(targetDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6));
  if (targetSet.size === 0) return 0;

  let cursor = todayIso;
  let streak = 0;
  while (cursor >= minDateIso) {
    if (targetSet.has(getUtcWeekday(cursor))) {
      const status = statusByDate.get(cursor);
      if (status === 'done') {
        streak += 1;
      } else if (status !== 'skipped' && cursor !== todayIso) {
        break;
      }
    }
    cursor = addDaysIso(cursor, -1);
  }
  return streak;
}

function computeWeeklyCountStreak(
  targetCountPerWeek: number,
  statusByDate: ReadonlyMap<string, HabitLogEntity['status']>,
  todayIso: string,
  minDateIso: string,
): number {
  const target = Math.max(1, Math.min(7, Math.round(targetCountPerWeek || 1)));
  const doneByWeek = new Map<string, number>();
  const skippedByWeek = new Map<string, number>();

  for (const [date, status] of statusByDate) {
    const week = getWeekMondayIso(date);
    if (status === 'done') {
      doneByWeek.set(week, (doneByWeek.get(week) ?? 0) + 1);
    } else {
      skippedByWeek.set(week, (skippedByWeek.get(week) ?? 0) + 1);
    }
  }

  const currentWeek = getWeekMondayIso(todayIso);
  const minWeek = getWeekMondayIso(minDateIso);
  const elapsedDays = diffDaysIso(currentWeek, todayIso) + 1;
  const remainingAfterToday = 7 - elapsedDays;
  const curDone = doneByWeek.get(currentWeek) ?? 0;
  const curSkipped = skippedByWeek.get(currentWeek) ?? 0;
  const todayLogged = statusByDate.has(todayIso);
  const maxPossible = curDone + curSkipped + remainingAfterToday + (todayLogged ? 0 : 1);

  if (maxPossible < target) return 0;

  let streak = 0;
  const onPaceOrMet = curDone >= target || (curDone > 0 && curDone * 7 >= target * elapsedDays);
  if (onPaceOrMet) {
    streak += 1;
  }

  let week = addDaysIso(currentWeek, -7);
  while (week >= minWeek) {
    const weekDone = doneByWeek.get(week) ?? 0;
    const weekSkipped = skippedByWeek.get(week) ?? 0;
    if (weekDone >= target) {
      streak += 1;
    } else if (!(weekSkipped > 0 && weekDone + weekSkipped >= target)) {
      break;
    }
    week = addDaysIso(week, -7);
  }

  return streak;
}

export function computeHabitStreak(
  habit: HabitEntity,
  logs: readonly HabitLogEntity[],
  todayIso: string,
): number {
  const statusByDate = buildLogStatusMap(habit.id, logs, todayIso);
  const minDateIso = getMinDateKey(statusByDate);
  if (!minDateIso) return 0;

  if (habit.frequency === 'daily') {
    return computeDailyStreak(statusByDate, todayIso, minDateIso);
  }
  if (habit.frequency === 'weekly_days') {
    return computeWeeklyDaysStreak(habit.targetDays, statusByDate, todayIso, minDateIso);
  }
  return computeWeeklyCountStreak(habit.targetCountPerWeek, statusByDate, todayIso, minDateIso);
}

export function computeCompletionRate(
  habit: HabitEntity,
  logs: readonly HabitLogEntity[],
  todayIso: string,
  lookbackDays = 30,
): number {
  const days = Math.max(0, Math.floor(lookbackDays));
  if (days === 0) return 0;

  const startIso = addDaysIso(todayIso, -(days - 1));
  const statusByDate = buildLogStatusMap(habit.id, logs, todayIso, startIso);

  if (habit.frequency === 'weekly_days') {
    const targetSet = new Set(
      habit.targetDays.filter((d) => Number.isInteger(d) && d >= 0 && d <= 6),
    );
    if (targetSet.size === 0) return 0;
    let scheduled = 0;
    let done = 0;
    for (let i = 0; i < days; i += 1) {
      const date = addDaysIso(startIso, i);
      if (!targetSet.has(getUtcWeekday(date))) continue;
      scheduled += 1;
      if (statusByDate.get(date) === 'done') done += 1;
    }
    return scheduled === 0 ? 0 : Math.min(100, Math.round((done / scheduled) * 100));
  }

  let doneCount = 0;
  for (const status of statusByDate.values()) {
    if (status === 'done') doneCount += 1;
  }

  if (habit.frequency === 'weekly_count') {
    const target = Math.max(1, Math.min(7, habit.targetCountPerWeek || 1));
    const expected = (days / 7) * target;
    return Math.min(100, Math.round((doneCount / expected) * 100));
  }

  return Math.min(100, Math.round((doneCount / days) * 100));
}

function resolveCalendarRange(
  mode: 'month' | 'year',
  anchorIso: string,
): { startIso: string; totalDays: number } {
  const { year, month } = parseIsoDate(anchorIso);
  if (mode === 'month') {
    const totalDays = new Date(Date.UTC(year, month, 0)).getUTCDate();
    return { startIso: formatUtcIsoDate(year, month, 1), totalDays };
  }
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  return { startIso: formatUtcIsoDate(year, 1, 1), totalDays: isLeap ? 366 : 365 };
}

export function buildHeatmapCells(
  logs: readonly HabitLogEntity[],
  mode: 'month' | 'year',
  anchorIso: string,
): HeatmapCell[] {
  const { startIso, totalDays } = resolveCalendarRange(mode, anchorIso);
  const endIso = addDaysIso(startIso, totalDays - 1);
  const countsByDate = new Map<string, { done: number; skipped: number }>();

  for (const log of logs) {
    if (log.deletedAt !== null) continue;
    if (log.date < startIso || log.date > endIso) continue;
    const entry = countsByDate.get(log.date) ?? { done: 0, skipped: 0 };
    if (log.status === 'done') entry.done += 1;
    else entry.skipped += 1;
    countsByDate.set(log.date, entry);
  }

  let maxDone = 0;
  for (const entry of countsByDate.values()) {
    if (entry.done > maxDone) maxDone = entry.done;
  }

  const cells: HeatmapCell[] = [];
  for (let i = 0; i < totalDays; i += 1) {
    const date = addDaysIso(startIso, i);
    const entry = countsByDate.get(date);
    const doneCount = entry?.done ?? 0;
    const skippedCount = entry?.skipped ?? 0;
    const level: HeatmapCell['level'] =
      doneCount === 0 || maxDone === 0
        ? 0
        : (Math.min(4, Math.max(1, Math.ceil((doneCount / maxDone) * 4))) as 1 | 2 | 3 | 4);
    cells.push({ date, doneCount, skippedCount, level });
  }
  return cells;
}
