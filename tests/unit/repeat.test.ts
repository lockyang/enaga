import { describe, expect, it } from 'vitest';
import { buildFieldClock } from '../../src/core/clock';
import { advanceRepeatingTask, computeNextDueDate } from '../../src/core/repeat';
import type { RepeatRule, TaskEntity } from '../../src/core/types';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  const ts = 1_700_000_000_000;
  return {
    id: 'task-1',
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
    restoredAt: null,
    listId: 'work-list',
    title: 'Weekly sync',
    content: 'Prepare agenda',
    status: 'active',
    completedAt: null,
    priority: 2,
    startDate: '2026-03-01',
    dueDate: '2026-03-03',
    dueTime: '14:30',
    isAllDay: false,
    timeZone: 'UTC',
    repeatRule: {
      freq: 'WEEKLY',
      interval: 1,
      byWeekday: [2],
      anchor: 'SCHEDULE',
    },
    tags: ['tag-a', 'tag-b'],
    subtasks: [
      {
        id: 'sub-1',
        title: 'Write notes',
        completed: true,
        sortOrder: 'a0',
        updatedAt: ts,
        deletedAt: null,
        fieldClock: buildFieldClock(['title', 'completed', 'sortOrder'], ts, 'dev-1'),
      },
      {
        id: 'sub-deleted',
        title: 'Old item',
        completed: true,
        sortOrder: 'a1',
        updatedAt: ts,
        deletedAt: ts,
        fieldClock: buildFieldClock(['title', 'completed', 'sortOrder'], ts, 'dev-1'),
      },
    ],
    sortOrder: 'a0',
    isPinned: true,
    fieldClock: buildFieldClock(['title', 'status', 'dueDate'], ts, 'dev-1'),
    ...overrides,
  };
}

