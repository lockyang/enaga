import { Lunar, LunarMonth, LunarYear, Solar } from 'lunar-typescript';

export interface LunarDate {
  year: number;
  month: number;
  day: number;
  isLeapMonth: boolean;
}

export type LunarCellLabelKind = 'festival' | 'term' | 'month' | 'day';

export interface LunarCalendarCellLabel {
  text: string;
  kind: LunarCellLabelKind;
  fullLunarText: string;
}

export const LUNAR_MIN_YEAR = 1900;
export const LUNAR_MAX_YEAR = 2100;

const YMD_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

const LUNAR_MONTH_NAMES = [
  '正月',
  '二月',
  '三月',
  '四月',
  '五月',
  '六月',
  '七月',
  '八月',
  '九月',
  '十月',
  '冬月',
  '腊月',
] as const;

const LUNAR_DAY_DIGITS = ['一', '二', '三', '四', '五', '六', '七', '八', '九', '十'] as const;

const MAJOR_LUNAR_FESTIVALS: Readonly<Record<string, string>> = {
  春节: '春节',
  元宵节: '元宵',
  端午节: '端午',
  七夕节: '七夕',
  中秋节: '中秋',
  重阳节: '重阳',
  腊八节: '腊八',
  除夕: '除夕',
};

function isValidLunarYear(year: number): boolean {
  return Number.isInteger(year) && year >= LUNAR_MIN_YEAR && year <= LUNAR_MAX_YEAR;
}

function isValidLunarMonth(month: number): boolean {
  return Number.isInteger(month) && month >= 1 && month <= 12;
}

function daysInSolarMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}

function parseSolarIso(solarIso: string): { year: number; month: number; day: number } | null {
  const match = YMD_PATTERN.exec(solarIso);
  if (!match) {
    return null;
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12) {
    return null;
  }
  if (day < 1 || day > daysInSolarMonth(year, month)) {
    return null;
  }
  return { year, month, day };
}

