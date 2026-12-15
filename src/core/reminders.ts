import { t } from '../i18n/translate';
import type { ResolvedLocale } from '../i18n/types';
import type { TaskEntity } from './types';

export const DEFAULT_TIMED_REMINDERS: readonly number[] = [30];

export interface ReminderPreset {
  readonly minutes: number;
  readonly label: string;
  readonly shortLabel: string;
}

export const REMINDER_PRESETS: readonly ReminderPreset[] = [
  { minutes: 0, label: '准时提醒', shortLabel: '准时' },
  { minutes: 5, label: '提前 5 分钟', shortLabel: '提前 5m' },
  { minutes: 15, label: '提前 15 分钟', shortLabel: '提前 15m' },
  { minutes: 30, label: '提前 30 分钟', shortLabel: '提前 30m' },
  { minutes: 60, label: '提前 1 小时', shortLabel: '提前 1h' },
  { minutes: 1440, label: '提前 1 天', shortLabel: '提前 1d' },
];

export function getReminderPresets(locale?: ResolvedLocale): readonly ReminderPreset[] {
  return [
    {
      minutes: 0,
      label: t('reminder.preset.onTime', undefined, locale),
      shortLabel: t('reminder.preset.onTimeShort', undefined, locale),
    },
    {
      minutes: 5,
      label: t('reminder.preset.5m', undefined, locale),
      shortLabel: t('reminder.preset.5mShort', undefined, locale),
    },
    {
      minutes: 15,
      label: t('reminder.preset.15m', undefined, locale),
      shortLabel: t('reminder.preset.15mShort', undefined, locale),
    },
    {
      minutes: 30,
      label: t('reminder.preset.30m', undefined, locale),
      shortLabel: t('reminder.preset.30mShort', undefined, locale),
    },
    {
      minutes: 60,
      label: t('reminder.preset.1h', undefined, locale),
      shortLabel: t('reminder.preset.1hShort', undefined, locale),
    },
    {
      minutes: 1440,
      label: t('reminder.preset.1d', undefined, locale),
      shortLabel: t('reminder.preset.1dShort', undefined, locale),
    },
  ];
}

export interface PendingReminderItem {
  id: string;
  taskId: string;
  title: string;
  fireAt: number;
  offsetMinutes: number;
  dueDate: string;
  dueTime: string;
  url: string;
}

export interface QuietHoursPrefs {
  enabled: boolean;
  start: string;
  end: string;
  timeZone: string;
}

const MAX_REMINDER_MINUTES = 43_200;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;
const YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const HM_PATTERN = /^(\d{2}):(\d{2})$/;

export function normalizeReminders(input: readonly number[] | null | undefined): number[] {
  if (!input) return [];
  const unique = new Set<number>();
  for (const value of input) {
    if (Number.isInteger(value) && value >= 0 && value <= MAX_REMINDER_MINUTES) {
      unique.add(value === 0 ? 0 : value);
    }
  }
  return [...unique].sort((a, b) => a - b);
}

export function formatReminderOffset(minutes: number, locale?: ResolvedLocale): string {
  if (!Number.isInteger(minutes) || minutes < 0) return '';
  if (minutes === 0) return t('reminder.offset.onTime', undefined, locale);
  if (minutes % 1440 === 0) {
    const days = minutes / 1440;
    return days === 1
      ? t('reminder.offset.dayEarly', undefined, locale)
      : t('reminder.offset.daysEarly', { count: days }, locale);
  }
  if (minutes % 60 === 0) {
    const hours = minutes / 60;
    return hours === 1
      ? t('reminder.offset.hourEarly', undefined, locale)
      : t('reminder.offset.hoursEarly', { count: hours }, locale);
  }
  return t('reminder.offset.minEarly', { count: minutes }, locale);
}

export function resolveDefaultTaskReminders(
  hasTimedDue: boolean,
  inputReminders: readonly number[] | undefined,
  defaultOffsets?: readonly number[] | undefined,
): number[] | undefined {
  if (inputReminders !== undefined) return normalizeReminders(inputReminders);
  if (!hasTimedDue) return undefined;
  return defaultOffsets !== undefined
    ? normalizeReminders(defaultOffsets)
    : [...DEFAULT_TIMED_REMINDERS];
}

function parseYmd(dateStr: string): { year: number; month: number; day: number } | null {
  const match = YMD_PATTERN.exec(dateStr);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (month < 1 || month > 12) return null;
  const maxDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return day >= 1 && day <= maxDay ? { year, month, day } : null;
}

