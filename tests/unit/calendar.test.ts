import { afterEach, describe, expect, it } from 'vitest';
import { buildFieldClock } from '../../src/core/clock';
import type { TaskEntity } from '../../src/core/types';
import {
  DEFAULT_TIMED_DURATION_MINUTES,
  buildMonthMatrix,
  buildWeekDays,
  formatCalendarHeaderTitle,
  formatDayColumnHeader,
  formatMonthDayLabel,
  getWeekdayHeaderLabels,
  isWeekendColumn,
  minutesToTime,
  partitionCalendarTasks,
  snapDuration15,
  snapMinutes15,
  timeToMinutes,
} from '../../src/features/v2/calendar/calendarLogic';
import { setRuntimeLocale } from '../../src/i18n';

function makeTask(overrides: Partial<TaskEntity> = {}): TaskEntity {
  const ts = 1_700_000_000_000;
  return {
    id: 'task-1',
    createdAt: ts,
    updatedAt: ts,
    deletedAt: null,
    restoredAt: null,
    listId: 'inbox',
    title: 'Sample task',
    content: '',
    status: 'active',
    completedAt: null,
    priority: 0,
    startDate: null,
    dueDate: null,
    dueTime: null,
    isAllDay: true,
    timeZone: 'UTC',
    repeatRule: null,
    tags: [],
    subtasks: [],
    sortOrder: 'a0',
    isPinned: false,
    fieldClock: buildFieldClock(['title', 'status'], ts, 'dev-1'),
    ...overrides,
  };
}

