import { getLocale } from '../i18n/core';
import { t } from '../i18n/translate';
import { extractLunarCandidates } from './nlpLunarPatterns';
import { extractTimeCandidates } from './nlpTimePatterns';
import type { Priority, RepeatRule } from './types';

export { extractLunarCandidates, extractTimeCandidates };

export type NlpChipKind = 'date' | 'time' | 'priority' | 'tag' | 'list' | 'repeat' | 'meridiem';

export interface NlpLunarMeta {
  month: number;
  day: number;
  isLeapMonth: boolean;
}

export interface NlpDateMeta {
  kind: 'weekday' | 'relative' | 'explicit';
  weekday?: number;
  weekPrefix?: 'this' | 'next' | 'none';
  lunar?: NlpLunarMeta;
}

export interface NlpTimeMeta {
  rawHour: number;
  minute: number;
  hasExplicitMeridiem: boolean;
  hasLeadingZero: boolean;
  requiresDateContext?: boolean;
}

export interface NlpCandidate {
  kind: NlpChipKind;
  rawText: string;
  start: number;
  end: number;
  label: string;
  dateValue?: string;
  timeValue?: string;
  priorityValue?: Priority;
  tagValue?: string;
  listValue?: string;
  repeatValue?: RepeatRule;
  meridiemValue?: 'am' | 'pm';
  dateMeta?: NlpDateMeta;
  timeMeta?: NlpTimeMeta;
}

const CN_WEEKDAY_MAP: Record<string, number> = {
  日: 0,
  天: 0,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
};

const EN_WEEKDAY_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  mon: 1,
  monday: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  wed: 3,
  wednesday: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  fri: 5,
  friday: 5,
  sat: 6,
  saturday: 6,
};

const PRIORITY_LABEL_KEYS = {
  0: 'nlp.priority.none',
  1: 'nlp.priority.low',
  2: 'nlp.priority.medium',
  3: 'nlp.priority.high',
} as const satisfies Record<Priority, string>;

const PRIORITY_KEYWORD_MAP: Record<string, Priority> = {
  '!高': 3,
  '!重要': 3,
  '!3': 3,
  '!!!': 3,
  '!high': 3,
  '!中': 2,
  '!2': 2,
  '!!': 2,
  '!med': 2,
  '!medium': 2,
  '!低': 1,
  '!1': 1,
  '!': 1,
  '!low': 1,
  '!无': 0,
  '!0': 0,
  '!none': 0,
};

export function formatDateIso(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + days);
}

function isValidYmd(year: number, month: number, day: number): boolean {
  if (month < 1 || month > 12 || day < 1) return false;
  return day <= new Date(year, month, 0).getDate();
}

function resolveMonthDay(ref: Date, month: number, day: number): string | null {
  if (month < 1 || month > 12 || day < 1) return null;
  const refYear = ref.getFullYear();
  const refDateOnly = new Date(refYear, ref.getMonth(), ref.getDate());
  let candidateYear = refYear;
  if (isValidYmd(candidateYear, month, day)) {
    if (new Date(candidateYear, month - 1, day).getTime() < refDateOnly.getTime()) {
      candidateYear += 1;
    }
  } else {
    candidateYear += 1;
  }
  if (!isValidYmd(candidateYear, month, day)) return null;
  return formatDateIso(new Date(candidateYear, month - 1, day));
}

function makeDateCandidate(
  m: RegExpExecArray,
  dateValue: string,
  dateMeta: NlpDateMeta,
): NlpCandidate {
  return {
    kind: 'date',
    rawText: m[0],
    start: m.index,
    end: m.index + m[0].length,
    label: dateValue,
    dateValue,
    dateMeta,
  };
}

function collectMatches(
  input: string,
  pattern: RegExp,
  onMatch: (match: RegExpExecArray) => NlpCandidate | null,
): NlpCandidate[] {
  const results: NlpCandidate[] = [];
  pattern.lastIndex = 0;
  let match: RegExpExecArray | null = pattern.exec(input);
  while (match !== null) {
    const candidate = onMatch(match);
    if (candidate !== null) results.push(candidate);
    if (match[0].length === 0) pattern.lastIndex += 1;
    match = pattern.exec(input);
  }
  return results;
}