function parseHm(timeStr: string): { hour: number; minute: number } | null {
  const match = HM_PATTERN.exec(timeStr);
  if (!match) return null;
  const [hour, minute] = [Number(match[1]), Number(match[2])];
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59 ? { hour, minute } : null;
}

function createZonedFormatter(timeZone?: string): Intl.DateTimeFormat {
  const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const zones = [timeZone?.trim(), localZone?.trim(), 'UTC'].filter((z): z is string => Boolean(z));
  const opts: Intl.DateTimeFormatOptions = {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  };
  for (const tz of zones) {
    try {
      return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: tz });
    } catch {
      // Try next fallback time zone.
    }
  }
  return new Intl.DateTimeFormat('en-US', { ...opts, timeZone: 'UTC' });
}

function getZonedParts(epochMs: number, formatter: Intl.DateTimeFormat) {
  let [year, month, day, hour, minute, second] = [0, 1, 1, 0, 0, 0];
  for (const part of formatter.formatToParts(new Date(epochMs))) {
    if (part.type === 'year') year = Number(part.value);
    else if (part.type === 'month') month = Number(part.value);
    else if (part.type === 'day') day = Number(part.value);
    else if (part.type === 'hour') hour = Number(part.value) % 24;
    else if (part.type === 'minute') minute = Number(part.value);
    else if (part.type === 'second') second = Number(part.value);
  }
  return { year, month, day, hour, minute, second };
}

export function computeDueEpochMs(
  dueDate: string,
  dueTime: string,
  timeZone?: string,
): number | null {
  const d = parseYmd(dueDate);
  const t = parseHm(dueTime);
  if (!d || !t) return null;

  const formatter = createZonedFormatter(timeZone);
  const targetWallMs = Date.UTC(d.year, d.month - 1, d.day, t.hour, t.minute, 0, 0);
  let candidateMs = targetWallMs;
  for (let i = 0; i < 3; i += 1) {
    const p = getZonedParts(candidateMs, formatter);
    const diffMs = targetWallMs - Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    if (diffMs === 0) return candidateMs;
    candidateMs += diffMs;
  }
  return candidateMs;
}

export function isTimestampInQuietHours(epochMs: number, prefs: QuietHoursPrefs): boolean {
  if (!prefs.enabled || !Number.isFinite(epochMs)) return false;
  const start = parseHm(prefs.start);
  const end = parseHm(prefs.end);
  if (!start || !end) return false;
  const startMin = start.hour * 60 + start.minute;
  const endMin = end.hour * 60 + end.minute;
  if (startMin === endMin) return false;

  const { hour, minute } = getZonedParts(epochMs, createZonedFormatter(prefs.timeZone));
  const currentMin = hour * 60 + minute;
  return startMin < endMin
    ? currentMin >= startMin && currentMin < endMin
    : currentMin >= startMin || currentMin < endMin;
}

export function buildUpcomingReminders(
  tasks: readonly TaskEntity[],
  nowMs: number,
  horizonDays = 14,
): PendingReminderItem[] {
  const minFireAt = nowMs - MS_PER_MINUTE;
  const maxFireAt = nowMs + horizonDays * MS_PER_DAY;
  const items: PendingReminderItem[] = [];

  for (const task of tasks) {
    if (
      task.deletedAt !== null ||
      task.status !== 'active' ||
      task.isAllDay ||
      task.dueDate === null ||
      task.dueTime === null
    ) {
      continue;
    }
    const offsets = normalizeReminders(task.reminders);
    if (offsets.length === 0) continue;
    const dueMs = computeDueEpochMs(task.dueDate, task.dueTime, task.timeZone);
    if (dueMs === null) continue;

    for (const offset of offsets) {
      const fireAt = dueMs - offset * MS_PER_MINUTE;
      if (fireAt >= minFireAt && fireAt <= maxFireAt) {
        items.push({
          id: `${task.id}:${task.dueDate}:${task.dueTime}:${offset}`,
          taskId: task.id,
          title: task.title,
          fireAt,
          offsetMinutes: offset,
          dueDate: task.dueDate,
          dueTime: task.dueTime,
          url: `/tasks/today?task=${encodeURIComponent(task.id)}`,
        });
      }
    }
  }

  return items.sort((a, b) =>
    a.fireAt !== b.fireAt ? a.fireAt - b.fireAt : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
}
