import { describe, expect, it } from 'vitest';
import type { HabitEntity, HabitLogEntity } from '../../src/core/types';
import {
  buildHeatmapCells,
  computeCompletionRate,
  computeHabitStreak,
} from '../../src/features/v2/habits/habitLogic';

function makeHabit(overrides: Partial<HabitEntity> = {}): HabitEntity {
  const ts = 1_767_000_000_000;
  return {
    id: 'habit-1',
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
    restoredAt: null,
    fieldClock: {},
    name: 'Morning Reading',
    icon: 'BookOpen',
    color: '#3F74B8',
    frequency: 'daily',
    targetDays: [0, 1, 2, 3, 4, 5, 6],
    targetCountPerWeek: 7,
    sortOrder: 'a0',
    archived: false,
    ...overrides,
  };
}

function makeLog(
  date: string,
  status: HabitLogEntity['status'] = 'done',
  overrides: Partial<HabitLogEntity> = {},
): HabitLogEntity {
  const ts = 1_767_000_000_000;
  return {
    id: `log-${overrides.habitId ?? 'habit-1'}-${date}`,
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
    restoredAt: null,
    fieldClock: {},
    habitId: 'habit-1',
    date,
    status,
    note: '',
    ...overrides,
  };
}

describe('habitLogic', () => {
  describe('computeHabitStreak - daily', () => {
    it('counts consecutive done days across month and year boundaries (Dec 30..Jan 2)', () => {
      const habit = makeHabit({ frequency: 'daily' });
      const logs = [
        makeLog('2025-12-30'),
        makeLog('2025-12-31'),
        makeLog('2026-01-01'),
        makeLog('2026-01-02'),
      ];
      expect(computeHabitStreak(habit, logs, '2026-01-02')).toBe(4);
    });

    it('preserves streak ending yesterday when today is not yet logged', () => {
      const habit = makeHabit({ frequency: 'daily' });
      const logs = [makeLog('2025-12-30'), makeLog('2025-12-31'), makeLog('2026-01-01')];
      expect(computeHabitStreak(habit, logs, '2026-01-02')).toBe(3);
    });

    it('handles skipped days without incrementing streak unless broken', () => {
      const habit = makeHabit({ frequency: 'daily' });
      const logsWithMiddleSkip = [
        makeLog('2025-12-30', 'done'),
        makeLog('2025-12-31', 'skipped'),
        makeLog('2026-01-01', 'done'),
        makeLog('2026-01-02', 'done'),
      ];
      expect(computeHabitStreak(habit, logsWithMiddleSkip, '2026-01-02')).toBe(3);

      const logsWithTodaySkip = [
        makeLog('2025-12-31', 'done'),
        makeLog('2026-01-01', 'done'),
        makeLog('2026-01-02', 'skipped'),
      ];
      expect(computeHabitStreak(habit, logsWithTodaySkip, '2026-01-02')).toBe(2);

      const onlySkipped = [makeLog('2026-01-01', 'skipped'), makeLog('2026-01-02', 'skipped')];
      expect(computeHabitStreak(habit, onlySkipped, '2026-01-02')).toBe(0);
    });

    it('breaks on missing days and ignores soft-deleted or other habit logs', () => {
      const habit = makeHabit({ frequency: 'daily' });
      const logs = [
        makeLog('2025-12-30', 'done'),
        makeLog('2025-12-31', 'done'),
        makeLog('2026-01-01', 'done', { deletedAt: 1_767_100_000_000 }),
        makeLog('2026-01-01', 'done', { habitId: 'habit-other' }),
        makeLog('2026-01-02', 'done'),
      ];
      expect(computeHabitStreak(habit, logs, '2026-01-02')).toBe(1);
    });
  });

  describe('computeHabitStreak - weekly_days', () => {
    it('evaluates scheduled targetDays across month/year boundaries', () => {
      // 2025-12-29 is Mon (1), 2025-12-31 is Wed (3), 2026-01-02 is Fri (5)
      const habit = makeHabit({ frequency: 'weekly_days', targetDays: [1, 3, 5] });
      const logs = [makeLog('2025-12-29'), makeLog('2025-12-31'), makeLog('2026-01-02')];
      expect(computeHabitStreak(habit, logs, '2026-01-02')).toBe(3);
      // On Saturday (non-scheduled), streak remains 3
      expect(computeHabitStreak(habit, logs, '2026-01-03')).toBe(3);
    });

    it('preserves streak on skipped scheduled day and unlogged today', () => {
      const habit = makeHabit({ frequency: 'weekly_days', targetDays: [1, 3, 5] });
      const logs = [makeLog('2025-12-29', 'done'), makeLog('2025-12-31', 'skipped')];
      // Today is Friday 2026-01-02 (not yet logged), Wed skipped, Mon done -> 1
      expect(computeHabitStreak(habit, logs, '2026-01-02')).toBe(1);

      // Missing Mon 2025-12-29 breaks streak when Wed 2025-12-31 is missed
      const broken = [makeLog('2025-12-29', 'done'), makeLog('2026-01-02', 'done')];
      expect(computeHabitStreak(habit, broken, '2026-01-02')).toBe(1);
    });
  });

  describe('computeHabitStreak - weekly_count', () => {
    it('counts consecutive weeks meeting targetCountPerWeek including current week when met or on pace', () => {
      const habit = makeHabit({ frequency: 'weekly_count', targetCountPerWeek: 3 });
      // Week 1: 2025-12-22..2025-12-28 (3 done)
      // Week 2: 2025-12-29..2026-01-04 (3 done across year boundary)
      // Week 3: 2026-01-05..2026-01-11
      const twoPriorWeeks = [
        makeLog('2025-12-22'),
        makeLog('2025-12-24'),
        makeLog('2025-12-26'),
        makeLog('2025-12-29'),
        makeLog('2025-12-31'),
        makeLog('2026-01-02'),
      ];

      // Monday 2026-01-05 with 0 done yet: preserves 2 prior weeks without inflating
      expect(computeHabitStreak(habit, twoPriorWeeks, '2026-01-05')).toBe(2);

      // Monday 2026-01-05 with 1 done: on pace (1/1 >= 3/7), includes current week -> 3
      const onPaceMonday = [...twoPriorWeeks, makeLog('2026-01-05')];
      expect(computeHabitStreak(habit, onPaceMonday, '2026-01-05')).toBe(3);

      // Wednesday 2026-01-07 with 3 done: met -> 3
      const metCurrentWeek = [...onPaceMonday, makeLog('2026-01-06'), makeLog('2026-01-07')];
      expect(computeHabitStreak(habit, metCurrentWeek, '2026-01-07')).toBe(3);
    });

    it('breaks streak when current week can no longer reach targetCountPerWeek', () => {
      const habit = makeHabit({ frequency: 'weekly_count', targetCountPerWeek: 5 });
      const logs = [
        makeLog('2025-12-29'),
        makeLog('2025-12-30'),
        makeLog('2025-12-31'),
        makeLog('2026-01-01'),
        makeLog('2026-01-02'),
        // Current week 2026-01-05..2026-01-11: on Friday 2026-01-09, only 1 done and today logged
        makeLog('2026-01-09'),
      ];
      // Remaining Sat + Sun (2 days) + 1 done = 3 < 5 -> broken
      expect(computeHabitStreak(habit, logs, '2026-01-09')).toBe(0);
    });
  });

  describe('computeCompletionRate', () => {
    it('computes percentage 0..100 for daily, weekly_days, and weekly_count', () => {
      const daily = makeHabit({ frequency: 'daily' });
      const dailyLogs = [
        makeLog('2026-01-01'),
        makeLog('2026-01-02'),
        makeLog('2026-01-03'),
        makeLog('2026-01-04', 'skipped'),
      ];
      expect(computeCompletionRate(daily, dailyLogs, '2026-01-10', 10)).toBe(30);
      expect(computeCompletionRate(daily, dailyLogs, '2026-01-10', 0)).toBe(0);

      // 2026-01-05 (Mon) .. 2026-01-18 (Sun) = 14 days, [1,3,5] has 6 scheduled days
      const weeklyDays = makeHabit({ frequency: 'weekly_days', targetDays: [1, 3, 5] });
      const weeklyDayLogs = [makeLog('2026-01-05'), makeLog('2026-01-07'), makeLog('2026-01-09')];
      expect(computeCompletionRate(weeklyDays, weeklyDayLogs, '2026-01-18', 14)).toBe(50);

      // 14 days with targetCountPerWeek=3 expects 6 check-ins
      const weeklyCount = makeHabit({ frequency: 'weekly_count', targetCountPerWeek: 3 });
      expect(computeCompletionRate(weeklyCount, weeklyDayLogs, '2026-01-18', 14)).toBe(50);
    });
  });

  describe('buildHeatmapCells', () => {
    it('builds full UTC month cells including leap February and stepped levels', () => {
      const logs = [
        makeLog('2024-02-01', 'done', { habitId: 'h1' }),
        makeLog('2024-02-02', 'done', { habitId: 'h1' }),
        makeLog('2024-02-02', 'done', { habitId: 'h2' }),
        makeLog('2024-02-03', 'done', { habitId: 'h1' }),
        makeLog('2024-02-03', 'done', { habitId: 'h2' }),
        makeLog('2024-02-03', 'done', { habitId: 'h3' }),
        makeLog('2024-02-04', 'done', { habitId: 'h1' }),
        makeLog('2024-02-04', 'done', { habitId: 'h2' }),
        makeLog('2024-02-04', 'done', { habitId: 'h3' }),
        makeLog('2024-02-04', 'done', { habitId: 'h4' }),
        makeLog('2024-02-05', 'skipped', { habitId: 'h1' }),
        makeLog('2024-02-06', 'done', { habitId: 'h1', deletedAt: 1_700_000_000_000 }),
      ];

      const cells = buildHeatmapCells(logs, 'month', '2024-02-15');
      expect(cells).toHaveLength(29);
      expect(cells[0]?.date).toBe('2024-02-01');
      expect(cells.at(-1)?.date).toBe('2024-02-29');

      expect(cells[0]).toEqual({ date: '2024-02-01', doneCount: 1, skippedCount: 0, level: 1 });
      expect(cells[1]).toEqual({ date: '2024-02-02', doneCount: 2, skippedCount: 0, level: 2 });
      expect(cells[2]).toEqual({ date: '2024-02-03', doneCount: 3, skippedCount: 0, level: 3 });
      expect(cells[3]).toEqual({ date: '2024-02-04', doneCount: 4, skippedCount: 0, level: 4 });
      expect(cells[4]).toEqual({ date: '2024-02-05', doneCount: 0, skippedCount: 1, level: 0 });
      expect(cells[5]).toEqual({ date: '2024-02-06', doneCount: 0, skippedCount: 0, level: 0 });
    });

    it('builds full UTC calendar year cells for standard and leap years', () => {
      const logs = [makeLog('2026-01-01', 'done'), makeLog('2026-12-31', 'done')];
      const cells2026 = buildHeatmapCells(logs, 'year', '2026-12-10');
      expect(cells2026).toHaveLength(365);
      expect(cells2026[0]?.date).toBe('2026-01-01');
      expect(cells2026[0]?.level).toBe(4);
      expect(cells2026.at(-1)?.date).toBe('2026-12-31');
      expect(cells2026.at(-1)?.level).toBe(4);

      const cells2024 = buildHeatmapCells([], 'year', '2024-06-01');
      expect(cells2024).toHaveLength(366);
      expect(cells2024[0]?.date).toBe('2024-01-01');
      expect(cells2024.at(-1)?.date).toBe('2024-12-31');
      expect(cells2024[0]?.level).toBe(0);
    });
  });
});