describe('repeat engine', () => {
  it('computes DAILY intervals across month, leap-year, and DST calendar dates', () => {
    const rule: RepeatRule = { freq: 'DAILY', interval: 1, anchor: 'SCHEDULE' };
    expect(computeNextDueDate({ dueDate: '2024-02-28', repeatRule: rule })).toBe('2024-02-29');
    expect(computeNextDueDate({ dueDate: '2024-02-29', repeatRule: rule })).toBe('2024-03-01');
    expect(computeNextDueDate({ dueDate: '2025-02-28', repeatRule: rule })).toBe('2025-03-01');
    expect(
      computeNextDueDate({
        dueDate: '2026-03-07',
        repeatRule: { freq: 'DAILY', interval: 3, anchor: 'SCHEDULE' },
      }),
    ).toBe('2026-03-10');
    expect(computeNextDueDate({ dueDate: '2026-10-31', repeatRule: rule })).toBe('2026-11-01');
  });

  it('computes WEEKLY intervals and multi-weekday wrap-around across Sun/Sat boundaries', () => {
    expect(
      computeNextDueDate({
        dueDate: '2026-03-06', // Friday
        repeatRule: { freq: 'WEEKLY', interval: 2, anchor: 'SCHEDULE' },
      }),
    ).toBe('2026-03-20');

    // Mon(1), Wed(3), Sat(6): from Sat 2026-03-07 wraps to Mon 2026-03-09
    const multiRule: RepeatRule = {
      freq: 'WEEKLY',
      interval: 1,
      byWeekday: [6, 1, 3],
      anchor: 'SCHEDULE',
    };
    expect(computeNextDueDate({ dueDate: '2026-03-07', repeatRule: multiRule })).toBe('2026-03-09');
    expect(computeNextDueDate({ dueDate: '2026-03-09', repeatRule: multiRule })).toBe('2026-03-11');
    expect(computeNextDueDate({ dueDate: '2026-03-11', repeatRule: multiRule })).toBe('2026-03-14');

    // Sun(0) and Fri(5): from Fri 2026-03-06 wraps across Sat -> Sun 2026-03-08
    expect(
      computeNextDueDate({
        dueDate: '2026-03-06',
        repeatRule: { freq: 'WEEKLY', interval: 1, byWeekday: [0, 5], anchor: 'SCHEDULE' },
      }),
    ).toBe('2026-03-08');
  });

  it('jumps interval weeks after finishing remaining matching weekdays in current week', () => {
    const biweeklyMonFri: RepeatRule = {
      freq: 'WEEKLY',
      interval: 2,
      byWeekday: [1, 5],
      anchor: 'SCHEDULE',
    };
    // Monday 2026-03-02 -> Friday 2026-03-06 in same week
    expect(computeNextDueDate({ dueDate: '2026-03-02', repeatRule: biweeklyMonFri })).toBe(
      '2026-03-06',
    );
    // Friday 2026-03-06 -> jumps 2 weeks to Monday 2026-03-16
    expect(computeNextDueDate({ dueDate: '2026-03-06', repeatRule: biweeklyMonFri })).toBe(
      '2026-03-16',
    );
  });

  it('computes MONTHLY without 31st-day drift and supports -1 end-of-month', () => {
    const day31Rule: RepeatRule = {
      freq: 'MONTHLY',
      interval: 1,
      byMonthDay: 31,
      anchor: 'SCHEDULE',
    };
    expect(computeNextDueDate({ dueDate: '2025-01-31', repeatRule: day31Rule })).toBe('2025-02-28');
    expect(computeNextDueDate({ dueDate: '2025-02-28', repeatRule: day31Rule })).toBe('2025-03-31');
    expect(computeNextDueDate({ dueDate: '2024-01-31', repeatRule: day31Rule })).toBe('2024-02-29');
    expect(computeNextDueDate({ dueDate: '2024-02-29', repeatRule: day31Rule })).toBe('2024-03-31');

    // Omitted byMonthDay with anchorDayOfMonth = 31
    const omittedDayRule: RepeatRule = { freq: 'MONTHLY', interval: 1, anchor: 'SCHEDULE' };
    expect(
      computeNextDueDate({
        dueDate: '2025-01-31',
        repeatRule: omittedDayRule,
        anchorDayOfMonth: 31,
      }),
    ).toBe('2025-02-28');
    expect(
      computeNextDueDate({
        dueDate: '2025-02-28',
        repeatRule: omittedDayRule,
        anchorDayOfMonth: 31,
      }),
    ).toBe('2025-03-31');

    // -1 last day of month
    const lastDayRule: RepeatRule = {
      freq: 'MONTHLY',
      interval: 1,
      byMonthDay: -1,
      anchor: 'SCHEDULE',
    };
    expect(computeNextDueDate({ dueDate: '2025-01-15', repeatRule: lastDayRule })).toBe(
      '2025-02-28',
    );
    expect(computeNextDueDate({ dueDate: '2025-02-28', repeatRule: lastDayRule })).toBe(
      '2025-03-31',
    );
    expect(computeNextDueDate({ dueDate: '2025-03-31', repeatRule: lastDayRule })).toBe(
      '2025-04-30',
    );
  });

  it('computes YEARLY and handles Feb 29 leap cycle when anchored', () => {
    const rule: RepeatRule = { freq: 'YEARLY', interval: 1, anchor: 'SCHEDULE' };
    const feb29_2025 = computeNextDueDate({
      dueDate: '2024-02-29',
      repeatRule: rule,
      anchorDayOfMonth: 29,
    });
    expect(feb29_2025).toBe('2025-02-28');

    const feb29_2028 = computeNextDueDate({
      dueDate: '2027-02-28',
      repeatRule: rule,
      anchorDayOfMonth: 29,
    });
    expect(feb29_2028).toBe('2028-02-29');
  });

  it('distinguishes SCHEDULE vs COMPLETION anchor semantics', () => {
    const scheduleRule: RepeatRule = { freq: 'DAILY', interval: 3, anchor: 'SCHEDULE' };
    const completionRule: RepeatRule = { freq: 'DAILY', interval: 3, anchor: 'COMPLETION' };

    expect(
      computeNextDueDate({
        dueDate: '2026-03-01',
        completedDate: '2026-03-05',
        repeatRule: scheduleRule,
      }),
    ).toBe('2026-03-04');

    expect(
      computeNextDueDate({
        dueDate: '2026-03-01',
        completedDate: '2026-03-05',
        repeatRule: completionRule,
      }),
    ).toBe('2026-03-08');

    expect(
      computeNextDueDate({
        dueDate: '2026-03-01',
        repeatRule: completionRule,
      }),
    ).toBe('2026-03-04');
  });

  it('terminates when maxCount or endDate is reached', () => {
    expect(
      computeNextDueDate({
        dueDate: '2026-03-01',
        repeatRule: {
          freq: 'DAILY',
          interval: 1,
          anchor: 'SCHEDULE',
          maxCount: 3,
          completedCount: 1,
        },
      }),
    ).toBe('2026-03-02');

    expect(
      computeNextDueDate({
        dueDate: '2026-03-02',
        repeatRule: {
          freq: 'DAILY',
          interval: 1,
          anchor: 'SCHEDULE',
          maxCount: 3,
          completedCount: 2,
        },
      }),
    ).toBeNull();

    expect(
      computeNextDueDate({
        dueDate: '2026-03-09',
        repeatRule: {
          freq: 'DAILY',
          interval: 1,
          anchor: 'SCHEDULE',
          endDate: '2026-03-10',
        },
      }),
    ).toBe('2026-03-10');

    expect(
      computeNextDueDate({
        dueDate: '2026-03-10',
        repeatRule: {
          freq: 'DAILY',
          interval: 1,
          anchor: 'SCHEDULE',
          endDate: '2026-03-10',
        },
      }),
    ).toBeNull();
  });

  it('advances repeating task, resets subtasks, shifts startDate, and preserves metadata', () => {
    const completedAtMs = Date.UTC(2026, 2, 3, 10, 0, 0);
    const logicalTs = completedAtMs + 5;
    const task = makeTask();

    const { completedTask, nextTask } = advanceRepeatingTask(
      task,
      completedAtMs,
      'dev-mac',
      logicalTs,
    );

    expect(completedTask.status).toBe('completed');
    expect(completedTask.completedAt).toBe(completedAtMs);
    expect(completedTask.fieldClock.status).toEqual({ ts: logicalTs, deviceId: 'dev-mac' });
    expect(completedTask.fieldClock.completedAt).toEqual({ ts: logicalTs, deviceId: 'dev-mac' });

    expect(nextTask).not.toBeNull();
    if (!nextTask) return;

    expect(nextTask.id).not.toBe(task.id);
    expect(nextTask.status).toBe('active');
    expect(nextTask.completedAt).toBeNull();
    expect(nextTask.dueDate).toBe('2026-03-10');
    expect(nextTask.startDate).toBe('2026-03-08'); // +7 days delta preserved
    expect(nextTask.repeatRule?.completedCount).toBe(1);
    expect(nextTask.subtasks).toHaveLength(1);
    expect(nextTask.subtasks[0]?.completed).toBe(false);
    expect(nextTask.subtasks[0]?.fieldClock.completed).toEqual({
      ts: logicalTs,
      deviceId: 'dev-mac',
    });

    expect(nextTask.dueTime).toBe(task.dueTime);
    expect(nextTask.isAllDay).toBe(task.isAllDay);
    expect(nextTask.timeZone).toBe(task.timeZone);
    expect(nextTask.priority).toBe(task.priority);
    expect(nextTask.tags).toEqual(task.tags);
    expect(nextTask.listId).toBe(task.listId);
    expect(nextTask.title).toBe(task.title);
    expect(nextTask.content).toBe(task.content);
    expect(nextTask.isPinned).toBe(task.isPinned);
    expect(nextTask.fieldClock.dueDate).toEqual({ ts: logicalTs, deviceId: 'dev-mac' });
  });

  it('returns nextTask: null for non-repeating or terminated tasks', () => {
    const completedAtMs = Date.UTC(2026, 2, 3, 10, 0, 0);
    const nonRepeating = makeTask({ repeatRule: null });
    const res1 = advanceRepeatingTask(nonRepeating, completedAtMs, 'dev-1', completedAtMs);
    expect(res1.completedTask.status).toBe('completed');
    expect(res1.nextTask).toBeNull();

    const maxReached = makeTask({
      repeatRule: {
        freq: 'DAILY',
        interval: 1,
        anchor: 'SCHEDULE',
        maxCount: 1,
        completedCount: 0,
      },
    });
    const res2 = advanceRepeatingTask(maxReached, completedAtMs, 'dev-1', completedAtMs);
    expect(res2.completedTask.status).toBe('completed');
    expect(res2.nextTask).toBeNull();
  });

  it('computes YEARLY lunar birthdays across years (八月十五 2026 -> 2027 -> 2028)', () => {
    const rule: RepeatRule = {
      freq: 'YEARLY',
      interval: 1,
      calendar: 'LUNAR',
      lunarMonth: 8,
      lunarDay: 15,
      anchor: 'SCHEDULE',
    };
    expect(computeNextDueDate({ dueDate: '2026-09-25', repeatRule: rule })).toBe('2027-09-15');
    expect(computeNextDueDate({ dueDate: '2027-09-15', repeatRule: rule })).toBe('2028-10-03');
  });

  it('prevents short-month drift for lunarDay 30 in 腊月 across 29-day and 30-day years', () => {
    const rule: RepeatRule = {
      freq: 'YEARLY',
      interval: 1,
      calendar: 'LUNAR',
      lunarMonth: 12,
      lunarDay: 30,
      anchor: 'SCHEDULE',
    };
    // Lunar 2027-12-29 (2028-01-25) -> Lunar 2028-12-29 (2029-02-12, 29-day 腊月)
    expect(computeNextDueDate({ dueDate: '2028-01-25', repeatRule: rule })).toBe('2029-02-12');
    // Lunar 2028-12-29 (2029-02-12) -> Lunar 2029-12-30 (2030-02-02, restored to 三十!)
    expect(computeNextDueDate({ dueDate: '2029-02-12', repeatRule: rule })).toBe('2030-02-02');
    // Lunar 2029-12-30 (2030-02-02) -> Lunar 2030-12-29 (2031-01-22, clamps to 廿九)
    expect(computeNextDueDate({ dueDate: '2030-02-02', repeatRule: rule })).toBe('2031-01-22');
  });

  it('handles leap-month lunar birthday fallback in non-leap years and preserves leap flag', () => {
    const rule: RepeatRule = {
      freq: 'YEARLY',
      interval: 1,
      calendar: 'LUNAR',
      lunarMonth: 6,
      lunarDay: 15,
      lunarIsLeapMonth: true,
      anchor: 'SCHEDULE',
    };
    // 2025-08-08 is lunar 2025 闰六月十五 -> 2026 has no leap 6th month, falls back to 六月十五
    expect(computeNextDueDate({ dueDate: '2025-08-08', repeatRule: rule })).toBe('2026-07-28');

    const completedAtMs = Date.UTC(2025, 7, 8, 9, 0, 0);
    const task = makeTask({
      dueDate: '2025-08-08',
      startDate: '2025-08-08',
      repeatRule: rule,
    });
    const { nextTask } = advanceRepeatingTask(task, completedAtMs, 'dev-1', completedAtMs + 1);
    expect(nextTask).not.toBeNull();
    expect(nextTask?.dueDate).toBe('2026-07-28');
    expect(nextTask?.repeatRule).toEqual({
      ...rule,
      completedCount: 1,
    });
  });

  it('handles cross-Gregorian-year lunar 腊月廿五 yearly repeats', () => {
    const rule: RepeatRule = {
      freq: 'YEARLY',
      interval: 1,
      calendar: 'LUNAR',
      lunarMonth: 12,
      lunarDay: 25,
      anchor: 'SCHEDULE',
    };
    // Lunar 2025-12-25 = 2026-02-12 -> Lunar 2026-12-25 = 2027-02-01 -> Lunar 2027-12-25 = 2028-01-21
    expect(computeNextDueDate({ dueDate: '2026-02-12', repeatRule: rule })).toBe('2027-02-01');
    expect(computeNextDueDate({ dueDate: '2027-02-01', repeatRule: rule })).toBe('2028-01-21');
  });

  it('computes MONTHLY lunar 初一, 十五, and 月末 including across leap months', () => {
    const day1Rule: RepeatRule = {
      freq: 'MONTHLY',
      interval: 1,
      calendar: 'LUNAR',
      lunarDay: 1,
      anchor: 'SCHEDULE',
    };
    // 2025 六月初一 -> 闰六月初一 -> 七月初一
    expect(computeNextDueDate({ dueDate: '2025-06-25', repeatRule: day1Rule })).toBe('2025-07-25');
    expect(computeNextDueDate({ dueDate: '2025-07-25', repeatRule: day1Rule })).toBe('2025-08-23');

    const day15Rule: RepeatRule = {
      freq: 'MONTHLY',
      interval: 1,
      calendar: 'LUNAR',
      lunarDay: 15,
      anchor: 'SCHEDULE',
    };
    // 2025 六月十五 -> 闰六月十五 -> 七月十五
    expect(computeNextDueDate({ dueDate: '2025-07-09', repeatRule: day15Rule })).toBe('2025-08-08');
    expect(computeNextDueDate({ dueDate: '2025-08-08', repeatRule: day15Rule })).toBe('2025-09-06');

    const endOfMonthRule: RepeatRule = {
      freq: 'MONTHLY',
      interval: 1,
      calendar: 'LUNAR',
      lunarDay: -1,
      anchor: 'SCHEDULE',
    };
    // 2025 六月末 -> 闰六月末 -> 七月末
    expect(computeNextDueDate({ dueDate: '2025-07-24', repeatRule: endOfMonthRule })).toBe(
      '2025-08-22',
    );
    expect(computeNextDueDate({ dueDate: '2025-08-22', repeatRule: endOfMonthRule })).toBe(
      '2025-09-21',
    );
  });

  it('preserves all lunar repeatRule fields in advanceRepeatingTask', () => {
    const completedAtMs = Date.UTC(2026, 8, 25, 10, 0, 0);
    const task = makeTask({
      dueDate: '2026-09-25',
      startDate: '2026-09-24',
      repeatRule: {
        freq: 'YEARLY',
        interval: 1,
        calendar: 'LUNAR',
        lunarMonth: 8,
        lunarDay: 15,
        lunarIsLeapMonth: false,
        anchor: 'SCHEDULE',
      },
    });
    const { nextTask } = advanceRepeatingTask(task, completedAtMs, 'dev-lunar', completedAtMs + 10);
    expect(nextTask).not.toBeNull();
    expect(nextTask?.dueDate).toBe('2027-09-15');
    expect(nextTask?.startDate).toBe('2027-09-14');
    expect(nextTask?.repeatRule).toEqual({
      freq: 'YEARLY',
      interval: 1,
      calendar: 'LUNAR',
      lunarMonth: 8,
      lunarDay: 15,
      lunarIsLeapMonth: false,
      anchor: 'SCHEDULE',
      completedCount: 1,
    });
  });
});