function extractRelativeDateCandidates(input: string, ref: Date): NlpCandidate[] {
  const out: NlpCandidate[] = [];
  const relativeOffsets: Array<[RegExp, number]> = [
    [/今天|今日|\btoday\b/gi, 0],
    [/明天|明日|\btomorrow\b|\btmr\b/gi, 1],
    [/后天/g, 2],
    [/大后天/g, 3],
  ];

  for (const [regex, offset] of relativeOffsets) {
    const resolved = formatDateIso(addDays(ref, offset));
    out.push(
      ...collectMatches(input, regex, (m) => makeDateCandidate(m, resolved, { kind: 'relative' })),
    );
  }

  const monthEnd = formatDateIso(new Date(ref.getFullYear(), ref.getMonth() + 1, 0));
  out.push(
    ...collectMatches(input, /月底/g, (m) => makeDateCandidate(m, monthEnd, { kind: 'relative' })),
  );
  out.push(
    ...collectMatches(input, /\bin\s+(\d+)\s+days?\b/gi, (m) => {
      const days = Number.parseInt(m[1] ?? '', 10);
      return Number.isFinite(days)
        ? makeDateCandidate(m, formatDateIso(addDays(ref, days)), { kind: 'relative' })
        : null;
    }),
  );
  return out;
}

function resolveCnWeekdayCandidate(
  m: RegExpExecArray,
  prefix: string | undefined,
  dayChar: string | undefined,
  ref: Date,
  refDay: number,
  refMonIndex: number,
): NlpCandidate | null {
  const targetDay = dayChar !== undefined ? CN_WEEKDAY_MAP[dayChar] : undefined;
  if (prefix === undefined || targetDay === undefined) return null;
  const targetMonIndex = (targetDay + 6) % 7;
  let offset: number;
  let weekPrefix: NlpDateMeta['weekPrefix'] = 'none';
  if (prefix === '本周' || prefix === '这周') {
    offset = targetMonIndex - refMonIndex;
    weekPrefix = 'this';
  } else if (prefix === '下周') {
    offset = 7 - refMonIndex + targetMonIndex;
    weekPrefix = 'next';
  } else {
    offset = (targetDay - refDay + 7) % 7;
  }
  return makeDateCandidate(m, formatDateIso(addDays(ref, offset)), {
    kind: 'weekday',
    weekday: targetDay,
    weekPrefix,
  });
}

function extractWeekdayDateCandidates(input: string, ref: Date): NlpCandidate[] {
  const refDay = ref.getDay();
  const refMonIndex = (refDay + 6) % 7;

  const spacedCnMatches = collectMatches(
    input,
    /(本周|这周|下周)\s+(?:星期|周)([一二三四五六日天])/g,
    (m) => resolveCnWeekdayCandidate(m, m[1], m[2], ref, refDay, refMonIndex),
  );

  const cnMatches = collectMatches(input, /(本周|这周|下周|星期|周)([一二三四五六日天])/g, (m) =>
    resolveCnWeekdayCandidate(m, m[1], m[2], ref, refDay, refMonIndex),
  );

  const enMatches = collectMatches(
    input,
    /\bnext\s+(monday|mon|tuesday|tues|tue|wednesday|wed|thursday|thurs|thu|friday|fri|saturday|sat|sunday|sun)\b/gi,
    (m) => {
      const word = m[1]?.toLowerCase();
      const targetDay = word !== undefined ? EN_WEEKDAY_MAP[word] : undefined;
      if (targetDay === undefined) return null;
      const offset = 7 - refMonIndex + ((targetDay + 6) % 7);
      return makeDateCandidate(m, formatDateIso(addDays(ref, offset)), {
        kind: 'weekday',
        weekday: targetDay,
        weekPrefix: 'next',
      });
    },
  );

  return [...spacedCnMatches, ...cnMatches, ...enMatches];
}

