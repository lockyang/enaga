import { formatLunarDay, formatLunarMonth, formatLunarShort } from '../../core/lunar';
import type { RepeatRule } from '../../core/types';

export type DueTone = 'overdue' | 'today' | 'future' | 'none';

export interface DueDisplay {
  text: string;
  tone: DueTone;
  overdueDays: number;
}

const WEEKDAY_LABELS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'] as const;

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

export function formatShortDate(dateStr: string): string {
  const [, month = '01', day = '01'] = dateStr.split('-');
  return `${Number(month)}月${Number(day)}日`;
}

export function getNext7DaysGroupLabel(dateStr: string, todayIso: string): string {
  const diff = diffDaysIso(todayIso, dateStr);
  if (diff < 0) return '已过期';
  if (diff === 0) return '今天';
  if (diff === 1) return '明天';
  const [y = 1970, m = 1, d = 1] = dateStr.split('-').map(Number);
  const weekday = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  const weekdayName = WEEKDAY_LABELS[weekday] ?? '';
  return `${weekdayName} · ${Number(m)}/${Number(d)}`;
}

export function formatRelativeDue(
  dueDate: string | null,
  dueTime: string | null,
  todayIso: string,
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
    return {
      text: dueTime ? `今天 ${dueTime}` : '今天',
      tone: 'today',
      overdueDays: 0,
    };
  }
  if (diff === 1) {
    return {
      text: dueTime ? `明天 ${dueTime}` : '明天',
      tone: 'future',
      overdueDays: 0,
    };
  }
  return {
    text: `${formatShortDate(dueDate)}${timeSuffix}`,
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

export function formatRepeatSummary(rule: RepeatRule | null): string {
  if (!rule) return '不重复';
  const interval = Math.max(1, rule.interval);
  const anchorTag = rule.anchor === 'COMPLETION' ? '（完成后）' : '';

  if (rule.freq === 'DAILY') {
    return (interval === 1 ? '每天' : `每 ${interval} 天`) + anchorTag;
  }
  if (rule.freq === 'WEEKLY') {
    const days = rule.byWeekday?.length
      ? ` ${rule.byWeekday.map((d) => WEEKDAY_LABELS[d] ?? '').join('、')}`
      : '';
    return (interval === 1 ? `每周${days}` : `每 ${interval} 周${days}`) + anchorTag;
  }
  if (rule.freq === 'MONTHLY') {
    if (rule.calendar === 'LUNAR') {
      const lunarDay = rule.lunarDay ?? rule.byMonthDay;
      const dayText = lunarDay !== undefined ? formatLunarDay(lunarDay) : '';
      const prefix = interval === 1 ? '每月' : `每 ${interval} 个月`;
      return `${prefix}${dayText ? ` 农历${dayText}` : ' 农历'}${anchorTag}`;
    }
    const dayText =
      rule.byMonthDay === -1 ? '月末' : rule.byMonthDay !== undefined ? `${rule.byMonthDay}日` : '';
    return (interval === 1 ? `每月${dayText}` : `每 ${interval} 个月${dayText}`) + anchorTag;
  }
  if (rule.calendar === 'LUNAR') {
    const prefix = interval === 1 ? '每年' : `每 ${interval} 年`;
    if (rule.lunarMonth !== undefined && rule.lunarDay !== undefined) {
      const short = formatLunarShort({
        month: rule.lunarMonth,
        day: rule.lunarDay,
        isLeapMonth: Boolean(rule.lunarIsLeapMonth),
      });
      return `${prefix}${short ? ` 农历${short}` : ' 农历'}${anchorTag}`;
    }
    if (rule.lunarMonth !== undefined) {
      const monthText = formatLunarMonth(rule.lunarMonth, Boolean(rule.lunarIsLeapMonth));
      return `${prefix}${monthText ? ` 农历${monthText}` : ' 农历'}${anchorTag}`;
    }
    return `${prefix} 农历${anchorTag}`;
  }
  return (interval === 1 ? '每年' : `每 ${interval} 年`) + anchorTag;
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
