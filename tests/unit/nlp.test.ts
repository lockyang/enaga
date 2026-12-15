import { describe, expect, it } from 'vitest';
import { parseQuickAddInput } from '../../src/core/nlp';

// 2026-12-10 is Thursday (local time)
const REF_DATE = new Date(2026, 11, 10, 9, 0, 0);

function assertOffsetsMatch(
  input: string,
  chips: readonly { start: number; end: number; rawText: string }[],
): void {
  let prevEnd = 0;
  for (const chip of chips) {
    expect(chip.start).toBeGreaterThanOrEqual(prevEnd);
    expect(chip.end).toBeGreaterThan(chip.start);
    expect(input.slice(chip.start, chip.end)).toBe(chip.rawText);
    prevEnd = chip.end;
  }
}

describe('parseQuickAddInput', () => {
  it('parses full Chinese mixed quick-add expression with exact offsets', () => {
    const input = '明天 下午3点半 提交周报 #工作 #紧急 ~公司 !高 每周五';
    const result = parseQuickAddInput(input, { referenceDate: REF_DATE });

    expect(result.cleanTitle).toBe('提交周报');
    expect(result.dueDate).toBe('2026-12-11');
    expect(result.dueTime).toBe('15:30');
    expect(result.isAllDay).toBe(false);
    expect(result.priority).toBe(3);
    expect(result.tagNames).toEqual(['工作', '紧急']);
    expect(result.listName).toBe('公司');
    expect(result.repeatRule).toEqual({
      freq: 'WEEKLY',
      interval: 1,
      byWeekday: [5],
      anchor: 'SCHEDULE',
    });

    expect(result.chips.map((c) => [c.kind, c.rawText])).toEqual([
      ['date', '明天'],
      ['time', '下午3点半'],
      ['tag', '#工作'],
      ['tag', '#紧急'],
      ['list', '~公司'],
      ['priority', '!高'],
      ['repeat', '每周五'],
    ]);
    assertOffsetsMatch(input, result.chips);
  });

  it('parses full English mixed quick-add expression with exact offsets', () => {
    const input = 'Buy milk tomorrow 3pm #errands !2 ~Home every week';
    const result = parseQuickAddInput(input, { referenceDate: REF_DATE });

    expect(result.cleanTitle).toBe('Buy milk');
    expect(result.dueDate).toBe('2026-12-11');
    expect(result.dueTime).toBe('15:00');
    expect(result.isAllDay).toBe(false);
    expect(result.priority).toBe(2);
    expect(result.tagNames).toEqual(['errands']);
    expect(result.listName).toBe('Home');
    expect(result.repeatRule).toEqual({
      freq: 'WEEKLY',
      interval: 1,
      anchor: 'SCHEDULE',
    });

    expect(result.chips.map((c) => [c.kind, c.rawText])).toEqual([
      ['date', 'tomorrow'],
      ['time', '3pm'],
      ['tag', '#errands'],
      ['priority', '!2'],
      ['list', '~Home'],
      ['repeat', 'every week'],
    ]);
    assertOffsetsMatch(input, result.chips);
  });

  it('resolves all supported relative, weekday, and explicit CN/EN dates', () => {
    // REF_DATE = 2026-12-10 (Thu)
    expect(parseQuickAddInput('今天 开会', { referenceDate: REF_DATE }).dueDate).toBe('2026-12-10');
    expect(parseQuickAddInput('今日 总结', { referenceDate: REF_DATE }).dueDate).toBe('2026-12-10');
    expect(parseQuickAddInput('today standup', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-10',
    );
    expect(parseQuickAddInput('明日 复盘', { referenceDate: REF_DATE }).dueDate).toBe('2026-12-11');
    expect(parseQuickAddInput('tmr deploy', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-11',
    );
    expect(parseQuickAddInput('后天 体检', { referenceDate: REF_DATE }).dueDate).toBe('2026-12-12');
    expect(parseQuickAddInput('大后天 出差', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-13',
    );
    expect(parseQuickAddInput('月底 报销', { referenceDate: REF_DATE }).dueDate).toBe('2026-12-31');

    // Weekdays relative to Thursday 2026-12-10
    expect(parseQuickAddInput('本周一 回顾', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-07',
    );
    expect(parseQuickAddInput('这周日 休息', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-13',
    );
    expect(parseQuickAddInput('下周一 评审', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-14',
    );
    expect(parseQuickAddInput('下周日 聚餐', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-20',
    );
    expect(parseQuickAddInput('周五 聚会', { referenceDate: REF_DATE }).dueDate).toBe('2026-12-11');
    expect(parseQuickAddInput('星期天 大扫除', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-13',
    );
    expect(parseQuickAddInput('周一 例会', { referenceDate: REF_DATE }).dueDate).toBe('2026-12-14');

    // EN next mon..sun & in N days
    expect(parseQuickAddInput('sync next mon', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-14',
    );
    expect(parseQuickAddInput('demo next fri', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-18',
    );
    expect(parseQuickAddInput('trip in 3 days', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-13',
    );

    // Explicit dates & year rollover
    expect(parseQuickAddInput('12月25日 圣诞', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-12-25',
    );
    expect(parseQuickAddInput('1月5号 计划', { referenceDate: REF_DATE }).dueDate).toBe(
      '2027-01-05',
    );
    expect(parseQuickAddInput('2027-03-15 release', { referenceDate: REF_DATE }).dueDate).toBe(
      '2027-03-15',
    );
    expect(parseQuickAddInput('01/08 doctor', { referenceDate: REF_DATE }).dueDate).toBe(
      '2027-01-08',
    );
  });

  it('handles date-only vs time-only all-day semantics', () => {
    const dateOnly = parseQuickAddInput('明天 交房租', { referenceDate: REF_DATE });
    expect(dateOnly.dueDate).toBe('2026-12-11');
    expect(dateOnly.dueTime).toBeNull();
    expect(dateOnly.isAllDay).toBe(true);

    const timeOnlyCn = parseQuickAddInput('今晚8点15分 看书', { referenceDate: REF_DATE });
    expect(timeOnlyCn.dueDate).toBe('2026-12-10');
    expect(timeOnlyCn.dueTime).toBe('20:15');
    expect(timeOnlyCn.isAllDay).toBe(false);
    expect(timeOnlyCn.cleanTitle).toBe('看书');

    const timeOnlyEn = parseQuickAddInput('Call 9:30am and 12:00pm or 15:45', {
      referenceDate: REF_DATE,
    });
    expect(timeOnlyEn.chips.filter((c) => c.kind === 'time').map((c) => c.label)).toEqual([
      '09:30',
      '12:00',
      '15:45',
    ]);
    expect(timeOnlyEn.dueDate).toBe('2026-12-10');
    expect(timeOnlyEn.isAllDay).toBe(false);

    const morning = parseQuickAddInput('早上7点 跑步', { referenceDate: REF_DATE });
    expect(morning.dueTime).toBe('07:00');
  });

  it('parses all priority levels without false positives on punctuation', () => {
    expect(parseQuickAddInput('A !高', { referenceDate: REF_DATE }).priority).toBe(3);
    expect(parseQuickAddInput('A !重要', { referenceDate: REF_DATE }).priority).toBe(3);
    expect(parseQuickAddInput('A !3', { referenceDate: REF_DATE }).priority).toBe(3);
    expect(parseQuickAddInput('A !!!', { referenceDate: REF_DATE }).priority).toBe(3);
    expect(parseQuickAddInput('A !high', { referenceDate: REF_DATE }).priority).toBe(3);

    expect(parseQuickAddInput('A !中', { referenceDate: REF_DATE }).priority).toBe(2);
    expect(parseQuickAddInput('A !!', { referenceDate: REF_DATE }).priority).toBe(2);
    expect(parseQuickAddInput('A !med', { referenceDate: REF_DATE }).priority).toBe(2);
    expect(parseQuickAddInput('A !medium', { referenceDate: REF_DATE }).priority).toBe(2);

    expect(parseQuickAddInput('A !低', { referenceDate: REF_DATE }).priority).toBe(1);
    expect(parseQuickAddInput('A !1', { referenceDate: REF_DATE }).priority).toBe(1);
    expect(parseQuickAddInput('A !', { referenceDate: REF_DATE }).priority).toBe(1);
    expect(parseQuickAddInput('A !low', { referenceDate: REF_DATE }).priority).toBe(1);

    expect(parseQuickAddInput('A !无', { referenceDate: REF_DATE }).priority).toBe(0);
    expect(parseQuickAddInput('A !0', { referenceDate: REF_DATE }).priority).toBe(0);
    expect(parseQuickAddInput('A !none', { referenceDate: REF_DATE }).priority).toBe(0);

    const exclamationInWord = parseQuickAddInput('Hello! Celebrate!!!', {
      referenceDate: REF_DATE,
    });
    expect(exclamationInWord.priority).toBeNull();
    expect(exclamationInWord.chips).toEqual([]);
    expect(exclamationInWord.cleanTitle).toBe('Hello! Celebrate!!!');
  });

  it('parses all repeat rules cleanly without overlapping weekday dates', () => {
    expect(parseQuickAddInput('喝水 每天', { referenceDate: REF_DATE }).repeatRule).toEqual({
      freq: 'DAILY',
      interval: 1,
      anchor: 'SCHEDULE',
    });
    expect(parseQuickAddInput('Walk daily', { referenceDate: REF_DATE }).repeatRule).toEqual({
      freq: 'DAILY',
      interval: 1,
      anchor: 'SCHEDULE',
    });
    expect(parseQuickAddInput('站会 每个工作日', { referenceDate: REF_DATE }).repeatRule).toEqual({
      freq: 'WEEKLY',
      interval: 1,
      byWeekday: [1, 2, 3, 4, 5],
      anchor: 'SCHEDULE',
    });
    expect(
      parseQuickAddInput('Standup every weekday', { referenceDate: REF_DATE }).repeatRule,
    ).toEqual({
      freq: 'WEEKLY',
      interval: 1,
      byWeekday: [1, 2, 3, 4, 5],
      anchor: 'SCHEDULE',
    });
    expect(parseQuickAddInput('打扫 每两周', { referenceDate: REF_DATE }).repeatRule).toEqual({
      freq: 'WEEKLY',
      interval: 2,
      anchor: 'SCHEDULE',
    });
    expect(parseQuickAddInput('还款 每月15号', { referenceDate: REF_DATE }).repeatRule).toEqual({
      freq: 'MONTHLY',
      interval: 1,
      byMonthDay: 15,
      anchor: 'SCHEDULE',
    });
    expect(parseQuickAddInput('账单 每月最后一天', { referenceDate: REF_DATE }).repeatRule).toEqual(
      {
        freq: 'MONTHLY',
        interval: 1,
        byMonthDay: -1,
        anchor: 'SCHEDULE',
      },
    );
    expect(parseQuickAddInput('Rent every month', { referenceDate: REF_DATE }).repeatRule).toEqual({
      freq: 'MONTHLY',
      interval: 1,
      anchor: 'SCHEDULE',
    });
    expect(parseQuickAddInput('体检 每年', { referenceDate: REF_DATE }).repeatRule).toEqual({
      freq: 'YEARLY',
      interval: 1,
      anchor: 'SCHEDULE',
    });
    expect(parseQuickAddInput('Tax every year', { referenceDate: REF_DATE }).repeatRule).toEqual({
      freq: 'YEARLY',
      interval: 1,
      anchor: 'SCHEDULE',
    });
  });

  it('prevents overlaps inside tags/lists and restores literal text when chips are dismissed', () => {
    const overlapInput = '整理 #今天 ~明天 每周五';
    const overlapParsed = parseQuickAddInput(overlapInput, { referenceDate: REF_DATE });
    expect(overlapParsed.tagNames).toEqual(['今天']);
    expect(overlapParsed.listName).toBe('明天');
    expect(overlapParsed.dueDate).toBeNull();
    expect(overlapParsed.repeatRule?.byWeekday).toEqual([5]);
    expect(overlapParsed.cleanTitle).toBe('整理');
    assertOffsetsMatch(overlapInput, overlapParsed.chips);

    // Dismissing a specific chip restores its exact original substring into cleanTitle and clears only that field
    const input = '明天 下午3点半 提交周报 #工作 #紧急 ~公司 !高 每周五';
    const initial = parseQuickAddInput(input, { referenceDate: REF_DATE });
    const dateChip = initial.chips.find((c) => c.kind === 'date');
    const priorityChip = initial.chips.find((c) => c.kind === 'priority');
    expect(dateChip).toBeDefined();
    expect(priorityChip).toBeDefined();

    // Dismiss date chip only: time chip remains, so dueDate falls back to referenceDate
    const afterDismissDate = parseQuickAddInput(input, {
      referenceDate: REF_DATE,
      dismissedChipIds: new Set([dateChip!.id]),
    });
    expect(afterDismissDate.cleanTitle).toBe('明天 提交周报');
    expect(afterDismissDate.dueDate).toBe('2026-12-10');
    expect(afterDismissDate.dueTime).toBe('15:30');
    expect(afterDismissDate.priority).toBe(3);
    expect(afterDismissDate.chips.some((c) => c.id === dateChip!.id)).toBe(false);

    // Dismiss both date and time chips: dueDate & dueTime become null, isAllDay becomes true
    const timeChip = initial.chips.find((c) => c.kind === 'time');
    expect(timeChip).toBeDefined();
    const afterDismissDateAndTime = parseQuickAddInput(input, {
      referenceDate: REF_DATE,
      dismissedChipIds: new Set([dateChip!.id, timeChip!.id, priorityChip!.id]),
    });
    expect(afterDismissDateAndTime.cleanTitle).toBe('明天 下午3点半 提交周报 !高');
    expect(afterDismissDateAndTime.dueDate).toBeNull();
    expect(afterDismissDateAndTime.dueTime).toBeNull();
    expect(afterDismissDateAndTime.isAllDay).toBe(true);
    expect(afterDismissDateAndTime.priority).toBeNull();
    expect(afterDismissDateAndTime.tagNames).toEqual(['工作', '紧急']);
    expect(afterDismissDateAndTime.listName).toBe('公司');
    expect(afterDismissDateAndTime.repeatRule).toEqual({
      freq: 'WEEKLY',
      interval: 1,
      byWeekday: [5],
      anchor: 'SCHEDULE',
    });
  });

  it('ignores invalid dates/times and handles empty input gracefully', () => {
    const invalid = parseQuickAddInput('Meeting 2026-02-30 13月45日 25:99 13pm', {
      referenceDate: REF_DATE,
    });
    expect(invalid.chips).toEqual([]);
    expect(invalid.dueDate).toBeNull();
    expect(invalid.dueTime).toBeNull();
    expect(invalid.isAllDay).toBe(true);
    expect(invalid.cleanTitle).toBe('Meeting 2026-02-30 13月45日 25:99 13pm');

    const empty = parseQuickAddInput('   ', { referenceDate: REF_DATE });
    expect(empty.cleanTitle).toBe('');
    expect(empty.chips).toEqual([]);
    expect(empty.dueDate).toBeNull();
    expect(empty.dueTime).toBeNull();
    expect(empty.isAllDay).toBe(true);
    expect(empty.priority).toBeNull();
    expect(empty.tagNames).toEqual([]);
    expect(empty.listName).toBeNull();
    expect(empty.repeatRule).toBeNull();
  });

  it('recognizes xx.xx, full-width colon, and Chinese period numeric times while guarding versions/prices/units', () => {
    const dot24 = parseQuickAddInput('明天 15.30 产品评审', { referenceDate: REF_DATE });
    expect(dot24.cleanTitle).toBe('产品评审');
    expect(dot24.dueDate).toBe('2026-12-11');
    expect(dot24.dueTime).toBe('15:30');
    expect(dot24.isAllDay).toBe(false);

    const earlyDot = parseQuickAddInput('9.05 出发', { referenceDate: REF_DATE });
    expect(earlyDot.dueDate).toBe('2026-12-10');
    expect(earlyDot.dueTime).toBe('09:05');
    expect(earlyDot.cleanTitle).toBe('出发');

    const cnDot = parseQuickAddInput('下午3.30 开会', { referenceDate: REF_DATE });
    expect(cnDot.dueTime).toBe('15:30');
    expect(cnDot.cleanTitle).toBe('开会');

    const nightDot = parseQuickAddInput('今晚8.15 跑步', { referenceDate: REF_DATE });
    expect(nightDot.dueTime).toBe('20:15');
    expect(nightDot.cleanTitle).toBe('跑步');

    const fullColon = parseQuickAddInput('15：30 对齐需求', { referenceDate: REF_DATE });
    expect(fullColon.dueTime).toBe('15:30');
    expect(fullColon.cleanTitle).toBe('对齐需求');

    const amPmDot = parseQuickAddInput('Standup 9.30am and 3.45pm', { referenceDate: REF_DATE });
    expect(amPmDot.chips.filter((c) => c.kind === 'time').map((c) => c.label)).toEqual([
      '09:30',
      '15:45',
    ]);

    const guards = [
      'v2.10 发布',
      '版本号 1.2.3',
      '报销 ¥12.30',
      '买菜 15.50元',
      '涨了 10.25%',
      '跑步 5.50km',
      '耗时 3.5 小时',
      '无效 25.99 和 12.60',
    ];
    for (const sample of guards) {
      const parsed = parseQuickAddInput(sample, { referenceDate: REF_DATE });
      expect(parsed.dueTime).toBeNull();
    }
  });

  it('parses yearly lunar repeat patterns with companion dueDate and cleanTitle stripping', () => {
    const cases: Array<{
      input: string;
      cleanTitle: string;
      dueDate: string;
      rawText: string;
      lunarMonth: number;
      lunarDay: number;
      lunarIsLeapMonth: boolean;
    }> = [
      {
        input: '每年农历八月十五 赏月',
        cleanTitle: '赏月',
        dueDate: '2027-09-15',
        rawText: '每年农历八月十五',
        lunarMonth: 8,
        lunarDay: 15,
        lunarIsLeapMonth: false,
      },
      {
        input: '每年 农历八月十五 赏月',
        cleanTitle: '赏月',
        dueDate: '2027-09-15',
        rawText: '每年 农历八月十五',
        lunarMonth: 8,
        lunarDay: 15,
        lunarIsLeapMonth: false,
      },
      {
        input: '每年阴历8月15 家庭聚餐',
        cleanTitle: '家庭聚餐',
        dueDate: '2027-09-15',
        rawText: '每年阴历8月15',
        lunarMonth: 8,
        lunarDay: 15,
        lunarIsLeapMonth: false,
      },
      {
        input: '每年农历腊月廿九 祭祖',
        cleanTitle: '祭祖',
        dueDate: '2027-02-05',
        rawText: '每年农历腊月廿九',
        lunarMonth: 12,
        lunarDay: 29,
        lunarIsLeapMonth: false,
      },
      {
        input: '每年农历闰四月初三 纪念日',
        cleanTitle: '纪念日',
        dueDate: '2027-05-08',
        rawText: '每年农历闰四月初三',
        lunarMonth: 4,
        lunarDay: 3,
        lunarIsLeapMonth: true,
      },
      {
        input: '每年农历除夕 吃年夜饭',
        cleanTitle: '吃年夜饭',
        dueDate: '2027-02-05',
        rawText: '每年农历除夕',
        lunarMonth: 12,
        lunarDay: -1,
        lunarIsLeapMonth: false,
      },
      {
        input: '农历每年八月十五 拜月',
        cleanTitle: '拜月',
        dueDate: '2027-09-15',
        rawText: '农历每年八月十五',
        lunarMonth: 8,
        lunarDay: 15,
        lunarIsLeapMonth: false,
      },
    ];

    for (const tc of cases) {
      const parsed = parseQuickAddInput(tc.input, { referenceDate: REF_DATE });
      expect(parsed.cleanTitle).toBe(tc.cleanTitle);
      expect(parsed.dueDate).toBe(tc.dueDate);
      expect(parsed.isAllDay).toBe(true);
      expect(parsed.repeatRule).toEqual({
        freq: 'YEARLY',
        interval: 1,
        calendar: 'LUNAR',
        lunarMonth: tc.lunarMonth,
        lunarDay: tc.lunarDay,
        lunarIsLeapMonth: tc.lunarIsLeapMonth,
        anchor: 'SCHEDULE',
      });
      expect(parsed.chips.map((c) => [c.kind, c.rawText])).toEqual([['repeat', tc.rawText]]);
      assertOffsetsMatch(tc.input, parsed.chips);
    }

    const withTime = parseQuickAddInput('每年农历八月十五 20:00 赏月', { referenceDate: REF_DATE });
    expect(withTime.cleanTitle).toBe('赏月');
    expect(withTime.dueDate).toBe('2027-09-15');
    expect(withTime.dueTime).toBe('20:00');
    expect(withTime.isAllDay).toBe(false);
    expect(withTime.repeatRule?.calendar).toBe('LUNAR');

    // Explicit date candidate overrides repeat's companion dateValue regardless of order
    const explicitBefore = parseQuickAddInput('明天 每年农历八月十五 赏月', {
      referenceDate: REF_DATE,
    });
    expect(explicitBefore.dueDate).toBe('2026-12-11');
    const explicitAfter = parseQuickAddInput('每年农历八月十五 明天 赏月', {
      referenceDate: REF_DATE,
    });
    expect(explicitAfter.dueDate).toBe('2026-12-11');
  });

  it('parses monthly lunar repeat patterns without hijacking solar monthly syntax', () => {
    const cases: Array<{
      input: string;
      cleanTitle: string;
      dueDate: string;
      rawText: string;
      lunarDay: number;
    }> = [
      {
        input: '每月农历初一 吃素',
        cleanTitle: '吃素',
        dueDate: '2027-01-08',
        rawText: '每月农历初一',
        lunarDay: 1,
      },
      {
        input: '每月农历十五 祈福',
        cleanTitle: '祈福',
        dueDate: '2026-12-23',
        rawText: '每月农历十五',
        lunarDay: 15,
      },
      {
        input: '农历每月初一 整理',
        cleanTitle: '整理',
        dueDate: '2027-01-08',
        rawText: '农历每月初一',
        lunarDay: 1,
      },
      {
        input: '每月农历最后一天 复盘',
        cleanTitle: '复盘',
        dueDate: '2027-01-07',
        rawText: '每月农历最后一天',
        lunarDay: -1,
      },
      {
        input: '每月初一 打卡',
        cleanTitle: '打卡',
        dueDate: '2027-01-08',
        rawText: '每月初一',
        lunarDay: 1,
      },
      {
        input: '每月十五 还愿',
        cleanTitle: '还愿',
        dueDate: '2026-12-23',
        rawText: '每月十五',
        lunarDay: 15,
      },
      {
        input: '每月廿五 记账',
        cleanTitle: '记账',
        dueDate: '2027-01-02',
        rawText: '每月廿五',
        lunarDay: 25,
      },
    ];

    for (const tc of cases) {
      const parsed = parseQuickAddInput(tc.input, { referenceDate: REF_DATE });
      expect(parsed.cleanTitle).toBe(tc.cleanTitle);
      expect(parsed.dueDate).toBe(tc.dueDate);
      expect(parsed.repeatRule).toEqual({
        freq: 'MONTHLY',
        interval: 1,
        calendar: 'LUNAR',
        lunarDay: tc.lunarDay,
        anchor: 'SCHEDULE',
      });
      expect(parsed.chips.map((c) => [c.kind, c.rawText])).toEqual([['repeat', tc.rawText]]);
      assertOffsetsMatch(tc.input, parsed.chips);
    }

    // Solar monthly syntax remains solar
    expect(parseQuickAddInput('每月15号 还款', { referenceDate: REF_DATE }).dueDate).toBeNull();
    expect(parseQuickAddInput('每月15号 还款', { referenceDate: REF_DATE }).repeatRule).toEqual({
      freq: 'MONTHLY',
      interval: 1,
      byMonthDay: 15,
      anchor: 'SCHEDULE',
    });
  });

  it('parses single lunar dates, 今年/明年 overrides, leap months, 除夕, and avoids solar 8月15日 collision', () => {
    expect(parseQuickAddInput('农历八月十五 中秋', { referenceDate: REF_DATE }).dueDate).toBe(
      '2027-09-15',
    );
    expect(parseQuickAddInput('阴历正月初一 拜年', { referenceDate: REF_DATE }).dueDate).toBe(
      '2027-02-06',
    );
    expect(parseQuickAddInput('农历腊月廿九 买年货', { referenceDate: REF_DATE }).dueDate).toBe(
      '2027-02-05',
    );
    expect(parseQuickAddInput('农历除夕 贴春联', { referenceDate: REF_DATE }).dueDate).toBe(
      '2027-02-05',
    );

    // 今年 / 明年 resolve within target lunar year
    expect(parseQuickAddInput('今年农历八月十五 中秋', { referenceDate: REF_DATE }).dueDate).toBe(
      '2026-09-25',
    );
    expect(parseQuickAddInput('明年农历八月十五 中秋', { referenceDate: REF_DATE }).dueDate).toBe(
      '2027-09-15',
    );
    expect(parseQuickAddInput('今年农历除夕 守岁', { referenceDate: REF_DATE }).dueDate).toBe(
      '2027-02-05',
    );
    expect(parseQuickAddInput('明年农历除夕 守岁', { referenceDate: REF_DATE }).dueDate).toBe(
      '2028-01-25',
    );

    // Leap month resolved accurately in a year that has that leap month (2020 has leap 4th month)
    const leap2020Ref = new Date(2020, 3, 1, 9, 0, 0);
    const leapDate = parseQuickAddInput('农历闰四月初三 纪念', { referenceDate: leap2020Ref });
    expect(leapDate.dueDate).toBe('2020-05-25');
    expect(leapDate.cleanTitle).toBe('纪念');

    // Non-collision with solar 8月15日
    const lunarNumeric = parseQuickAddInput('农历8月15日 赏月', { referenceDate: REF_DATE });
    expect(lunarNumeric.dueDate).toBe('2027-09-15');
    expect(lunarNumeric.cleanTitle).toBe('赏月');
    expect(lunarNumeric.chips.map((c) => [c.kind, c.rawText])).toEqual([['date', '农历8月15日']]);
    assertOffsetsMatch('农历8月15日 赏月', lunarNumeric.chips);

    const solarNumeric = parseQuickAddInput('8月15日 纪念日', { referenceDate: REF_DATE });
    expect(solarNumeric.dueDate).toBe('2027-08-15');
    expect(solarNumeric.cleanTitle).toBe('纪念日');
  });

  it('upgrades separate lunar date + generic 每年 repeat rule and preserves batch scheduling', () => {
    const pairedInput = '妈妈生日 农历八月十五 每年';
    const paired = parseQuickAddInput(pairedInput, { referenceDate: REF_DATE });
    expect(paired.cleanTitle).toBe('妈妈生日');
    expect(paired.dueDate).toBe('2027-09-15');
    expect(paired.repeatRule).toEqual({
      freq: 'YEARLY',
      interval: 1,
      anchor: 'SCHEDULE',
      calendar: 'LUNAR',
      lunarMonth: 8,
      lunarDay: 15,
      lunarIsLeapMonth: false,
    });
    expect(paired.chips.map((c) => [c.kind, c.rawText])).toEqual([
      ['date', '农历八月十五'],
      ['repeat', '每年'],
    ]);
    assertOffsetsMatch(pairedInput, paired.chips);

    // Dismissing the lunar date chip reverts repeatRule back to generic YEARLY
    const dateChip = paired.chips.find((c) => c.kind === 'date');
    expect(dateChip).toBeDefined();
    const afterDismiss = parseQuickAddInput(pairedInput, {
      referenceDate: REF_DATE,
      dismissedChipIds: new Set([dateChip!.id]),
    });
    expect(afterDismiss.cleanTitle).toBe('妈妈生日 农历八月十五');
    expect(afterDismiss.dueDate).toBeNull();
    expect(afterDismiss.repeatRule).toEqual({
      freq: 'YEARLY',
      interval: 1,
      anchor: 'SCHEDULE',
    });

    // Batch scheduling & date-context hour regression
    const batch = parseQuickAddInput('钢琴课 周一 3. 周二 6.30 +pm', { referenceDate: REF_DATE });
    expect(batch.cleanTitle).toBe('钢琴课');
    expect(batch.schedules).toHaveLength(2);
    expect(batch.schedules.map((s) => `${s.dueDate} ${s.dueTime}`)).toEqual([
      '2026-12-14 15:00',
      '2026-12-15 18:30',
    ]);

    const lunarWithContextHour = parseQuickAddInput('农历8月15 3点 聚会', {
      referenceDate: REF_DATE,
    });
    expect(lunarWithContextHour.dueDate).toBe('2027-09-15');
    expect(lunarWithContextHour.dueTime).toBe('15:00');
    expect(lunarWithContextHour.cleanTitle).toBe('聚会');
  });
});
