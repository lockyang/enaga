import { formatLunarDay, formatLunarMonth, formatLunarShort } from '../../core/lunar';
import type { RepeatRule } from '../../core/types';
import { getLocale, t, type ResolvedLocale } from '../../i18n';

export type DueTone = 'overdue' | 'today' | 'future' | 'none';

export interface DueDisplay {
  text: string;
  tone: DueTone;
  overdueDays: number;
}

const WEEKDAY_KEYS = [
  'tasks.weekday.short.0',
  'tasks.weekday.short.1',
  'tasks.weekday.short.2',
  'tasks.weekday.short.3',
  'tasks.weekday.short.4',
  'tasks.weekday.short.5',
  'tasks.weekday.short.6',
] as const;

const MONTH_KEYS = [
  'tasks.month.short.0',
  'tasks.month.short.1',
  'tasks.month.short.2',
  'tasks.month.short.3',
  'tasks.month.short.4',
  'tasks.month.short.5',
  'tasks.month.short.6',
  'tasks.month.short.7',
  'tasks.month.short.8',
  'tasks.month.short.9',
  'tasks.month.short.10',
  'tasks.month.short.11',
] as const;

export function getTodayIso(now: Date = new Date()): string {
  const year = String(now.getFullYear()).padStart(4, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysIso(dateStr: string, deltaDays: number): string {
  const [y = 1970, m = 1, d = 1] = dateStr.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + deltaDays));
  const year = String(utc.getUTCFullYear()).padStart(4, '0');
  const month = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const day = String(utc.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function diffDaysIso(fromStr: string, toStr: string): number {
  const [fy = 1970, fm = 1, fd = 1] = fromStr.split('-').map(Number);
  const [ty = 1970, tm = 1, td = 1] = toStr.split('-').map(Number);
  const fromMs = Date.UTC(fy, fm - 1, fd);
  const toMs = Date.UTC(ty, tm - 1, td);
  return Math.round((toMs - fromMs) / 86_400_000);
}

export function formatShortDate(dateStr: string, locale?: ResolvedLocale): string {
  const [, month = '01', day = '01'] = dateStr.split('-');
  const monthIdx = Math.max(0, Math.min(11, Number(month) - 1));
  const monthLabel = t(MONTH_KEYS[monthIdx] ?? 'tasks.month.short.0', undefined, locale);
  return t('due.shortDate', { month: monthLabel, day: Number(day) }, locale);
}

export function getNext7DaysGroupLabel(
  dateStr: string,
  todayIso: string,
  locale?: ResolvedLocale,
): string {
  const diff = diffDaysIso(todayIso, dateStr);
  if (diff < 0) return t('due.overdue', undefined, locale);
  if (diff === 0) return t('due.today', undefined, locale);
  if (diff === 1) return t('due.tomorrow', undefined, locale);
  const [y = 1970, m = 1, d = 1] = dateStr.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const weekdayName = t(WEEKDAY_KEYS[weekday] ?? 'tasks.weekday.short.0', undefined, locale);
  return t('due.next7DayLabel', { weekday: weekdayName, month: Number(m), day: Number(d) }, locale);
}

export function formatRelativeDue(
  dueDate: string | null,
  dueTime: string | null,
  todayIso: string,
  locale?: ResolvedLocale,
): DueDisplay {
  if (!dueDate) {
    return { text: '', tone: 'none', overdueDays: 0 };
  }
  const diff = diffDaysIso(todayIso, dueDate);
  const timeSuffix = dueTime ? ` ${dueTime}` : '';

  if (diff < 0) {
    const overdueDays = Math.abs(diff);
    return {
      text: `-${overdueDays}d${timeSuffix}`,
      tone: 'overdue',
      overdueDays,
    };
  }
  if (diff === 0) {
    const todayLabel = t('due.today', undefined, locale);
    return {
      text: dueTime ? `${todayLabel} ${dueTime}` : todayLabel,
      tone: 'today',
      overdueDays: 0,
    };
  }
  if (diff === 1) {
    const tomorrowLabel = t('due.tomorrow', undefined, locale);
    return {
      text: dueTime ? `${tomorrowLabel} ${dueTime}` : tomorrowLabel,
      tone: 'future',
      overdueDays: 0,
    };
  }
  return {
    text: `${formatShortDate(dueDate, locale)}${timeSuffix}`,
    tone: 'future',
    overdueDays: 0,
  };
}

export function applyVernierOffset(
  dueDate: string | null,
  dueTime: string | null,
  offsetMinutes: number,
  todayIso: string,
): { dueDate: string; dueTime: string; isAllDay: boolean } {
  const baseDate = dueDate ?? todayIso;
  const [baseHour = 9, baseMin = 0] = (dueTime ?? '09:00').split(':').map(Number);
  const totalMinutes = baseHour * 60 + baseMin + offsetMinutes;
  const dayDelta = Math.floor(totalMinutes / 1440);
  const wrappedMinutes = ((totalMinutes % 1440) + 1440) % 1440;
  const nextHour = Math.floor(wrappedMinutes / 60);
  const nextMin = wrappedMinutes % 60;
  return {
    dueDate: addDaysIso(baseDate, dayDelta),
    dueTime: `${String(nextHour).padStart(2, '0')}:${String(nextMin).padStart(2, '0')}`,
    isAllDay: false,
  };
}

function formatMonthlySummary(rule: RepeatRule, interval: number, locale: ResolvedLocale): string {
  if (rule.calendar === 'LUNAR') {
    const lunarDay = rule.lunarDay ?? rule.byMonthDay;
    const dayText = lunarDay !== undefined ? formatLunarDay(lunarDay) : '';
    if (interval === 1) {
      return dayText
        ? t('repeat.summary.monthlyLunarDay', { day: dayText }, locale)
        : t('repeat.summary.monthlyLunar', undefined, locale);
    }
    return dayText
      ? t('repeat.summary.everyNMonthsLunarDay', { count: interval, day: dayText }, locale)
      : t('repeat.summary.everyNMonthsLunar', { count: interval }, locale);
  }
  if (rule.byMonthDay === -1) {
    return interval === 1
      ? t('repeat.summary.monthlyLastDay', undefined, locale)
      : t('repeat.summary.everyNMonthsLastDay', { count: interval }, locale);
  }
  if (rule.byMonthDay !== undefined) {
    return interval === 1
      ? t('repeat.summary.monthlyDay', { day: rule.byMonthDay }, locale)
      : t('repeat.summary.everyNMonthsDay', { count: interval, day: rule.byMonthDay }, locale);
  }
  return interval === 1
    ? t('repeat.summary.monthly', undefined, locale)
    : t('repeat.summary.everyNMonths', { count: interval }, locale);
}

function formatYearlySummary(rule: RepeatRule, interval: number, locale: ResolvedLocale): string {
  if (rule.calendar !== 'LUNAR') {
    return interval === 1
      ? t('repeat.summary.yearly', undefined, locale)
      : t('repeat.summary.everyNYears', { count: interval }, locale);
  }
  let lunarText = '';
  if (rule.lunarMonth !== undefined && rule.lunarDay !== undefined) {
    lunarText = formatLunarShort({
      month: rule.lunarMonth,
      day: rule.lunarDay,
      isLeapMonth: Boolean(rule.lunarIsLeapMonth),
    });
  } else if (rule.lunarMonth !== undefined) {
    lunarText = formatLunarMonth(rule.lunarMonth, Boolean(rule.lunarIsLeapMonth));
  }
  if (interval === 1) {
    return lunarText
      ? t('repeat.summary.yearlyLunarDate', { date: lunarText }, locale)
      : t('repeat.summary.yearlyLunar', undefined, locale);
  }
  return lunarText
    ? t('repeat.summary.everyNYearsLunarDate', { count: interval, date: lunarText }, locale)
    : t('repeat.summary.everyNYearsLunar', { count: interval }, locale);
}

export function formatRepeatSummary(rule: RepeatRule | null, locale?: ResolvedLocale): string {
  const resolvedLocale = locale ?? getLocale();
  if (!rule) return t('repeat.none', undefined, resolvedLocale);
  const interval = Math.max(1, rule.interval);
  const anchorTag =
    rule.anchor === 'COMPLETION' ? t('repeat.anchorCompletionTag', undefined, resolvedLocale) : '';

  if (rule.freq === 'DAILY') {
    const base =
      interval === 1
        ? t('repeat.summary.daily', undefined, resolvedLocale)
        : t('repeat.summary.everyNDays', { count: interval }, resolvedLocale);
    return base + anchorTag;
  }
  if (rule.freq === 'WEEKLY') {
    const sep = t('repeat.weekdaySeparator', undefined, resolvedLocale);
    const days = rule.byWeekday?.length
      ? rule.byWeekday
          .map((d) => t(WEEKDAY_KEYS[d] ?? 'tasks.weekday.short.0', undefined, resolvedLocale))
          .join(sep)
      : '';
    if (interval === 1) {
      const base = days
        ? t('repeat.summary.weeklyOn', { days }, resolvedLocale)
        : t('repeat.summary.weekly', undefined, resolvedLocale);
      return base + anchorTag;
    }
    const base = days
      ? t('repeat.summary.everyNWeeksOn', { count: interval, days }, resolvedLocale)
      : t('repeat.summary.everyNWeeks', { count: interval }, resolvedLocale);
    return base + anchorTag;
  }
  if (rule.freq === 'MONTHLY') {
    return formatMonthlySummary(rule, interval, resolvedLocale) + anchorTag;
  }
  return formatYearlySummary(rule, interval, resolvedLocale) + anchorTag;
}

export function formatTimestampCompact(ms: number): string {
  const date = new Date(ms);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  const hh = String(date.getHours()).padStart(2, '0');
  const mm = String(date.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${d} ${hh}:${mm}`;
}
