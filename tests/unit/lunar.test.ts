import { describe, expect, it } from 'vitest';
import {
  findNextSolarForLunar,
  formatLunarDay,
  formatLunarMonth,
  formatLunarShort,
  getLunarCalendarCellLabel,
  getLunarLeapMonth,
  getLunarMonthDays,
  LUNAR_MAX_YEAR,
  LUNAR_MIN_YEAR,
  lunarToSolar,
  resolveLunarDateInYear,
  solarToLunar,
} from '../../src/core/lunar';

function addUtcDays(iso: string, days: number): string {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y!, m! - 1, d! + days));
  return `${String(dt.getUTCFullYear()).padStart(4, '0')}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}-${String(dt.getUTCDate()).padStart(2, '0')}`;
}

describe('lunar calendar engine', () => {
  it('exposes supported bounds and rejects out-of-range or invalid dates', () => {
    expect(LUNAR_MIN_YEAR).toBe(1900);
    expect(LUNAR_MAX_YEAR).toBe(2100);

    expect(solarToLunar('1900-01-31')).toEqual({
      year: 1900,
      month: 1,
      day: 1,
      isLeapMonth: false,
    });
    expect(solarToLunar('1900-01-30')).toBeNull();
    expect(solarToLunar('2101-01-28')).toEqual({
      year: 2100,
      month: 12,
      day: 29,
      isLeapMonth: false,
    });
    expect(solarToLunar('2101-01-29')).toBeNull();

    expect(solarToLunar('2026-02-30')).toBeNull();
    expect(solarToLunar('not-a-date')).toBeNull();
    expect(lunarToSolar({ year: 1899, month: 12, day: 30, isLeapMonth: false })).toBeNull();
    expect(lunarToSolar({ year: 2101, month: 1, day: 1, isLeapMonth: false })).toBeNull();
    expect(lunarToSolar({ year: 2026, month: 6, day: 1, isLeapMonth: true })).toBeNull();
    expect(lunarToSolar({ year: 2025, month: 12, day: 30, isLeapMonth: false })).toBeNull();
    expect(getLunarLeapMonth(1899)).toBe(0);
    expect(getLunarMonthDays(2026, 6, true)).toBe(0);
  });

  it('matches known leap months, month lengths, and Spring Festival / Mid-Autumn / Chuxi dates', () => {
    expect(getLunarLeapMonth(2023)).toBe(2);
    expect(getLunarLeapMonth(2024)).toBe(0);
    expect(getLunarLeapMonth(2025)).toBe(6);
    expect(getLunarLeapMonth(2026)).toBe(0);
    expect(getLunarLeapMonth(2028)).toBe(5);
    expect(getLunarLeapMonth(2033)).toBe(11);

    expect(getLunarMonthDays(2023, 12, false)).toBe(30);
    expect(getLunarMonthDays(2024, 12, false)).toBe(29);
    expect(getLunarMonthDays(2025, 6, true)).toBe(29);
    expect(getLunarMonthDays(2029, 12, false)).toBe(30);

    // 2025 leap 6th month
    expect(solarToLunar('2025-07-25')).toEqual({
      year: 2025,
      month: 6,
      day: 1,
      isLeapMonth: true,
    });
    expect(lunarToSolar({ year: 2025, month: 6, day: 1, isLeapMonth: true })).toBe('2025-07-25');

    // Spring Festival & Mid-Autumn 2026
    expect(lunarToSolar({ year: 2026, month: 1, day: 1, isLeapMonth: false })).toBe('2026-02-17');
    expect(lunarToSolar({ year: 2026, month: 8, day: 15, isLeapMonth: false })).toBe('2026-09-25');

    // Chuxi: 30-day 腊月 (2023) vs 29-day 腊月 (2024, 2025)
    expect(solarToLunar('2024-02-09')).toEqual({
      year: 2023,
      month: 12,
      day: 30,
      isLeapMonth: false,
    });
    expect(solarToLunar('2025-01-28')).toEqual({
      year: 2024,
      month: 12,
      day: 29,
      isLeapMonth: false,
    });
    expect(solarToLunar('2026-02-16')).toEqual({
      year: 2025,
      month: 12,
      day: 29,
      isLeapMonth: false,
    });
  });

  it('round-trips solarToLunar and lunarToSolar across thousands of dates from 1950 to 2060', () => {
    let cursor = '1950-01-01';
    let checked = 0;
    while (cursor <= '2060-12-31') {
      const lunar = solarToLunar(cursor);
      expect(lunar).not.toBeNull();
      const back = lunarToSolar(lunar!);
      expect(back).toBe(cursor);
      checked += 1;
      cursor = addUtcDays(cursor, 5);
    }
    expect(checked).toBeGreaterThan(8000);
  });

  it('resolves lunar dates in year with leap fallback and end-of-month clamping', () => {
    // Leap 6th month exists in 2025, falls back to regular 6th month in 2026
    expect(
      resolveLunarDateInYear({
        lunarYear: 2025,
        lunarMonth: 6,
        lunarDay: 15,
        isLeapMonth: true,
      }),
    ).toBe('2025-08-08');
    expect(
      resolveLunarDateInYear({
        lunarYear: 2026,
        lunarMonth: 6,
        lunarDay: 15,
        isLeapMonth: true,
      }),
    ).toBe('2026-07-28');

    // Day 30 clamps to 29 in 29-day 腊月 and stays 30 in 30-day 腊月
    expect(resolveLunarDateInYear({ lunarYear: 2025, lunarMonth: 12, lunarDay: 30 })).toBe(
      '2026-02-16',
    );
    expect(resolveLunarDateInYear({ lunarYear: 2029, lunarMonth: 12, lunarDay: 30 })).toBe(
      '2030-02-02',
    );

    // -1 always resolves to the last day of the month (除夕 for regular 腊月)
    expect(resolveLunarDateInYear({ lunarYear: 2023, lunarMonth: 12, lunarDay: -1 })).toBe(
      '2024-02-09',
    );
    expect(resolveLunarDateInYear({ lunarYear: 2024, lunarMonth: 12, lunarDay: -1 })).toBe(
      '2025-01-28',
    );
  });

  it('finds next solar date for yearly and monthly lunar queries', () => {
    // Yearly inclusive vs exclusive on exact match (2026-09-25 = lunar 2026-08-15)
    expect(
      findNextSolarForLunar({
        fromSolarIso: '2026-09-25',
        lunarMonth: 8,
        lunarDay: 15,
      }),
    ).toBe('2026-09-25');
    expect(
      findNextSolarForLunar({
        fromSolarIso: '2026-09-25',
        lunarMonth: 8,
        lunarDay: 15,
        inclusive: false,
      }),
    ).toBe('2027-09-15');

    // Yearly before target in same lunar year
    expect(
      findNextSolarForLunar({
        fromSolarIso: '2026-05-01',
        lunarMonth: 8,
        lunarDay: 15,
      }),
    ).toBe('2026-09-25');

    // Monthly (lunarMonth omitted) across leap 6th month in 2025
    expect(
      findNextSolarForLunar({
        fromSolarIso: '2025-07-10', // lunar 2025-06-16 (past regular 6-15)
        lunarDay: 15,
      }),
    ).toBe('2025-08-08'); // lunar 2025-leap6-15

    expect(
      findNextSolarForLunar({
        fromSolarIso: '2025-08-08',
        lunarDay: 15,
        inclusive: false,
      }),
    ).toBe('2025-09-06'); // lunar 2025-07-15

    // Monthly last day (-1) across leap 6th month
    expect(
      findNextSolarForLunar({
        fromSolarIso: '2025-07-24',
        lunarDay: -1,
        inclusive: false,
      }),
    ).toBe('2025-08-22'); // last day of leap 6th month
  });

  it('formats lunar months, days, and short strings accurately', () => {
    expect(formatLunarMonth(1)).toBe('正月');
    expect(formatLunarMonth(8)).toBe('八月');
    expect(formatLunarMonth(11)).toBe('冬月');
    expect(formatLunarMonth(12)).toBe('腊月');
    expect(formatLunarMonth(4, true)).toBe('闰四月');

    expect(formatLunarDay(1)).toBe('初一');
    expect(formatLunarDay(10)).toBe('初十');
    expect(formatLunarDay(11)).toBe('十一');
    expect(formatLunarDay(15)).toBe('十五');
    expect(formatLunarDay(20)).toBe('二十');
    expect(formatLunarDay(21)).toBe('廿一');
    expect(formatLunarDay(29)).toBe('廿九');
    expect(formatLunarDay(30)).toBe('三十');
    expect(formatLunarDay(-1)).toBe('月末');

    expect(formatLunarShort({ month: 8, day: 15, isLeapMonth: false })).toBe('八月十五');
    expect(formatLunarShort({ month: 12, day: 29, isLeapMonth: false })).toBe('腊月廿九');
    expect(formatLunarShort({ month: 4, day: 3, isLeapMonth: true })).toBe('闰四月初三');
    expect(formatLunarShort({ month: 12, day: -1, isLeapMonth: false })).toBe('腊月末');
  });

  it('returns calendar cell labels with priority: major festival > solar term > month start > day', () => {
    // Major lunar festivals (normalized to 2-char compact names)
    expect(getLunarCalendarCellLabel('2026-02-17')).toEqual({
      text: '春节',
      kind: 'festival',
      fullLunarText: '农历正月初一',
    });
    expect(getLunarCalendarCellLabel('2026-03-03')).toEqual({
      text: '元宵',
      kind: 'festival',
      fullLunarText: '农历正月十五',
    });
    expect(getLunarCalendarCellLabel('2026-06-19')).toEqual({
      text: '端午',
      kind: 'festival',
      fullLunarText: '农历五月初五',
    });
    expect(getLunarCalendarCellLabel('2026-08-19')).toEqual({
      text: '七夕',
      kind: 'festival',
      fullLunarText: '农历七月初七',
    });
    expect(getLunarCalendarCellLabel('2026-09-25')).toEqual({
      text: '中秋',
      kind: 'festival',
      fullLunarText: '农历八月十五',
    });
    expect(getLunarCalendarCellLabel('2026-10-18')).toEqual({
      text: '重阳',
      kind: 'festival',
      fullLunarText: '农历九月初九',
    });
    expect(getLunarCalendarCellLabel('2026-01-26')).toEqual({
      text: '腊八',
      kind: 'festival',
      fullLunarText: '农历腊月初八',
    });
    // Chuxi on both 29-day and 30-day 腊月
    expect(getLunarCalendarCellLabel('2026-02-16')).toEqual({
      text: '除夕',
      kind: 'festival',
      fullLunarText: '农历腊月廿九',
    });
    expect(getLunarCalendarCellLabel('2024-02-09')).toEqual({
      text: '除夕',
      kind: 'festival',
      fullLunarText: '农历腊月三十',
    });

    // 24 solar terms
    expect(getLunarCalendarCellLabel('2026-04-05')).toEqual({
      text: '清明',
      kind: 'term',
      fullLunarText: '农历二月十八',
    });
    expect(getLunarCalendarCellLabel('2026-12-22')).toEqual({
      text: '冬至',
      kind: 'term',
      fullLunarText: '农历冬月十四',
    });

    // Month start (including leap month)
    expect(getLunarCalendarCellLabel('2025-07-25')).toEqual({
      text: '闰六月',
      kind: 'month',
      fullLunarText: '农历闰六月初一',
    });

    // Regular day
    expect(getLunarCalendarCellLabel('2026-02-19')).toEqual({
      text: '初三',
      kind: 'day',
      fullLunarText: '农历正月初三',
    });

    // Invalid date
    expect(getLunarCalendarCellLabel('invalid')).toBeNull();
  });
});
