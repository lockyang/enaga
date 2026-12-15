import {
  findNextSolarForLunar,
  formatLunarDay,
  formatLunarShort,
  resolveLunarDateInYear,
  solarToLunar,
} from './lunar';
import type { NlpCandidate } from './nlpPatterns';
import type { RepeatRule } from './types';

const CN_DIGIT_MAP: Record<string, number> = {
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
};

const LUNAR_MONTH_MAP: Record<string, number> = {
  正: 1,
  一: 1,
  二: 2,
  三: 3,
  四: 4,
  五: 5,
  六: 6,
  七: 7,
  八: 8,
  九: 9,
  十: 10,
  冬: 11,
  十一: 11,
  腊: 12,
  十二: 12,
};

const LUNAR_PREFIX = '(?:农历|阴历)';
const LUNAR_MONTH_SRC = '(正|冬|腊|十一|十二|[一二三四五六七八九十]|1[0-2]|0?[1-9])';
const CN_LUNAR_DAY_SRC =
  '初[一二三四五六七八九十]|十[一二三四五六七八九]|二十[一二三四五六七八九]?|廿[一二三四五六七八九]?|三十';
const LUNAR_DAY_SRC = `(${CN_LUNAR_DAY_SRC}|最后一天|(?:[12]\\d|30|0?[1-9])(?!\\d)[日号]?)`;

const YEARLY_LUNAR_DATE_RE = new RegExp(
  `(?:每年\\s*${LUNAR_PREFIX}|${LUNAR_PREFIX}\\s*每年)\\s*(闰)?${LUNAR_MONTH_SRC}月${LUNAR_DAY_SRC}`,
  'g',
);
const YEARLY_LUNAR_CHUXI_RE = new RegExp(
  `(?:每年\\s*${LUNAR_PREFIX}|${LUNAR_PREFIX}\\s*每年)\\s*除夕`,
  'g',
);
const MONTHLY_EXPLICIT_LUNAR_RE = new RegExp(
  `(?:每月\\s*${LUNAR_PREFIX}|${LUNAR_PREFIX}\\s*每月)\\s*${LUNAR_DAY_SRC}`,
  'g',
);
const MONTHLY_CN_LUNAR_RE = new RegExp(`每月(${CN_LUNAR_DAY_SRC})`, 'g');
const SINGLE_LUNAR_DATE_RE = new RegExp(
  `(?:(今年|明年)\\s*)?${LUNAR_PREFIX}(闰)?${LUNAR_MONTH_SRC}月${LUNAR_DAY_SRC}`,
  'g',
);
const SINGLE_LUNAR_CHUXI_RE = new RegExp(`(?:(今年|明年)\\s*)?${LUNAR_PREFIX}除夕`, 'g');

