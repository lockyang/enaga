import { buildFieldClock, createFieldStamp } from './clock';
import {
  getLunarLeapMonth,
  getLunarMonthDays,
  lunarToSolar,
  resolveLunarDateInYear,
  solarToLunar,
} from './lunar';
import type {
  DeviceId,
  FieldClock,
  RepeatRule,
  SubtaskItem,
  SubtaskSyncField,
  TaskEntity,
  TaskSyncField,
} from './types';

interface YmdDate {
  year: number;
  month: number;
  day: number;
}

const MS_PER_DAY = 86_400_000;
const YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const SUBTASK_SYNC_FIELDS: readonly SubtaskSyncField[] = ['title', 'completed', 'sortOrder'];

const TASK_SYNC_FIELDS: readonly TaskSyncField[] = [
  'listId',
  'title',
  'content',
  'status',
  'completedAt',
  'priority',
  'startDate',
  'dueDate',
  'dueTime',
  'isAllDay',
  'timeZone',
  'repeatRule',
  'tags',
  'reminders',
  'sortOrder',
  'isPinned',
];

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseYmd(dateStr: string): YmdDate {
  const match = YMD_PATTERN.exec(dateStr);
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date: "${dateStr}"`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);

  if (month < 1 || month > 12) {
    throw new Error(`Invalid month in date: "${dateStr}"`);
  }
  const maxDay = daysInMonth(year, month);
  if (day < 1 || day > maxDay) {
    throw new Error(`Invalid day in date: "${dateStr}"`);
  }
  return { year, month, day };
}

function formatYmd(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toUtcMs(date: YmdDate): number {
  return Date.UTC(date.year, date.month - 1, date.day);
}

function addDaysYmd(dateStr: string, deltaDays: number): string {
  const parsed = parseYmd(dateStr);
  const dt = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + deltaDays));
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

function diffDaysYmd(fromStr: string, toStr: string): number {
  const from = parseYmd(fromStr);
  const to = parseYmd(toStr);
  return Math.round((toUtcMs(to) - toUtcMs(from)) / MS_PER_DAY);
}

function getWeekdayYmd(dateStr: string): number {
  const parsed = parseYmd(dateStr);
  return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay();
}

function computeNextWeeklyDate(
  baseDate: string,
  interval: number,
  byWeekday: number[] | undefined,
): string {
  const sortedDays = byWeekday
    ? [...new Set(byWeekday.filter((day) => Number.isInteger(day) && day >= 0 && day <= 6))].sort(
        (a, b) => a - b,
      )
    : [];

  if (sortedDays.length === 0) {
    return addDaysYmd(baseDate, interval * 7);
  }

  const currentWeekday = getWeekdayYmd(baseDate);
  const nextInCurrentWeek = sortedDays.find((day) => day > currentWeekday);
  if (nextInCurrentWeek !== undefined) {
    return addDaysYmd(baseDate, nextInCurrentWeek - currentWeekday);
  }

  const firstDay = sortedDays[0] ?? 0;
  const deltaDays = interval * 7 - currentWeekday + firstDay;
  return addDaysYmd(baseDate, deltaDays);
}

function computeNextMonthlyDate(
  baseDate: string,
  interval: number,
  byMonthDay: number | undefined,
  anchorDayOfMonth: number | undefined,
): string {
  const base = parseYmd(baseDate);
  const totalMonths = base.year * 12 + (base.month - 1) + interval;
  const targetYear = Math.floor(totalMonths / 12);
  const targetMonth = (totalMonths % 12) + 1;
  const maxDay = daysInMonth(targetYear, targetMonth);

  let targetDay: number;
  if (byMonthDay === -1) {
    targetDay = maxDay;
  } else if (byMonthDay !== undefined) {
    targetDay = Math.min(Math.max(1, Math.floor(byMonthDay)), maxDay);
  } else {
    const desired =
      anchorDayOfMonth !== undefined
        ? Math.min(31, Math.max(1, Math.floor(anchorDayOfMonth)))
        : base.day;
    targetDay = Math.min(desired, maxDay);
  }

  return formatYmd(targetYear, targetMonth, targetDay);
}

function computeNextYearlyDate(
  baseDate: string,
  interval: number,
  byMonthDay: number | undefined,
  anchorDayOfMonth: number | undefined,
): string {
  const base = parseYmd(baseDate);
  const targetYear = base.year + interval;
  const targetMonth = base.month;
  const maxDay = daysInMonth(targetYear, targetMonth);

  let targetDay: number;
  if (byMonthDay === -1) {
    targetDay = maxDay;
  } else {
    const desired = byMonthDay ?? anchorDayOfMonth ?? base.day;
    targetDay = Math.min(Math.max(1, Math.floor(desired)), maxDay);
  }

  return formatYmd(targetYear, targetMonth, targetDay);
}

function stepLunarMonths(
  startYear: number,
  startMonth: number,
  startIsLeap: boolean,
  steps: number,
): { year: number; month: number; isLeapMonth: boolean } {
  let year = startYear;
  let month = startMonth;
  let isLeapMonth = startIsLeap;

  for (let i = 0; i < steps; i += 1) {
    if (!isLeapMonth && getLunarLeapMonth(year) === month) {
      isLeapMonth = true;
    } else if (month < 12) {
      month += 1;
      isLeapMonth = false;
    } else {
      year += 1;
      month = 1;
      isLeapMonth = false;
    }
  }

  return { year, month, isLeapMonth };
}

function computeNextLunarMonthlyDate(
  baseDate: string,
  interval: number,
  repeatRule: RepeatRule,
): string | null {
  const baseLunar = solarToLunar(baseDate);
  if (!baseLunar) {
    return null;
  }
  const targetDay = repeatRule.lunarDay ?? repeatRule.byMonthDay ?? baseLunar.day;
  const target = stepLunarMonths(baseLunar.year, baseLunar.month, baseLunar.isLeapMonth, interval);
  const monthDays = getLunarMonthDays(target.year, target.month, target.isLeapMonth);
  if (monthDays === 0) {
    return null;
  }
  const clampedDay =
    targetDay === -1 ? monthDays : Math.min(Math.max(1, Math.floor(targetDay)), monthDays);
  return lunarToSolar({
    year: target.year,
    month: target.month,
    day: clampedDay,
    isLeapMonth: target.isLeapMonth,
  });
}

function computeNextLunarYearlyDate(
  baseDate: string,
  interval: number,
  repeatRule: RepeatRule,
): string | null {
  const baseLunar = solarToLunar(baseDate);
  if (!baseLunar) {
    return null;
  }
  const targetMonth = repeatRule.lunarMonth ?? baseLunar.month;
  const targetDay = repeatRule.lunarDay ?? baseLunar.day;
  const targetIsLeap =
    repeatRule.lunarIsLeapMonth ??
    (repeatRule.lunarMonth === undefined ? baseLunar.isLeapMonth : false);

  let targetLunarYear = baseLunar.year + interval;
  let resolved = resolveLunarDateInYear({
    lunarYear: targetLunarYear,
    lunarMonth: targetMonth,
    lunarDay: targetDay,
    isLeapMonth: targetIsLeap,
  });

  if (resolved !== null && resolved <= baseDate) {
    targetLunarYear += 1;
    resolved = resolveLunarDateInYear({
      lunarYear: targetLunarYear,
      lunarMonth: targetMonth,
      lunarDay: targetDay,
      isLeapMonth: targetIsLeap,
    });
  }

  return resolved;
}

function formatTimestampInTimeZone(ms: number, timeZone: string): string {
  const safeZone = timeZone.trim() || 'UTC';
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: safeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    });
    const parts = formatter.formatToParts(new Date(ms));
    const year = parts.find((p) => p.type === 'year')?.value;
    const month = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    if (year && month && day) {
      return `${year}-${month}-${day}`;
    }
  } catch {
    // Fall back to UTC if the stored IANA timeZone string is invalid.
  }
  const dt = new Date(ms);
  return formatYmd(dt.getUTCFullYear(), dt.getUTCMonth() + 1, dt.getUTCDate());
}

/**
 * Computes the next `YYYY-MM-DD` due date for a repeating rule using pure UTC calendar math.
 * Returns `null` if `maxCount` or `endDate` terminates the series.
 */
export function computeNextDueDate(params: {
  dueDate: string;
  repeatRule: RepeatRule;
  completedDate?: string;
  anchorDayOfMonth?: number;
}): string | null {
  const { dueDate, repeatRule, completedDate, anchorDayOfMonth } = params;

  if (repeatRule.maxCount != null && (repeatRule.completedCount ?? 0) + 1 >= repeatRule.maxCount) {
    return null;
  }

  const interval = Math.max(1, Math.floor(repeatRule.interval));
  const baseDate = repeatRule.anchor === 'COMPLETION' ? (completedDate ?? dueDate) : dueDate;
  parseYmd(baseDate);

  let nextDate: string | null;
  switch (repeatRule.freq) {
    case 'DAILY':
      nextDate = addDaysYmd(baseDate, interval);
      break;
    case 'WEEKLY':
      nextDate = computeNextWeeklyDate(baseDate, interval, repeatRule.byWeekday);
      break;
    case 'MONTHLY':
      nextDate =
        repeatRule.calendar === 'LUNAR'
          ? computeNextLunarMonthlyDate(baseDate, interval, repeatRule)
          : computeNextMonthlyDate(baseDate, interval, repeatRule.byMonthDay, anchorDayOfMonth);
      break;
    case 'YEARLY':
      nextDate =
        repeatRule.calendar === 'LUNAR'
          ? computeNextLunarYearlyDate(baseDate, interval, repeatRule)
          : computeNextYearlyDate(baseDate, interval, repeatRule.byMonthDay, anchorDayOfMonth);
      break;
  }

  if (nextDate === null) {
    return null;
  }

  if (repeatRule.endDate != null && nextDate > repeatRule.endDate) {
    return null;
  }

  return nextDate;
}

function resetSubtasksForNextOccurrence(
  subtasks: readonly SubtaskItem[],
  logicalTs: number,
  deviceId: DeviceId,
): SubtaskItem[] {
  return subtasks
    .filter((subtask) => subtask.deletedAt === null)
    .map((subtask) => ({
      ...subtask,
      completed: false,
      updatedAt: logicalTs,
      fieldClock: buildFieldClock(SUBTASK_SYNC_FIELDS, logicalTs, deviceId),
    }));
}

/**
 * Completes `task` at `completedAtMs` and spawns the next repeating occurrence if applicable.
 */
export function advanceRepeatingTask(
  task: TaskEntity,
  completedAtMs: number,
  deviceId: DeviceId,
  logicalTs: number,
): { completedTask: TaskEntity; nextTask: TaskEntity | null } {
  const stamp = createFieldStamp(logicalTs, deviceId);
  const completedClock: FieldClock<TaskSyncField> = {
    ...task.fieldClock,
    status: stamp,
    completedAt: stamp,
  };

  const completedTask: TaskEntity = {
    ...task,
    status: 'completed',
    completedAt: completedAtMs,
    updatedAt: Math.max(task.updatedAt, logicalTs),
    fieldClock: completedClock,
  };

  if (task.repeatRule === null) {
    return { completedTask, nextTask: null };
  }

  const completedDate = formatTimestampInTimeZone(completedAtMs, task.timeZone);
  const baseDueDate = task.dueDate ?? completedDate;
  const nextDueDate = computeNextDueDate({
    dueDate: baseDueDate,
    repeatRule: task.repeatRule,
    completedDate,
  });

  if (nextDueDate === null) {
    return { completedTask, nextTask: null };
  }

  const nextStartDate =
    task.startDate !== null
      ? addDaysYmd(task.startDate, diffDaysYmd(baseDueDate, nextDueDate))
      : null;

  const nextRepeatRule: RepeatRule = {
    ...task.repeatRule,
    completedCount: (task.repeatRule.completedCount ?? 0) + 1,
  };

  const nextTask: TaskEntity = {
    id: crypto.randomUUID(),
    createdAt: logicalTs,
    updatedAt: logicalTs,
    deletedAt: null,
    restoredAt: null,
    listId: task.listId,
    title: task.title,
    content: task.content,
    status: 'active',
    completedAt: null,
    priority: task.priority,
    startDate: nextStartDate,
    dueDate: nextDueDate,
    dueTime: task.dueTime,
    isAllDay: task.isAllDay,
    timeZone: task.timeZone,
    repeatRule: nextRepeatRule,
    tags: [...task.tags],
    ...(task.reminders !== undefined ? { reminders: [...task.reminders] } : {}),
    subtasks: resetSubtasksForNextOccurrence(task.subtasks, logicalTs, deviceId),
    sortOrder: task.sortOrder,
    isPinned: task.isPinned,
    fieldClock: buildFieldClock(TASK_SYNC_FIELDS, logicalTs, deviceId),
  };

  return { completedTask, nextTask };
}
