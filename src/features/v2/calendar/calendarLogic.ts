import type { TaskEntity } from '../../../core/types';
import { getLocale, type ResolvedLocale } from '../../../i18n';
import { addDaysIso } from '../../tasks/taskDateUtils';

export type CalendarViewMode = 'month' | 'week' | 'day';

export const DEFAULT_TIMED_DURATION_MINUTES = 60;
export const MIN_TIMED_DURATION_MINUTES = 15;

export interface TimedCalendarTask {
  task: TaskEntity;
  startMinutes: number;
  durationMinutes: number;
}

export interface PartitionedCalendarTasks {
  unscheduled: TaskEntity[];
  allDayByDate: Record<string, TaskEntity[]>;
  timedByDate: Record<string, TimedCalendarTask[]>;
}

const WEEKDAY_NAMES_ZH = ['日', '一', '二', '三', '四', '五', '六'] as const;
const WEEKDAY_NAMES_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH_NAMES_SHORT_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;
const MONTH_NAMES_LONG_EN = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
] as const;

function formatUtcIso(utcDate: Date): string {
  const year = String(utcDate.getUTCFullYear()).padStart(4, '0');
  const month = String(utcDate.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utcDate.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseIsoParts(iso: string): { year: number; month: number; day: number } {
  const [y = 1970, m = 1, d = 1] = iso.split('-').map(Number);
  return {
    year: Number.isFinite(y) ? y : 1970,
    month: Number.isFinite(m) ? m : 1,
    day: Number.isFinite(d) ? d : 1,
  };
}

export function buildMonthMatrix(year: number, month0Based: number, weekStart: 0 | 1): string[][] {
  const firstOfMonth = new Date(Date.UTC(year, month0Based, 1));
  const firstWeekday = firstOfMonth.getUTCDay();
  const leadDays = (firstWeekday - weekStart + 7) % 7;
  const gridStartMs = Date.UTC(year, month0Based, 1 - leadDays);

  const rows: string[][] = [];
  for (let rowIdx = 0; rowIdx < 6; rowIdx += 1) {
    const row: string[] = [];
    for (let colIdx = 0; colIdx < 7; colIdx += 1) {
      const dayOffset = rowIdx * 7 + colIdx;
      const cellDate = new Date(gridStartMs + dayOffset * 86_400_000);
      row.push(formatUtcIso(cellDate));
    }
    rows.push(row);
  }
  return rows;
}

export function buildWeekDays(anchorIso: string, weekStart: 0 | 1): string[] {
  const { year, month, day } = parseIsoParts(anchorIso);
  const anchorUtc = new Date(Date.UTC(year, month - 1, day));
  const weekday = anchorUtc.getUTCDay();
  const offset = (weekday - weekStart + 7) % 7;
  const weekStartIso = addDaysIso(anchorIso, -offset);
  const days: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    days.push(addDaysIso(weekStartIso, i));
  }
  return days;
}

export function timeToMinutes(hhmm: string): number {
  const match = /^(\d{1,2}):(\d{1,2})$/.exec(hhmm.trim());
  if (!match) return 0;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (!Number.isFinite(hours) || !Number.isFinite(mins)) return 0;
  const total = hours * 60 + mins;
  return Math.max(0, Math.min(1439, total));
}

export function minutesToTime(minutes: number): string {
  const safe = Number.isFinite(minutes) ? Math.round(minutes) : 0;
  const clamped = Math.max(0, Math.min(1439, safe));
  const hh = String(Math.floor(clamped / 60)).padStart(2, '0');
  const mm = String(clamped % 60).padStart(2, '0');
  return `${hh}:${mm}`;
}

export function snapMinutes15(minutes: number): number {
  const safe = Number.isFinite(minutes) ? minutes : 0;
  const snapped = Math.round(safe / 15) * 15;
  return Math.max(0, Math.min(1425, snapped));
}

export function snapDuration15(minutes: number, maxMinutes = 1440): number {
  const safe = Number.isFinite(minutes) ? minutes : DEFAULT_TIMED_DURATION_MINUTES;
  const snapped = Math.round(safe / 15) * 15;
  const ceiling = Math.max(MIN_TIMED_DURATION_MINUTES, maxMinutes);
  return Math.max(MIN_TIMED_DURATION_MINUTES, Math.min(ceiling, snapped));
}

function compareAscii(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function sortByScheduleOrder(a: TaskEntity, b: TaskEntity): number {
  if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  const orderCmp = compareAscii(a.sortOrder, b.sortOrder);
  return orderCmp !== 0 ? orderCmp : a.createdAt - b.createdAt;
}

export function partitionCalendarTasks(
  tasks: readonly TaskEntity[],
  durationOverrides?: Readonly<Record<string, number>>,
): PartitionedCalendarTasks {
  const unscheduled: TaskEntity[] = [];
  const allDayByDate: Record<string, TaskEntity[]> = {};
  const timedByDate: Record<string, TimedCalendarTask[]> = {};

  for (const task of tasks) {
    if (task.deletedAt !== null) continue;
    if (task.dueDate === null) {
      if (task.status === 'active') {
        unscheduled.push(task);
      }
      continue;
    }

    const trimmedTime = task.dueTime?.trim() ?? '';
    if (task.isAllDay || trimmedTime.length === 0) {
      const bucket = allDayByDate[task.dueDate] ?? [];
      bucket.push(task);
      allDayByDate[task.dueDate] = bucket;
      continue;
    }

    const startMinutes = timeToMinutes(trimmedTime);
    const rawDuration = durationOverrides?.[task.id] ?? DEFAULT_TIMED_DURATION_MINUTES;
    const maxDuration = Math.max(MIN_TIMED_DURATION_MINUTES, 1440 - startMinutes);
    const durationMinutes = Math.max(
      MIN_TIMED_DURATION_MINUTES,
      Math.min(maxDuration, rawDuration),
    );
    const bucket = timedByDate[task.dueDate] ?? [];
    bucket.push({ task, startMinutes, durationMinutes });
    timedByDate[task.dueDate] = bucket;
  }

  unscheduled.sort(sortByScheduleOrder);
  for (const key of Object.keys(allDayByDate)) {
    allDayByDate[key]?.sort(sortByScheduleOrder);
  }
  for (const key of Object.keys(timedByDate)) {
    timedByDate[key]?.sort((a, b) => {
      if (a.startMinutes !== b.startMinutes) return a.startMinutes - b.startMinutes;
      return sortByScheduleOrder(a.task, b.task);
    });
  }

  return { unscheduled, allDayByDate, timedByDate };
}

export function shiftCalendarAnchor(
  anchorIso: string,
  mode: CalendarViewMode,
  direction: -1 | 1,
): string {
  if (mode === 'day') {
    return addDaysIso(anchorIso, direction);
  }
  if (mode === 'week') {
    return addDaysIso(anchorIso, direction * 7);
  }
  const { year, month } = parseIsoParts(anchorIso);
  const shifted = new Date(Date.UTC(year, month - 1 + direction, 1));
  return formatUtcIso(shifted);
}

export function isWeekendColumn(colIdx: number, weekStart: 0 | 1): boolean {
  const weekday = (weekStart + colIdx) % 7;
  return weekday === 0 || weekday === 6;
}

export function formatMonthDayLabel(
  dateIso: string,
  compact = false,
  locale: ResolvedLocale = getLocale(),
): string {
  const { month, day } = parseIsoParts(dateIso);
  if (day === 1) {
    if (locale === 'zh-CN') {
      return compact ? `${month}月` : `${month}月1日`;
    }
    const monthShort = MONTH_NAMES_SHORT_EN[month - 1] ?? String(month);
    return compact ? monthShort : `${monthShort} 1`;
  }
  return String(day);
}

export function getWeekdayHeaderLabels(
  weekStart: 0 | 1,
  locale: ResolvedLocale = getLocale(),
): string[] {
  const labels: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const idx = (weekStart + i) % 7;
    labels.push(
      locale === 'zh-CN' ? `周${WEEKDAY_NAMES_ZH[idx] ?? ''}` : (WEEKDAY_NAMES_EN[idx] ?? ''),
    );
  }
  return labels;
}

export function formatDayColumnHeader(
  iso: string,
  locale: ResolvedLocale = getLocale(),
): { weekdayLabel: string; dayNumber: string } {
  const { year, month, day } = parseIsoParts(iso);
  const weekdayIdx = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return {
    weekdayLabel:
      locale === 'zh-CN'
        ? `周${WEEKDAY_NAMES_ZH[weekdayIdx] ?? ''}`
        : (WEEKDAY_NAMES_EN[weekdayIdx] ?? ''),
    dayNumber: String(day),
  };
}

export function formatMobileAgendaDate(iso: string, locale: ResolvedLocale = getLocale()): string {
  const { month, day } = parseIsoParts(iso);
  const { weekdayLabel } = formatDayColumnHeader(iso, locale);
  if (locale === 'zh-CN') {
    return `${month}月${day}日 ${weekdayLabel}`;
  }
  const monthShort = MONTH_NAMES_SHORT_EN[month - 1] ?? String(month);
  return `${weekdayLabel}, ${monthShort} ${day}`;
}

export function formatCalendarHeaderTitle(
  anchorIso: string,
  mode: CalendarViewMode,
  weekStart: 0 | 1,
  locale: ResolvedLocale = getLocale(),
): string {
  const { year, month, day } = parseIsoParts(anchorIso);
  if (locale === 'zh-CN') {
    if (mode === 'month') {
      return `${year}年 ${String(month).padStart(2, '0')}月`;
    }
    if (mode === 'day') {
      const { weekdayLabel } = formatDayColumnHeader(anchorIso, locale);
      return `${year}年 ${month}月${day}日 · ${weekdayLabel}`;
    }
    const days = buildWeekDays(anchorIso, weekStart);
    const first = parseIsoParts(days[0] ?? anchorIso);
    const last = parseIsoParts(days[6] ?? anchorIso);
    if (first.year === last.year && first.month === last.month) {
      return `${first.year}年 ${first.month}月${first.day}日 – ${last.day}日`;
    }
    if (first.year === last.year) {
      return `${first.year}年 ${first.month}月${first.day}日 – ${last.month}月${last.day}日`;
    }
    return `${first.year}年${first.month}月${first.day}日 – ${last.year}年${last.month}月${last.day}日`;
  }

  if (mode === 'month') {
    return `${MONTH_NAMES_LONG_EN[month - 1] ?? String(month)} ${year}`;
  }
  if (mode === 'day') {
    const { weekdayLabel } = formatDayColumnHeader(anchorIso, locale);
    const monthShort = MONTH_NAMES_SHORT_EN[month - 1] ?? String(month);
    return `${monthShort} ${day}, ${year} · ${weekdayLabel}`;
  }
  const days = buildWeekDays(anchorIso, weekStart);
  const first = parseIsoParts(days[0] ?? anchorIso);
  const last = parseIsoParts(days[6] ?? anchorIso);
  const m1 = MONTH_NAMES_SHORT_EN[first.month - 1] ?? String(first.month);
  const m2 = MONTH_NAMES_SHORT_EN[last.month - 1] ?? String(last.month);
  if (first.year === last.year && first.month === last.month) {
    return `${m1} ${first.day} – ${last.day}, ${first.year}`;
  }
  if (first.year === last.year) {
    return `${m1} ${first.day} – ${m2} ${last.day}, ${first.year}`;
  }
  return `${m1} ${first.day}, ${first.year} – ${m2} ${last.day}, ${last.year}`;
}