function formatSolarIso(year: number, month: number, day: number): string {
  const y = String(year).padStart(4, '0');
  const m = String(month).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function toLunarDate(lunar: Lunar): LunarDate | null {
  const year = lunar.getYear();
  if (!isValidLunarYear(year)) {
    return null;
  }
  const signedMonth = lunar.getMonth();
  return {
    year,
    month: Math.abs(signedMonth),
    day: lunar.getDay(),
    isLeapMonth: signedMonth < 0,
  };
}

function nextLunarMonth(
  year: number,
  month: number,
  isLeapMonth: boolean,
): { year: number; month: number; isLeapMonth: boolean } {
  if (!isLeapMonth && getLunarLeapMonth(year) === month) {
    return { year, month, isLeapMonth: true };
  }
  if (month < 12) {
    return { year, month: month + 1, isLeapMonth: false };
  }
  return { year: year + 1, month: 1, isLeapMonth: false };
}

/**
 * Returns the leap month (1..12) for `lunarYear`, or 0 if the year has no leap month
 * or is outside `[LUNAR_MIN_YEAR, LUNAR_MAX_YEAR]`.
 */
export function getLunarLeapMonth(lunarYear: number): number {
  if (!isValidLunarYear(lunarYear)) {
    return 0;
  }
  return LunarYear.fromYear(lunarYear).getLeapMonth();
}

/**
 * Returns the number of days (29 or 30) in the specified lunar month, or 0 if invalid.
 */
export function getLunarMonthDays(lunarYear: number, month: number, isLeapMonth = false): number {
  if (!isValidLunarYear(lunarYear) || !isValidLunarMonth(month)) {
    return 0;
  }
  const signedMonth = isLeapMonth ? -month : month;
  const lunarMonth = LunarMonth.fromYm(lunarYear, signedMonth);
  return lunarMonth ? lunarMonth.getDayCount() : 0;
}

/**
 * Converts a Gregorian `YYYY-MM-DD` date string to its Chinese lunar date.
 */
export function solarToLunar(solarIso: string): LunarDate | null {
  const parsed = parseSolarIso(solarIso);
  if (!parsed) {
    return null;
  }
  try {
    const lunar = Solar.fromYmd(parsed.year, parsed.month, parsed.day).getLunar();
    return toLunarDate(lunar);
  } catch {
    return null;
  }
}

/**
 * Converts a Chinese lunar date to a Gregorian `YYYY-MM-DD` date string.
 */
export function lunarToSolar(lunar: LunarDate): string | null {
  if (
    !isValidLunarYear(lunar.year) ||
    !isValidLunarMonth(lunar.month) ||
    !Number.isInteger(lunar.day) ||
    lunar.day < 1
  ) {
    return null;
  }
  const monthDays = getLunarMonthDays(lunar.year, lunar.month, lunar.isLeapMonth);
  if (monthDays === 0 || lunar.day > monthDays) {
    return null;
  }
  const signedMonth = lunar.isLeapMonth ? -lunar.month : lunar.month;
  try {
    const solar = Lunar.fromYmd(lunar.year, signedMonth, lunar.day).getSolar();
    return formatSolarIso(solar.getYear(), solar.getMonth(), solar.getDay());
  } catch {
    return null;
  }
}

/**
 * Resolves a lunar month/day rule in a specific `lunarYear` to a Gregorian `YYYY-MM-DD`.
 * Falls back from leap month to regular month when `lunarYear` lacks that leap month,
 * and clamps `lunarDay === -1` or `lunarDay > monthDays` to `monthDays`.
 */
export function resolveLunarDateInYear(params: {
  lunarYear: number;
  lunarMonth: number;
  lunarDay: number;
  isLeapMonth?: boolean | undefined;
}): string | null {
  const { lunarYear, lunarMonth, lunarDay, isLeapMonth } = params;
  if (!isValidLunarYear(lunarYear) || !isValidLunarMonth(lunarMonth)) {
    return null;
  }
  if (!Number.isInteger(lunarDay) || (lunarDay !== -1 && lunarDay < 1)) {
    return null;
  }
  const effectiveIsLeap = Boolean(isLeapMonth) && getLunarLeapMonth(lunarYear) === lunarMonth;
  const monthDays = getLunarMonthDays(lunarYear, lunarMonth, effectiveIsLeap);
  if (monthDays === 0) {
    return null;
  }
  const effectiveDay = lunarDay === -1 ? monthDays : Math.min(lunarDay, monthDays);
  return lunarToSolar({
    year: lunarYear,
    month: lunarMonth,
    day: effectiveDay,
    isLeapMonth: effectiveIsLeap,
  });
}

/**
 * Finds the earliest Gregorian `YYYY-MM-DD` on or after (or strictly after if `inclusive: false`)
 * `fromSolarIso` matching the given lunar day (and optional lunar month / leap flag).
 */
export function findNextSolarForLunar(params: {
  fromSolarIso: string;
  lunarMonth?: number | undefined;
  lunarDay: number;
  isLeapMonth?: boolean | undefined;
  inclusive?: boolean | undefined;
}): string | null {
  const { fromSolarIso, lunarMonth, lunarDay, isLeapMonth, inclusive = true } = params;
  const fromLunar = solarToLunar(fromSolarIso);
  if (!fromLunar) {
    return null;
  }
  if (!Number.isInteger(lunarDay) || (lunarDay !== -1 && lunarDay < 1)) {
    return null;
  }

  const meetsBound = (candidate: string): boolean =>
    inclusive ? candidate >= fromSolarIso : candidate > fromSolarIso;

  if (lunarMonth !== undefined) {
    if (!isValidLunarMonth(lunarMonth)) {
      return null;
    }
    for (let year = fromLunar.year; year <= LUNAR_MAX_YEAR; year += 1) {
      const candidate = resolveLunarDateInYear({
        lunarYear: year,
        lunarMonth,
        lunarDay,
        isLeapMonth,
      });
      if (candidate !== null && meetsBound(candidate)) {
        return candidate;
      }
    }
    return null;
  }

  let cursor = {
    year: fromLunar.year,
    month: fromLunar.month,
    isLeapMonth: fromLunar.isLeapMonth,
  };
  while (cursor.year <= LUNAR_MAX_YEAR) {
    const monthDays = getLunarMonthDays(cursor.year, cursor.month, cursor.isLeapMonth);
    if (monthDays > 0) {
      const effectiveDay = lunarDay === -1 ? monthDays : Math.min(lunarDay, monthDays);
      const candidate = lunarToSolar({
        year: cursor.year,
        month: cursor.month,
        day: effectiveDay,
        isLeapMonth: cursor.isLeapMonth,
      });
      if (candidate !== null && meetsBound(candidate)) {
        return candidate;
      }
    }
    cursor = nextLunarMonth(cursor.year, cursor.month, cursor.isLeapMonth);
  }
  return null;
}

/**
 * Formats a lunar month number (1..12) to traditional Chinese text (正月..腊月, prefixed by 闰 if leap).
 */
export function formatLunarMonth(month: number, isLeapMonth = false): string {
  const name = isValidLunarMonth(month) ? (LUNAR_MONTH_NAMES[month - 1] ?? '') : '';
  if (!name) {
    return '';
  }
  return isLeapMonth ? `闰${name}` : name;
}

/**
 * Formats a lunar day (1..30, or -1 for end of month) to traditional Chinese text.
 */
export function formatLunarDay(day: number): string {
  if (day === -1) {
    return '月末';
  }
  if (!Number.isInteger(day) || day < 1 || day > 30) {
    return '';
  }
  if (day <= 10) {
    return `初${LUNAR_DAY_DIGITS[day - 1] ?? ''}`;
  }
  if (day < 20) {
    return `十${LUNAR_DAY_DIGITS[day - 11] ?? ''}`;
  }
  if (day === 20) {
    return '二十';
  }
  if (day < 30) {
    return `廿${LUNAR_DAY_DIGITS[day - 21] ?? ''}`;
  }
  return '三十';
}

/**
 * Formats a lunar month and day compactly (e.g. 八月十五, 腊月廿九, 闰四月初三, 腊月末).
 */
export function formatLunarShort(lunar: Pick<LunarDate, 'month' | 'day' | 'isLeapMonth'>): string {
  const monthText = formatLunarMonth(lunar.month, lunar.isLeapMonth);
  if (!monthText) {
    return '';
  }
  if (lunar.day === -1) {
    return `${monthText}末`;
  }
  const dayText = formatLunarDay(lunar.day);
  return dayText ? `${monthText}${dayText}` : '';
}

/**
 * Returns the compact display label for a calendar cell:
 * priority: major lunar festival > 24 solar term > lunar month start > lunar day.
 */
export function getLunarCalendarCellLabel(solarIso: string): LunarCalendarCellLabel | null {
  const parsed = parseSolarIso(solarIso);
  if (!parsed) {
    return null;
  }
  let lunar: Lunar;
  try {
    lunar = Solar.fromYmd(parsed.year, parsed.month, parsed.day).getLunar();
  } catch {
    return null;
  }
  const lunarDate = toLunarDate(lunar);
  if (!lunarDate) {
    return null;
  }
  const fullLunarText = `农历${formatLunarShort(lunarDate)}`;

  for (const festival of lunar.getFestivals()) {
    const compact = MAJOR_LUNAR_FESTIVALS[festival];
    if (compact !== undefined) {
      return { text: compact, kind: 'festival', fullLunarText };
    }
  }

  const jieQi = lunar.getJieQi();
  if (jieQi.length > 0) {
    return { text: jieQi, kind: 'term', fullLunarText };
  }

  if (lunarDate.day === 1) {
    return {
      text: formatLunarMonth(lunarDate.month, lunarDate.isLeapMonth),
      kind: 'month',
      fullLunarText,
    };
  }

  return {
    text: formatLunarDay(lunarDate.day),
    kind: 'day',
    fullLunarText,
  };
}