function toSolarIso(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, '0');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function collectLunarMatches(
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

function parseLunarMonthToken(token: string | undefined): number | null {
  if (!token) return null;
  const mapped = LUNAR_MONTH_MAP[token];
  if (mapped !== undefined) return mapped;
  if (/^\d{1,2}$/.test(token)) {
    const num = Number.parseInt(token, 10);
    return num >= 1 && num <= 12 ? num : null;
  }
  return null;
}

function parseLunarDayToken(token: string | undefined): number | null {
  if (!token) return null;
  if (token === '最后一天') return -1;

  const strippedNumeric = token.replace(/[日号]$/, '');
  if (/^\d{1,2}$/.test(strippedNumeric)) {
    const num = Number.parseInt(strippedNumeric, 10);
    return num >= 1 && num <= 30 ? num : null;
  }

  if (token.startsWith('初') && token.length === 2) {
    return CN_DIGIT_MAP[token[1] ?? ''] ?? null;
  }
  if (token.startsWith('十') && token.length === 2) {
    const digit = CN_DIGIT_MAP[token[1] ?? ''];
    return digit !== undefined && digit >= 1 && digit <= 9 ? 10 + digit : null;
  }
  if (token === '二十' || token === '廿') {
    return 20;
  }
  if (token.startsWith('二十') && token.length === 3) {
    const digit = CN_DIGIT_MAP[token[2] ?? ''];
    return digit !== undefined && digit >= 1 && digit <= 9 ? 20 + digit : null;
  }
  if (token.startsWith('廿') && token.length === 2) {
    const digit = CN_DIGIT_MAP[token[1] ?? ''];
    return digit !== undefined && digit >= 1 && digit <= 9 ? 20 + digit : null;
  }
  if (token === '三十') {
    return 30;
  }
  return null;
}

function makeLunarRepeatCandidate(
  match: RegExpExecArray,
  label: string,
  repeatValue: RepeatRule,
  dateValue: string | null,
): NlpCandidate {
  const candidate: NlpCandidate = {
    kind: 'repeat',
    rawText: match[0],
    start: match.index,
    end: match.index + match[0].length,
    label,
    repeatValue,
  };
  if (dateValue !== null) {
    candidate.dateValue = dateValue;
  }
  return candidate;
}

function makeLunarDateCandidate(
  match: RegExpExecArray,
  dateValue: string,
  month: number,
  day: number,
  isLeapMonth: boolean,
): NlpCandidate {
  return {
    kind: 'date',
    rawText: match[0],
    start: match.index,
    end: match.index + match[0].length,
    label: dateValue,
    dateValue,
    dateMeta: {
      kind: 'explicit',
      lunar: { month, day, isLeapMonth },
    },
  };
}

function extractYearlyLunarRepeats(input: string, refIso: string): NlpCandidate[] {
  const dateMatches = collectLunarMatches(input, YEARLY_LUNAR_DATE_RE, (m) => {
    const isLeapMonth = m[1] === '闰';
    const lunarMonth = parseLunarMonthToken(m[2]);
    const lunarDay = parseLunarDayToken(m[3]);
    if (lunarMonth === null || lunarDay === null) return null;

    const dateValue = findNextSolarForLunar({
      fromSolarIso: refIso,
      lunarMonth,
      lunarDay,
      isLeapMonth,
    });
    const label = `每年农历${formatLunarShort({ month: lunarMonth, day: lunarDay, isLeapMonth })}`;
    return makeLunarRepeatCandidate(
      m,
      label,
      {
        freq: 'YEARLY',
        interval: 1,
        calendar: 'LUNAR',
        lunarMonth,
        lunarDay,
        lunarIsLeapMonth: isLeapMonth,
        anchor: 'SCHEDULE',
      },
      dateValue,
    );
  });

  const chuxiMatches = collectLunarMatches(input, YEARLY_LUNAR_CHUXI_RE, (m) => {
    const dateValue = findNextSolarForLunar({
      fromSolarIso: refIso,
      lunarMonth: 12,
      lunarDay: -1,
      isLeapMonth: false,
    });
    return makeLunarRepeatCandidate(
      m,
      '每年农历除夕',
      {
        freq: 'YEARLY',
        interval: 1,
        calendar: 'LUNAR',
        lunarMonth: 12,
        lunarDay: -1,
        lunarIsLeapMonth: false,
        anchor: 'SCHEDULE',
      },
      dateValue,
    );
  });

  return [...dateMatches, ...chuxiMatches];
}

function buildMonthlyLunarCandidate(
  match: RegExpExecArray,
  dayToken: string | undefined,
  refIso: string,
): NlpCandidate | null {
  const lunarDay = parseLunarDayToken(dayToken);
  if (lunarDay === null) return null;
  const dateValue = findNextSolarForLunar({
    fromSolarIso: refIso,
    lunarDay,
  });
  const label = lunarDay === -1 ? '每月农历最后一天' : `每月农历${formatLunarDay(lunarDay)}`;
  return makeLunarRepeatCandidate(
    match,
    label,
    {
      freq: 'MONTHLY',
      interval: 1,
      calendar: 'LUNAR',
      lunarDay,
      anchor: 'SCHEDULE',
    },
    dateValue,
  );
}

function extractMonthlyLunarRepeats(input: string, refIso: string): NlpCandidate[] {
  const explicitMatches = collectLunarMatches(input, MONTHLY_EXPLICIT_LUNAR_RE, (m) =>
    buildMonthlyLunarCandidate(m, m[1], refIso),
  );
  const cnMatches = collectLunarMatches(input, MONTHLY_CN_LUNAR_RE, (m) =>
    buildMonthlyLunarCandidate(m, m[1], refIso),
  );
  return [...explicitMatches, ...cnMatches];
}

function resolveSingleLunarSolar(
  refIso: string,
  yearPrefix: string | undefined,
  lunarMonth: number,
  lunarDay: number,
  isLeapMonth: boolean,
): string | null {
  if (yearPrefix === '今年' || yearPrefix === '明年') {
    const refLunar = solarToLunar(refIso);
    if (!refLunar) return null;
    const targetYear = yearPrefix === '明年' ? refLunar.year + 1 : refLunar.year;
    return resolveLunarDateInYear({
      lunarYear: targetYear,
      lunarMonth,
      lunarDay,
      isLeapMonth,
    });
  }
  return findNextSolarForLunar({
    fromSolarIso: refIso,
    lunarMonth,
    lunarDay,
    isLeapMonth,
  });
}

function extractSingleLunarDates(input: string, refIso: string): NlpCandidate[] {
  const dateMatches = collectLunarMatches(input, SINGLE_LUNAR_DATE_RE, (m) => {
    const isLeapMonth = m[2] === '闰';
    const lunarMonth = parseLunarMonthToken(m[3]);
    const lunarDay = parseLunarDayToken(m[4]);
    if (lunarMonth === null || lunarDay === null) return null;
    const dateValue = resolveSingleLunarSolar(refIso, m[1], lunarMonth, lunarDay, isLeapMonth);
    if (dateValue === null) return null;
    return makeLunarDateCandidate(m, dateValue, lunarMonth, lunarDay, isLeapMonth);
  });

  const chuxiMatches = collectLunarMatches(input, SINGLE_LUNAR_CHUXI_RE, (m) => {
    const dateValue = resolveSingleLunarSolar(refIso, m[1], 12, -1, false);
    if (dateValue === null) return null;
    return makeLunarDateCandidate(m, dateValue, 12, -1, false);
  });

  return [...dateMatches, ...chuxiMatches];
}

/**
 * Extracts Chinese lunar repeat rules (yearly and monthly) and single lunar date candidates.
 */
export function extractLunarCandidates(input: string, ref: Date): NlpCandidate[] {
  const refIso = toSolarIso(ref);
  return [
    ...extractYearlyLunarRepeats(input, refIso),
    ...extractMonthlyLunarRepeats(input, refIso),
    ...extractSingleLunarDates(input, refIso),
  ];
}
