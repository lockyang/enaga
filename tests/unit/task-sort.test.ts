import { describe, expect, it } from 'vitest';
import { compareTaskDueSchedule, parseDueTimeMinutes } from '../../src/core/dueSchedule';
import type { TaskEntity } from '../../src/core/types';
import { buildTaskGroups, sortTasks } from '../../src/features/tasks/taskQueries';

function makeTask(overrides: Partial<TaskEntity> & { id: string }): TaskEntity {
  const { id, ...rest } = overrides;
  return {
    id,
    listId: 'inbox',
    title: `Task ${id}`,
    content: '',
    status: 'active',
    completedAt: null,
    priority: 0,
    startDate: null,
    dueDate: null,
    dueTime: null,
    isAllDay: true,
    timeZone: 'Asia/Shanghai',
    repeatRule: null,
    tags: [],
    subtasks: [],
    sortOrder: 'a0',
    isPinned: false,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deletedAt: null,
    restoredAt: null,
    fieldClock: {},
    ...rest,
  };
}

describe('parseDueTimeMinutes', () => {
  it('parses valid 24h strings and rejects invalid or empty values', () => {
    expect(parseDueTimeMinutes('00:00')).toBe(0);
    expect(parseDueTimeMinutes('09:05')).toBe(545);
    expect(parseDueTimeMinutes('9:05')).toBe(545);
    expect(parseDueTimeMinutes('23:59')).toBe(1439);

    expect(parseDueTimeMinutes(null)).toBeNull();
    expect(parseDueTimeMinutes('')).toBeNull();
    expect(parseDueTimeMinutes('24:00')).toBeNull();
    expect(parseDueTimeMinutes('12:60')).toBeNull();
    expect(parseDueTimeMinutes('invalid')).toBeNull();
  });
});