function extractExplicitDateCandidates(input: string, ref: Date): NlpCandidate[] {
  const isoMatches = collectMatches(input, /(?<!\d)(\d{4})-(\d{1,2})-(\d{1,2})(?!\d)/g, (m) => {
    const year = Number.parseInt(m[1] ?? '', 10);
    const month = Number.parseInt(m[2] ?? '', 10);
    const day = Number.parseInt(m[3] ?? '', 10);
    if (!isValidYmd(year, month, day)) return null;
    return makeDateCandidate(m, formatDateIso(new Date(year, month - 1, day)), {
      kind: 'explicit',
    });
  });

  const cnMatches = collectMatches(input, /(?<!\d)(\d{1,2})月(\d{1,2})[日号]/g, (m) => {
    const resolved = resolveMonthDay(
      ref,
      Number.parseInt(m[1] ?? '', 10),
      Number.parseInt(m[2] ?? '', 10),
    );
    return resolved !== null ? makeDateCandidate(m, resolved, { kind: 'explicit' }) : null;
  });

  const slashMatches = collectMatches(input, /(?<![\d/])(\d{1,2})\/(\d{1,2})(?![\d/])/g, (m) => {
    const resolved = resolveMonthDay(
      ref,
      Number.parseInt(m[1] ?? '', 10),
      Number.parseInt(m[2] ?? '', 10),
    );
    return resolved !== null ? makeDateCandidate(m, resolved, { kind: 'explicit' }) : null;
  });

  return [...isoMatches, ...cnMatches, ...slashMatches];
}

