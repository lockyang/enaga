import {
  findNextSolarForLunar,
  formatLunarMonth,
  getLunarLeapMonth,
  getLunarMonthDays,
  solarToLunar,
} from '../../core/lunar';
import type { RepeatCalendar, RepeatRule } from '../../core/types';

export const FREQ_OPTIONS: ReadonlyArray<{
  value: RepeatRule['freq'];
  labelKey:
    | 'repeat.freq.daily'
    | 'repeat.freq.weekly'
    | 'repeat.freq.monthly'
    | 'repeat.freq.yearly';
}> = [
  { value: 'DAILY', labelKey: 'repeat.freq.daily' },
  { value: 'WEEKLY', labelKey: 'repeat.freq.weekly' },
  { value: 'MONTHLY', labelKey: 'repeat.freq.monthly' },
  { value: 'YEARLY', labelKey: 'repeat.freq.yearly' },
];

export const WEEKDAY_MINI_KEYS = [
  'repeat.weekdayMini.0',
  'repeat.weekdayMini.1',
  'repeat.weekdayMini.2',
  'repeat.weekdayMini.3',
  'repeat.weekdayMini.4',
  'repeat.weekdayMini.5',
  'repeat.weekdayMini.6',
] as const;

export const LUNAR_MONTH_OPTIONS = Array.from({ length: 12 }, (_, i) => ({
  value: String(i + 1),
  label: formatLunarMonth(i + 1, false),
}));

export function toggleWeekday(current: number[] | undefined, day: number): number[] {
  const set = new Set(current ?? []);
  if (set.has(day)) set.delete(day);
  else set.add(day);
  return [...set].sort((a, b) => a - b);
}

export function computeNextSolarPreview(rule: RepeatRule, todayIso: string): string | null {
  if (rule.calendar !== 'LUNAR') return null;
  if (rule.freq === 'YEARLY') {
    return findNextSolarForLunar({
      fromSolarIso: todayIso,
      lunarMonth: rule.lunarMonth ?? 1,
      lunarDay: rule.lunarDay ?? 1,
      isLeapMonth: Boolean(rule.lunarIsLeapMonth),
      inclusive: true,
    });
  }
  if (rule.freq === 'MONTHLY') {
    return findNextSolarForLunar({
      fromSolarIso: todayIso,
      lunarDay: rule.lunarDay ?? 1,
      inclusive: true,
    });
  }
  return null;
}

export function doesSolarMatchLunarRule(
  solarIso: string | null | undefined,
  todayIso: string,
  rule: RepeatRule,
): boolean {
  if (!solarIso || solarIso < todayIso || rule.calendar !== 'LUNAR') return false;
  const lunar = solarToLunar(solarIso);
  if (!lunar) return false;
  const targetDay = rule.lunarDay ?? 1;
  const monthDays = getLunarMonthDays(lunar.year, lunar.month, lunar.isLeapMonth);
  const expectedDay = targetDay === -1 ? monthDays : Math.min(targetDay, monthDays);
  if (lunar.day !== expectedDay) return false;
  if (rule.freq === 'YEARLY') {
    const targetMonth = rule.lunarMonth ?? 1;
    const expectLeap =
      Boolean(rule.lunarIsLeapMonth) && getLunarLeapMonth(lunar.year) === targetMonth;
    return lunar.month === targetMonth && lunar.isLeapMonth === expectLeap;
  }
  return true;
}

export function buildSwitchedCalendarRule(
  value: RepeatRule,
  nextCalendar: RepeatCalendar,
  dueDate: string | null | undefined,
  todayIso: string,
): RepeatRule {
  if (nextCalendar === 'SOLAR') {
    const fallbackDay = Number(todayIso.slice(8, 10)) || 1;
    return {
      ...value,
      calendar: 'SOLAR',
      lunarMonth: undefined,
      lunarDay: undefined,
      lunarIsLeapMonth: undefined,
      byMonthDay: value.freq === 'MONTHLY' ? (value.byMonthDay ?? fallbackDay) : undefined,
    };
  }
  const baseLunar = solarToLunar(dueDate ?? todayIso) ?? {
    year: 2025,
    month: 1,
    day: 1,
    isLeapMonth: false,
  };
  return {
    ...value,
    calendar: 'LUNAR',
    byMonthDay: undefined,
    lunarDay: value.lunarDay ?? baseLunar.day,
    lunarMonth: value.freq === 'YEARLY' ? (value.lunarMonth ?? baseLunar.month) : undefined,
    lunarIsLeapMonth:
      value.freq === 'YEARLY' ? (value.lunarIsLeapMonth ?? baseLunar.isLeapMonth) : undefined,
  };
}

export function buildPresetRule(
  freq: RepeatRule['freq'],
  current: RepeatRule | null,
  dueDate: string | null | undefined,
  todayIso: string,
): RepeatRule {
  if ((freq === 'MONTHLY' || freq === 'YEARLY') && current?.calendar === 'LUNAR') {
    const baseLunar = solarToLunar(dueDate ?? todayIso);
    return {
      freq,
      interval: current.interval,
      anchor: current.anchor,
      calendar: 'LUNAR',
      lunarDay: current.lunarDay ?? baseLunar?.day ?? 1,
      lunarMonth: freq === 'YEARLY' ? (current.lunarMonth ?? baseLunar?.month ?? 1) : undefined,
      lunarIsLeapMonth:
        freq === 'YEARLY'
          ? (current.lunarIsLeapMonth ?? baseLunar?.isLeapMonth ?? false)
          : undefined,
    };
  }
  const todayDate = new Date(`${todayIso}T00:00:00Z`);
  return {
    freq,
    interval: current?.interval ?? 1,
    anchor: current?.anchor ?? 'SCHEDULE',
    byWeekday: freq === 'WEEKLY' ? (current?.byWeekday ?? [todayDate.getUTCDay()]) : undefined,
    byMonthDay: freq === 'MONTHLY' ? (current?.byMonthDay ?? todayDate.getUTCDate()) : undefined,
  };
}
