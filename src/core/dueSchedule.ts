import type { TaskEntity } from './types';

export type TaskDueComparable = Pick<TaskEntity, 'dueDate' | 'dueTime'>;

const DUE_TIME_PATTERN = /^(\d{1,2}):(\d{2})$/;

/**
 * Parses a `HH:mm` (or `H:mm`) 24-hour string into minutes since midnight.
 * Returns `null` for empty or invalid values.
 */
export function parseDueTimeMinutes(dueTime: string | null): number | null {
  if (dueTime === null) return null;
  const trimmed = dueTime.trim();
  if (trimmed.length === 0) return null;
  const match = DUE_TIME_PATTERN.exec(trimmed);
  const hourStr = match?.[1];
  const minuteStr = match?.[2];
  if (hourStr === undefined || minuteStr === undefined) return null;
  const hours = Number(hourStr);
  const minutes = Number(minuteStr);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(minutes) ||
    hours < 0 ||
    hours > 23 ||
    minutes < 0 ||
    minutes > 59
  ) {
    return null;
  }
  return hours * 60 + minutes;
}

/**
 * Compares two tasks chronologically by `dueDate` then `dueTime`.
 * Timed tasks sort before all-day/untimed tasks on the same date, and undated tasks sort last.
 */
export function compareTaskDueSchedule(a: TaskDueComparable, b: TaskDueComparable): number {
  const aDate = a.dueDate?.trim() || null;
  const bDate = b.dueDate?.trim() || null;

  if (aDate !== bDate) {
    if (aDate === null) return 1;
    if (bDate === null) return -1;
    return aDate < bDate ? -1 : 1;
  }

  if (aDate === null) return 0;

  const aMinutes = parseDueTimeMinutes(a.dueTime);
  const bMinutes = parseDueTimeMinutes(b.dueTime);
  if (aMinutes !== bMinutes) {
    if (aMinutes === null) return 1;
    if (bMinutes === null) return -1;
    return aMinutes - bMinutes;
  }

  return 0;
}