export function extractPriorityCandidates(input: string): NlpCandidate[] {
  const namedMatches = collectMatches(
    input,
    /(?<!!)(!(?:重要|高|high|medium|med|中|低|low|无|none|[0-3]))(?=$|[\s#~!.,;，。；])/gi,
    (m) => {
      const token = m[1];
      const priority = token !== undefined ? PRIORITY_KEYWORD_MAP[token.toLowerCase()] : undefined;
      if (token === undefined || priority === undefined) return null;
      return {
        kind: 'priority',
        rawText: token,
        start: m.index,
        end: m.index + token.length,
        label: t(PRIORITY_LABEL_KEYS[priority]),
        priorityValue: priority,
      };
    },
  );

  const bangMatches = collectMatches(input, /(?:^|\s)(!!!|!!|!)(?=$|\s)/g, (m) => {
    const bangs = m[1];
    const priority = bangs !== undefined ? PRIORITY_KEYWORD_MAP[bangs] : undefined;
    if (bangs === undefined || priority === undefined) return null;
    const start = m.index + m[0].indexOf(bangs);
    return {
      kind: 'priority',
      rawText: bangs,
      start,
      end: start + bangs.length,
      label: t(PRIORITY_LABEL_KEYS[priority]),
      priorityValue: priority,
    };
  });

  return [...namedMatches, ...bangMatches];
}

function buildRepeatCandidate(
  rawText: string,
  start: number,
  label: string,
  repeatValue: RepeatRule,
): NlpCandidate {
  return { kind: 'repeat', rawText, start, end: start + rawText.length, label, repeatValue };
}

function getWeekdayText(weekday: number): string {
  const idx = (weekday >= 0 && weekday <= 6 ? weekday : 0) as 0 | 1 | 2 | 3 | 4 | 5 | 6;
  return t(
    getLocale() === 'zh-CN'
      ? (`repeat.weekdayMini.${idx}` as const)
      : (`tasks.weekday.short.${idx}` as const),
  );
}

function makeWeeklyRepeat(m: RegExpExecArray, interval: number): NlpCandidate {
  const weekdayChar = m[1];
  const weekday = weekdayChar !== undefined ? CN_WEEKDAY_MAP[weekdayChar] : undefined;
  const rule: RepeatRule =
    weekday !== undefined
      ? { freq: 'WEEKLY', interval, byWeekday: [weekday], anchor: 'SCHEDULE' }
      : { freq: 'WEEKLY', interval, anchor: 'SCHEDULE' };
  const label =
    weekday !== undefined
      ? t(interval === 2 ? 'nlp.repeat.biweeklyOn' : 'nlp.repeat.weeklyOn', {
          weekday: getWeekdayText(weekday),
        })
      : t(interval === 2 ? 'nlp.repeat.biweekly' : 'nlp.repeat.weekly');
  return buildRepeatCandidate(m[0], m.index, label, rule);
}

export function extractRepeatCandidates(input: string): NlpCandidate[] {
  const daily = collectMatches(input, /每天|每日|\bevery\s+day\b|\bdaily\b/gi, (m) =>
    buildRepeatCandidate(m[0], m.index, t('nlp.repeat.daily'), {
      freq: 'DAILY',
      interval: 1,
      anchor: 'SCHEDULE',
    }),
  );
  const weekday = collectMatches(input, /每个工作日|(?<!非)工作日|\bevery\s+weekday\b/gi, (m) =>
    buildRepeatCandidate(m[0], m.index, t('nlp.repeat.weekday'), {
      freq: 'WEEKLY',
      interval: 1,
      byWeekday: [1, 2, 3, 4, 5],
      anchor: 'SCHEDULE',
    }),
  );
  const weekly = collectMatches(
    input,
    /每周([一二三四五六日天])?|\bevery\s+week\b|\bweekly\b/gi,
    (m) => makeWeeklyRepeat(m, 1),
  );
  const biweekly = collectMatches(
    input,
    /每两周([一二三四五六日天])?|\bevery\s+2\s+weeks\b|\bbiweekly\b/gi,
    (m) => makeWeeklyRepeat(m, 2),
  );
  const monthly = collectMatches(
    input,
    /每月(?:(最后一天)|([1-9]|[12]\d|3[01])[日号])?|\bevery\s+month\b|\bmonthly\b/gi,
    (m) => {
      if (m[1] !== undefined) {
        return buildRepeatCandidate(m[0], m.index, t('nlp.repeat.monthlyLastDay'), {
          freq: 'MONTHLY',
          interval: 1,
          byMonthDay: -1,
          anchor: 'SCHEDULE',
        });
      }
      if (m[2] !== undefined) {
        const day = Number.parseInt(m[2], 10);
        return buildRepeatCandidate(m[0], m.index, t('nlp.repeat.monthlyOnDay', { day }), {
          freq: 'MONTHLY',
          interval: 1,
          byMonthDay: day,
          anchor: 'SCHEDULE',
        });
      }
      return buildRepeatCandidate(m[0], m.index, t('nlp.repeat.monthly'), {
        freq: 'MONTHLY',
        interval: 1,
        anchor: 'SCHEDULE',
      });
    },
  );
  const yearly = collectMatches(input, /每年|\bevery\s+year\b|\byearly\b/gi, (m) =>
    buildRepeatCandidate(m[0], m.index, t('nlp.repeat.yearly'), {
      freq: 'YEARLY',
      interval: 1,
      anchor: 'SCHEDULE',
    }),
  );
  return [...daily, ...weekday, ...weekly, ...biweekly, ...monthly, ...yearly];
}

export function extractMeridiemDirectiveCandidates(input: string): NlpCandidate[] {
  return collectMatches(
    input,
    /(?<![A-Za-z_+])(\+(?:pm|am|下午|上午))(?=$|[\s#~!.,;，。；])/gi,
    (m) => {
      const token = m[1];
      if (!token) return null;
      const lower = token.toLowerCase();
      const meridiemValue: 'am' | 'pm' = lower === '+pm' || lower === '+下午' ? 'pm' : 'am';
      return {
        kind: 'meridiem',
        rawText: token,
        start: m.index,
        end: m.index + token.length,
        label: t(meridiemValue === 'pm' ? 'nlp.meridiem.pm' : 'nlp.meridiem.am'),
        meridiemValue,
      };
    },
  );
}

export function extractAllCandidates(input: string, ref: Date): NlpCandidate[] {
  const tags = collectMatches(input, /#([^\s#~!]+)/g, (m) => {
    const tag = m[1];
    return tag !== undefined
      ? {
          kind: 'tag',
          rawText: m[0],
          start: m.index,
          end: m.index + m[0].length,
          label: m[0],
          tagValue: tag,
        }
      : null;
  });
  const lists = collectMatches(input, /~([^\s#~!]+)/g, (m) => {
    const listName = m[1];
    return listName !== undefined
      ? {
          kind: 'list',
          rawText: m[0],
          start: m.index,
          end: m.index + m[0].length,
          label: m[0],
          listValue: listName,
        }
      : null;
  });
  return [
    ...tags,
    ...lists,
    ...extractMeridiemDirectiveCandidates(input),
    ...extractLunarCandidates(input, ref),
    ...extractRepeatCandidates(input),
    ...extractPriorityCandidates(input),
    ...extractRelativeDateCandidates(input, ref),
    ...extractWeekdayDateCandidates(input, ref),
    ...extractExplicitDateCandidates(input, ref),
    ...extractTimeCandidates(input),
  ];
}