describe('compareTaskDueSchedule & sortTasks dueDate sorting', () => {
  it('sorts same-day timed tasks chronologically before all-day tasks', () => {
    const tasks = [
      makeTask({ id: 'allday', dueDate: '2026-12-17', dueTime: null, sortOrder: 'a0' }),
      makeTask({
        id: 'night',
        dueDate: '2026-12-17',
        dueTime: '23:00',
        isAllDay: false,
        sortOrder: 'a1',
      }),
      makeTask({
        id: 'afternoon',
        dueDate: '2026-12-17',
        dueTime: '14:30',
        isAllDay: false,
        sortOrder: 'a2',
      }),
      makeTask({
        id: 'morning9',
        dueDate: '2026-12-17',
        dueTime: '9:00',
        isAllDay: false,
        sortOrder: 'a3',
      }),
      makeTask({
        id: 'morning8',
        dueDate: '2026-12-17',
        dueTime: '08:30',
        isAllDay: false,
        sortOrder: 'a4',
      }),
    ];

    expect(sortTasks(tasks, 'dueDate').map((t) => t.id)).toEqual([
      'morning8',
      'morning9',
      'afternoon',
      'night',
      'allday',
    ]);
  });

  it('orders across multiple dates with earlier all-day before later timed and undated tasks last', () => {
    const tasks = [
      makeTask({ id: 'undated-with-time', dueDate: null, dueTime: '08:00', sortOrder: 'a0' }),
      makeTask({ id: 'undated', dueDate: null, dueTime: null, sortOrder: 'a1' }),
      makeTask({
        id: 'day2-timed',
        dueDate: '2026-12-18',
        dueTime: '07:00',
        isAllDay: false,
        sortOrder: 'a2',
      }),
      makeTask({ id: 'day1-allday', dueDate: '2026-12-17', dueTime: null, sortOrder: 'a3' }),
      makeTask({
        id: 'day1-timed',
        dueDate: '2026-12-17',
        dueTime: '19:00',
        isAllDay: false,
        sortOrder: 'a4',
      }),
    ];

    expect(sortTasks(tasks, 'dueDate').map((t) => t.id)).toEqual([
      'day1-timed',
      'day1-allday',
      'day2-timed',
      'undated-with-time',
      'undated',
    ]);
    expect(compareTaskDueSchedule(tasks[0]!, tasks[1]!)).toBe(0);
  });

  it('falls back to sortOrder then createdAt when dueDate and dueTime match', () => {
    const tasks = [
      makeTask({
        id: 'c2',
        dueDate: '2026-12-17',
        dueTime: '10:00',
        sortOrder: 'a0',
        createdAt: 200,
      }),
      makeTask({
        id: 'c1',
        dueDate: '2026-12-17',
        dueTime: '10:00',
        sortOrder: 'a0',
        createdAt: 100,
      }),
      makeTask({
        id: 's0',
        dueDate: '2026-12-17',
        dueTime: '10:00',
        sortOrder: 'a/',
        createdAt: 300,
      }),
    ];

    expect(sortTasks(tasks, 'dueDate').map((t) => t.id)).toEqual(['s0', 'c1', 'c2']);
  });

  it('keeps pinned tasks above unpinned tasks while sorting pinned tasks by dueDate and dueTime', () => {
    const tasks = [
      makeTask({ id: 'unpinned-early', dueDate: '2026-12-16', dueTime: '08:00', isPinned: false }),
      makeTask({ id: 'pinned-late', dueDate: '2026-12-18', dueTime: '18:00', isPinned: true }),
      makeTask({ id: 'pinned-early', dueDate: '2026-12-18', dueTime: '09:00', isPinned: true }),
    ];

    expect(sortTasks(tasks, 'dueDate').map((t) => t.id)).toEqual([
      'pinned-early',
      'pinned-late',
      'unpinned-early',
    ]);
  });

  it('sorts overdue, today, and next7 groups chronologically by date and time when sortBy is dueDate', () => {
    const todayIso = '2026-12-17';
    const tasks = [
      makeTask({ id: 'ov-allday', dueDate: '2026-12-15', dueTime: null, sortOrder: 'a0' }),
      makeTask({
        id: 'ov-later',
        dueDate: '2026-12-16',
        dueTime: '09:00',
        isAllDay: false,
        sortOrder: 'a1',
      }),
      makeTask({
        id: 'ov-d15-timed',
        dueDate: '2026-12-15',
        dueTime: '15:00',
        isAllDay: false,
        sortOrder: 'a2',
      }),
      makeTask({ id: 'td-allday', dueDate: todayIso, dueTime: null, sortOrder: 'a0' }),
      makeTask({
        id: 'td-pm',
        dueDate: todayIso,
        dueTime: '17:00',
        isAllDay: false,
        sortOrder: 'a1',
      }),
      makeTask({
        id: 'td-am',
        dueDate: todayIso,
        dueTime: '08:00',
        isAllDay: false,
        sortOrder: 'a2',
      }),
      makeTask({ id: 'tm-allday', dueDate: '2026-12-18', dueTime: null, sortOrder: 'a0' }),
      makeTask({
        id: 'tm-timed',
        dueDate: '2026-12-18',
        dueTime: '11:30',
        isAllDay: false,
        sortOrder: 'a1',
      }),
    ];

    const todayView = buildTaskGroups(tasks, [], {
      activeView: 'today',
      activeListId: null,
      activeTagId: null,
      todayIso,
      showOverdueInToday: true,
      sortBy: 'dueDate',
    });

    expect(todayView.groups.map((g) => g.id)).toEqual(['overdue', 'today']);
    expect(todayView.groups[0]?.tasks.map((t) => t.id)).toEqual([
      'ov-d15-timed',
      'ov-allday',
      'ov-later',
    ]);
    expect(todayView.groups[1]?.tasks.map((t) => t.id)).toEqual(['td-am', 'td-pm', 'td-allday']);

    const next7View = buildTaskGroups(tasks, [], {
      activeView: 'next7',
      activeListId: null,
      activeTagId: null,
      todayIso,
      showOverdueInToday: true,
      sortBy: 'dueDate',
    });

    expect(next7View.groups.map((g) => g.id)).toEqual(['day-2026-12-17', 'day-2026-12-18']);
    expect(next7View.groups[0]?.tasks.map((t) => t.id)).toEqual(['td-am', 'td-pm', 'td-allday']);
    expect(next7View.groups[1]?.tasks.map((t) => t.id)).toEqual(['tm-timed', 'tm-allday']);
  });
});
