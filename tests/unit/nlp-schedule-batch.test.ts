import { describe, expect, it } from 'vitest';
import { parseQuickAddInput } from '../../src/core/nlp';

describe('weekly multi-slot schedule NLP & configurable PM threshold', () => {
  it('parses "周一 3. 周二6.30 周四4.30 周日7.30" on Sunday night as one upcoming week in PM', () => {
    // 2026-12-13 is Sunday 21:45
    const sundayNight = new Date(2026, 11, 13, 21, 45, 0);
    const result = parseQuickAddInput('钢琴课 周一 3. 周二6.30 周四4.30 周日7.30', {
      referenceDate: sundayNight,
    });

    expect(result.cleanTitle).toBe('钢琴课');
    expect(result.schedules).toHaveLength(4);
    expect(result.schedules.map((s) => `${s.dueDate} ${s.dueTime}`)).toEqual([
      '2026-12-14 15:00',
      '2026-12-15 18:30',
      '2026-12-17 16:30',
      '2026-12-20 19:30',
    ]);
    expect(result.schedules.every((s) => s.canToggleMeridiem && !s.isAllDay)).toBe(true);
  });

  it('keeps weekly schedule monotonic when entered mid-week (Wednesday)', () => {
    // 2026-12-16 is Wednesday 10:00
    const wednesday = new Date(2026, 11, 16, 10, 0, 0);
    const result = parseQuickAddInput('私教课 周一 3. 周二6.30 周四4.30 周日7.30', {
      referenceDate: wednesday,
    });

    expect(result.schedules.map((s) => `${s.dueDate} ${s.dueTime}`)).toEqual([
      '2026-12-21 15:00',
      '2026-12-22 18:30',
      '2026-12-24 16:30',
      '2026-12-27 19:30',
    ]);
  });

  it('respects configurable pmThresholdHour (0, 5, 11) and batch cluster inference', () => {
    const sundayNight = new Date(2026, 11, 13, 21, 45, 0);
    const input = '周一 3. 周二6.30 周四4.30 周日7.30';

    // Threshold 0 disables automatic PM inference
    const disabled = parseQuickAddInput(input, {
      referenceDate: sundayNight,
      pmThresholdHour: 0,
    });
    expect(disabled.schedules.map((s) => s.dueTime)).toEqual(['03:00', '06:30', '04:30', '07:30']);

    // Threshold 5: 3. -> 15:00, 4.30 -> 16:30; 6.30 & 7.30 cluster to PM alongside them
    const thresh5Batch = parseQuickAddInput(input, {
      referenceDate: sundayNight,
      pmThresholdHour: 5,
    });
    expect(thresh5Batch.schedules.map((s) => s.dueTime)).toEqual([
      '15:00',
      '18:30',
      '16:30',
      '19:30',
    ]);

    // Single task with threshold 5: 6.30 stays 06:30
    const thresh5Single = parseQuickAddInput('6.30 晨跑', {
      referenceDate: sundayNight,
      pmThresholdHour: 5,
    });
    expect(thresh5Single.dueTime).toBe('06:30');

    // Threshold 11: 11.30 -> 23:30
    const thresh11 = parseQuickAddInput('今晚 11.30 夜宵', {
      referenceDate: sundayNight,
      pmThresholdHour: 11,
    });
    expect(thresh11.dueTime).toBe('23:30');
  });

  it('supports +pm/+am/+下午/+上午 overrides without conflicting with ! priority or # tags, while keeping explicit times locked', () => {
    const sundayNight = new Date(2026, 11, 13, 21, 45, 0);

    // +am overrides default 1-7 PM threshold
    const forceAm = parseQuickAddInput('周一 3. 周二6.30 周四4.30 +am !高 #C++ ~健身', {
      referenceDate: sundayNight,
    });
    expect(forceAm.cleanTitle).toBe('');
    expect(forceAm.priority).toBe(3);
    expect(forceAm.tagNames).toEqual(['C++']);
    expect(forceAm.listName).toBe('健身');
    expect(forceAm.meridiemDirective).toBe('am');
    expect(forceAm.schedules.map((s) => s.dueTime)).toEqual(['03:00', '06:30', '04:30']);

    // +pm forces even 9.30 to PM, while explicit 06:30 / 上午7点 / 8am / 15:00 remain locked
    const forcePmMixed = parseQuickAddInput(
      '周一 9.30 周二 06:30 周三 上午7点 周四 8am 周五 15:00 +下午 !1',
      { referenceDate: sundayNight },
    );
    expect(forcePmMixed.priority).toBe(1);
    expect(forcePmMixed.meridiemDirective).toBe('pm');
    expect(forcePmMixed.schedules.map((s) => s.dueTime)).toEqual([
      '21:30',
      '06:30',
      '07:00',
      '08:00',
      '15:00',
    ]);

    // Dismissing +am chip restores it to cleanTitle and reverts to default PM inference
    const amInput = '周一 3. 周二6.30 +am';
    const amParsed = parseQuickAddInput(amInput, { referenceDate: sundayNight });
    const amChip = amParsed.chips.find((c) => c.kind === 'meridiem');
    expect(amChip).toBeDefined();
    const afterDismiss = parseQuickAddInput(amInput, {
      referenceDate: sundayNight,
      dismissedChipIds: new Set([amChip!.id]),
    });
    expect(afterDismiss.cleanTitle).toBe('+am');
    expect(afterDismiss.schedules.map((s) => s.dueTime)).toEqual(['15:00', '18:30']);
  });

  it('supports per-slot meridiem overrides and bare Chinese hour suffixes', () => {
    const sundayNight = new Date(2026, 11, 13, 21, 45, 0);
    const initial = parseQuickAddInput('培训 周一 3点 周二 4点半', {
      referenceDate: sundayNight,
    });
    expect(initial.schedules.map((s) => s.dueTime)).toEqual(['15:00', '16:30']);

    const firstSlotId = initial.schedules[0]!.id;
    const toggled = parseQuickAddInput('培训 周一 3点 周二 4点半', {
      referenceDate: sundayNight,
      slotMeridiemOverrides: { [firstSlotId]: 'am' },
    });
    expect(toggled.schedules.map((s) => s.dueTime)).toEqual(['03:00', '16:30']);
  });

  it('guards against numbered lists, versions, and quantities while preserving single-task multi-time behavior', () => {
    const sundayNight = new Date(2026, 11, 13, 21, 45, 0);

    for (const sample of ['3. 买牛奶', 'v3. 发布版本', '耗时 3.5 小时', '周一 2 个人开会']) {
      const parsed = parseQuickAddInput(sample, { referenceDate: sundayNight });
      expect(parsed.dueTime).toBeNull();
    }

    const multiTimeSingleDate = parseQuickAddInput('Call 9:30am and 12:00pm or 15:45', {
      referenceDate: sundayNight,
    });
    expect(multiTimeSingleDate.schedules).toHaveLength(1);
    expect(multiTimeSingleDate.dueTime).toBe('15:45');

    const duplicateSameDate = parseQuickAddInput('今日上线 !高 今天', {
      referenceDate: sundayNight,
    });
    expect(duplicateSameDate.schedules).toHaveLength(1);
    expect(duplicateSameDate.dueDate).toBe('2026-12-13');
    expect(duplicateSameDate.isAllDay).toBe(true);
  });
});