describe('calendarLogic', () => {
  describe('buildMonthMatrix', () => {
    it('builds 6x7 grid respecting weekStart 0 (Sun) vs 1 (Mon) and leap-year Feb', () => {
      // Feb 2024: 2024-02-01 is Thursday, leap year has 2024-02-29
      const monStart = buildMonthMatrix(2024, 1, 1);
      expect(monStart).toHaveLength(6);
      for (const row of monStart) {
        expect(row).toHaveLength(7);
      }
      expect(monStart[0]?.[0]).toBe('2024-01-29');
      expect(monStart[0]?.[3]).toBe('2024-02-01');
      expect(monStart[4]?.[3]).toBe('2024-02-29');
      expect(monStart[5]?.[6]).toBe('2024-03-10');

      const sunStart = buildMonthMatrix(2024, 1, 0);
      expect(sunStart).toHaveLength(6);
      expect(sunStart[0]?.[0]).toBe('2024-01-28');
      expect(sunStart[0]?.[4]).toBe('2024-02-01');
      expect(sunStart[4]?.[4]).toBe('2024-02-29');
      expect(sunStart[5]?.[6]).toBe('2024-03-09');
    });

    it('handles non-leap Feb 2025 cleanly', () => {
      const matrix = buildMonthMatrix(2025, 1, 1);
      const flat = matrix.flat();
      expect(flat).toContain('2025-02-28');
      expect(flat).not.toContain('2025-02-29');
      expect(flat).toContain('2025-03-01');
    });
  });

  describe('buildWeekDays', () => {
    it('builds 7 consecutive days anchored on weekStart across year boundary', () => {
      // 2025-12-31 is Wednesday
      const monWeek = buildWeekDays('2025-12-31', 1);
      expect(monWeek).toEqual([
        '2025-12-29',
        '2025-12-30',
        '2025-12-31',
        '2026-01-01',
        '2026-01-02',
        '2026-01-03',
        '2026-01-04',
      ]);

      const sunWeek = buildWeekDays('2025-12-31', 0);
      expect(sunWeek).toEqual([
        '2025-12-28',
        '2025-12-29',
        '2025-12-30',
        '2025-12-31',
        '2026-01-01',
        '2026-01-02',
        '2026-01-03',
      ]);
    });
  });

  describe('time helpers', () => {
    it('converts HH:mm to minutes and back with 0..1439 clamping', () => {
      expect(timeToMinutes('00:00')).toBe(0);
      expect(timeToMinutes('09:30')).toBe(570);
      expect(timeToMinutes('23:59')).toBe(1439);
      expect(timeToMinutes('25:00')).toBe(1439);
      expect(timeToMinutes('invalid')).toBe(0);

      expect(minutesToTime(-30)).toBe('00:00');
      expect(minutesToTime(0)).toBe('00:00');
      expect(minutesToTime(570)).toBe('09:30');
      expect(minutesToTime(1439)).toBe('23:59');
      expect(minutesToTime(1600)).toBe('23:59');
    });

    it('snaps minutes and durations to 15-minute increments', () => {
      expect(snapMinutes15(-10)).toBe(0);
      expect(snapMinutes15(7)).toBe(0);
      expect(snapMinutes15(8)).toBe(15);
      expect(snapMinutes15(67)).toBe(60);
      expect(snapMinutes15(83)).toBe(90);
      expect(snapMinutes15(1450)).toBe(1425);

      expect(snapDuration15(5)).toBe(15);
      expect(snapDuration15(52)).toBe(45);
      expect(snapDuration15(98)).toBe(105);
      expect(snapDuration15(300, 120)).toBe(120);
    });
  });

  describe('partitionCalendarTasks', () => {
    it('partitions tasks into unscheduled, allDayByDate, and timedByDate with durations', () => {
      const unscheduledActive = makeTask({ id: 't-unsched', title: 'Backlog' });
      const unscheduledCompleted = makeTask({
        id: 't-unsched-done',
        status: 'completed',
        title: 'Old unscheduled done',
      });
      const deletedTask = makeTask({
        id: 't-deleted',
        dueDate: '2026-03-10',
        deletedAt: 1_700_000_100_000,
      });
      const allDayTask = makeTask({
        id: 't-allday',
        dueDate: '2026-03-10',
        dueTime: null,
        isAllDay: true,
      });
      const noTimeFlagFalse = makeTask({
        id: 't-notime',
        dueDate: '2026-03-10',
        dueTime: null,
        isAllDay: false,
      });
      const timedMorning = makeTask({
        id: 't-morning',
        dueDate: '2026-03-10',
        dueTime: '09:30',
        isAllDay: false,
      });
      const timedLate = makeTask({
        id: 't-late',
        dueDate: '2026-03-10',
        dueTime: '23:30',
        isAllDay: false,
      });

      const result = partitionCalendarTasks(
        [
          timedLate,
          unscheduledActive,
          unscheduledCompleted,
          deletedTask,
          allDayTask,
          noTimeFlagFalse,
          timedMorning,
        ],
        { 't-morning': 90 },
      );

      expect(result.unscheduled.map((t) => t.id)).toEqual(['t-unsched']);
      expect(result.allDayByDate['2026-03-10']?.map((t) => t.id)).toEqual(['t-allday', 't-notime']);
      expect(result.timedByDate['2026-03-10']).toEqual([
        { task: timedMorning, startMinutes: 570, durationMinutes: 90 },
        { task: timedLate, startMinutes: 1410, durationMinutes: 30 },
      ]);
      expect(DEFAULT_TIMED_DURATION_MINUTES).toBe(60);
    });
  });

  describe('month helpers', () => {
    afterEach(() => {
      setRuntimeLocale('en');
    });

    it('identifies weekend columns for Monday and Sunday week starts', () => {
      expect([0, 1, 2, 3, 4, 5, 6].map((col) => isWeekendColumn(col, 1))).toEqual([
        false,
        false,
        false,
        false,
        false,
        true,
        true,
      ]);
      expect([0, 1, 2, 3, 4, 5, 6].map((col) => isWeekendColumn(col, 0))).toEqual([
        true,
        false,
        false,
        false,
        false,
        false,
        true,
      ]);
    });

    it('formats 1st-of-month labels and calendar headers for default en and zh-CN', () => {
      setRuntimeLocale('en');
      expect(formatMonthDayLabel('2026-12-01', false)).toBe('Dec 1');
      expect(formatMonthDayLabel('2026-12-01', true)).toBe('Dec');
      expect(formatMonthDayLabel('2026-12-13', false)).toBe('13');
      expect(formatMonthDayLabel('2026-12-13', true)).toBe('13');
      expect(getWeekdayHeaderLabels(1)).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
      expect(formatDayColumnHeader('2026-12-15')).toEqual({ weekdayLabel: 'Tue', dayNumber: '15' });
      expect(formatCalendarHeaderTitle('2026-12-15', 'month', 1)).toBe('December 2026');

      setRuntimeLocale('zh-CN');
      expect(formatMonthDayLabel('2026-12-01', false)).toBe('12月1日');
      expect(formatMonthDayLabel('2026-12-01', true)).toBe('12月');
      expect(formatMonthDayLabel('2026-12-13', false)).toBe('13');
      expect(formatMonthDayLabel('2026-12-13', true)).toBe('13');
      expect(getWeekdayHeaderLabels(1)).toEqual([
        '周一',
        '周二',
        '周三',
        '周四',
        '周五',
        '周六',
        '周日',
      ]);
      expect(formatDayColumnHeader('2026-12-15')).toEqual({
        weekdayLabel: '周二',
        dayNumber: '15',
      });
      expect(formatCalendarHeaderTitle('2026-12-15', 'month', 1)).toBe('2026年 12月');
    });
  });
});
