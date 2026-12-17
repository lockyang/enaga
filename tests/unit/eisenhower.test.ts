import { describe, expect, it } from 'vitest';
import type { Priority, TaskEntity } from '../../src/core/types';
import {
  classifyTaskQuadrant,
  computeQuadrantDropPatch,
  groupTasksByQuadrant,
  type QuadrantId,
} from '../../src/features/v2/eisenhower/eisenhowerLogic';

const TODAY = '2026-12-10';

function makeTask(overrides: Partial<TaskEntity> & { id: string }): TaskEntity {
  return {
    listId: 'inbox',
    title: 'Sample Task',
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
    ...overrides,
  };
}

describe('classifyTaskQuadrant', () => {
  it('classifies urgent (overdue, today, +1d, +2d) vs non-urgent (>2d, null) across priorities 0..3', () => {
    const cases: Array<{ priority: Priority; dueDate: string | null; expected: QuadrantId }> = [
      // Priority 3 (high) & 2 (medium) -> important
      { priority: 3, dueDate: '2026-12-08', expected: 'q1' }, // overdue
      { priority: 3, dueDate: '2026-12-10', expected: 'q1' }, // today
      { priority: 2, dueDate: '2026-12-11', expected: 'q1' }, // +1 day
      { priority: 2, dueDate: '2026-12-12', expected: 'q1' }, // +2 days boundary
      { priority: 3, dueDate: '2026-12-13', expected: 'q2' }, // +3 days (> 2)
      { priority: 2, dueDate: null, expected: 'q2' }, // null dueDate

      // Priority 1 (low) & 0 (none) -> not important
      { priority: 1, dueDate: '2026-12-09', expected: 'q3' }, // overdue
      { priority: 0, dueDate: '2026-12-10', expected: 'q3' }, // today
      { priority: 1, dueDate: '2026-12-12', expected: 'q3' }, // +2 days boundary
      { priority: 1, dueDate: '2026-12-13', expected: 'q4' }, // +3 days (> 2)
      { priority: 0, dueDate: null, expected: 'q4' }, // null dueDate
    ];

    for (const [idx, item] of cases.entries()) {
      const task = makeTask({
        id: `case-${idx}`,
        priority: item.priority,
        dueDate: item.dueDate,
      });
      expect(classifyTaskQuadrant(task, TODAY)).toBe(item.expected);
    }
  });

  it('respects custom urgentWindowDays (0 for today/overdue, 7 for week)', () => {
    const plus1Task = makeTask({ id: 'p1', priority: 3, dueDate: '2026-12-11' });
    const plus6Task = makeTask({ id: 'p6', priority: 1, dueDate: '2026-12-16' });
    const overdueTask = makeTask({ id: 'ov', priority: 0, dueDate: '2026-12-09' });

    expect(classifyTaskQuadrant(plus1Task, TODAY, 0)).toBe('q2');
    expect(classifyTaskQuadrant(overdueTask, TODAY, 0)).toBe('q3');
    expect(classifyTaskQuadrant(plus6Task, TODAY, 2)).toBe('q4');
    expect(classifyTaskQuadrant(plus6Task, TODAY, 7)).toBe('q3');
  });
});

describe('groupTasksByQuadrant', () => {
  const tasks: TaskEntity[] = [
    makeTask({ id: 't-q1', listId: 'work', tags: ['urgent'], priority: 3, dueDate: TODAY }),
    makeTask({ id: 't-q2', listId: 'work', tags: ['deep'], priority: 2, dueDate: '2026-12-20' }),
    makeTask({ id: 't-q3', listId: 'home', tags: ['urgent'], priority: 1, dueDate: '2026-12-11' }),
    makeTask({ id: 't-q4', listId: 'home', tags: ['someday'], priority: 0, dueDate: null }),
    makeTask({
      id: 't-completed',
      listId: 'work',
      priority: 3,
      dueDate: TODAY,
      status: 'completed',
      completedAt: 1_700_000_001_000,
    }),
    makeTask({
      id: 't-deleted',
      listId: 'work',
      priority: 3,
      dueDate: TODAY,
      deletedAt: 1_700_000_001_000,
    }),
  ];

  it('groups only active non-deleted tasks across quadrants', () => {
    const grouped = groupTasksByQuadrant(tasks, TODAY);
    expect(grouped.q1.map((t) => t.id)).toEqual(['t-q1']);
    expect(grouped.q2.map((t) => t.id)).toEqual(['t-q2']);
    expect(grouped.q3.map((t) => t.id)).toEqual(['t-q3']);
    expect(grouped.q4.map((t) => t.id)).toEqual(['t-q4']);
  });

  it('filters by listId, tagId, and urgentWindowDays', () => {
    const byList = groupTasksByQuadrant(tasks, TODAY, { listId: 'work' });
    expect(byList.q1.map((t) => t.id)).toEqual(['t-q1']);
    expect(byList.q2.map((t) => t.id)).toEqual(['t-q2']);
    expect(byList.q3).toEqual([]);
    expect(byList.q4).toEqual([]);

    const byTag = groupTasksByQuadrant(tasks, TODAY, { tagId: 'urgent' });
    expect(byTag.q1.map((t) => t.id)).toEqual(['t-q1']);
    expect(byTag.q2).toEqual([]);
    expect(byTag.q3.map((t) => t.id)).toEqual(['t-q3']);
    expect(byTag.q4).toEqual([]);

    const byBoth = groupTasksByQuadrant(tasks, TODAY, { listId: 'home', tagId: 'urgent' });
    expect(byBoth.q3.map((t) => t.id)).toEqual(['t-q3']);
    expect(byBoth.q1).toEqual([]);

    const todayOnlyWindow = groupTasksByQuadrant(tasks, TODAY, { urgentWindowDays: 0 });
    expect(todayOnlyWindow.q1.map((t) => t.id)).toEqual(['t-q1']);
    expect(todayOnlyWindow.q3).toEqual([]);
    expect(todayOnlyWindow.q4.map((t) => t.id)).toEqual(['t-q3', 't-q4']);
  });

  it('orders equal-priority same-day tasks by dueTime before all-day', () => {
    const sameDayTasks: TaskEntity[] = [
      makeTask({ id: 'allday', priority: 3, dueDate: TODAY, dueTime: null, sortOrder: 'a0' }),
      makeTask({
        id: 'pm',
        priority: 3,
        dueDate: TODAY,
        dueTime: '15:00',
        isAllDay: false,
        sortOrder: 'a1',
      }),
      makeTask({
        id: 'am',
        priority: 3,
        dueDate: TODAY,
        dueTime: '08:30',
        isAllDay: false,
        sortOrder: 'a2',
      }),
    ];

    const grouped = groupTasksByQuadrant(sameDayTasks, TODAY);
    expect(grouped.q1.map((t) => t.id)).toEqual(['am', 'pm', 'allday']);
  });
});

describe('computeQuadrantDropPatch', () => {
  it('updates priority and dueDate appropriately for q1..q4', () => {
    const lowNull = makeTask({ id: 'low-null', priority: 0, dueDate: null });
    const mediumFuture = makeTask({ id: 'med-fut', priority: 2, dueDate: '2026-12-20' });
    const highToday = makeTask({ id: 'high-today', priority: 3, dueDate: TODAY });
    const lowOverdue = makeTask({ id: 'low-ov', priority: 1, dueDate: '2026-12-08' });

    // q1: priority 3 if < 2 else keep, dueDate todayIso
    expect(computeQuadrantDropPatch('q1', TODAY, lowNull)).toEqual({
      priority: 3,
      dueDate: TODAY,
    });
    expect(computeQuadrantDropPatch('q1', TODAY, mediumFuture)).toEqual({
      priority: 2,
      dueDate: TODAY,
    });

    // q2: priority >= 2 else 2; urgent dueDate -> +7d; >2d -> keep; null -> keep null
    expect(computeQuadrantDropPatch('q2', TODAY, lowNull)).toEqual({
      priority: 2,
      dueDate: null,
    });
    expect(computeQuadrantDropPatch('q2', TODAY, highToday)).toEqual({
      priority: 3,
      dueDate: '2026-12-17',
    });
    expect(computeQuadrantDropPatch('q2', TODAY, lowOverdue)).toEqual({
      priority: 2,
      dueDate: '2026-12-17',
    });
    expect(computeQuadrantDropPatch('q2', TODAY, mediumFuture)).toEqual({
      priority: 2,
      dueDate: '2026-12-20',
    });

    // q3: priority 1 if >= 2 else keep, dueDate todayIso
    expect(computeQuadrantDropPatch('q3', TODAY, highToday)).toEqual({
      priority: 1,
      dueDate: TODAY,
    });
    expect(computeQuadrantDropPatch('q3', TODAY, lowNull)).toEqual({
      priority: 0,
      dueDate: TODAY,
    });

    // q4: priority 0; urgent dueDate -> +7d; >2d -> keep; null -> keep null
    expect(computeQuadrantDropPatch('q4', TODAY, highToday)).toEqual({
      priority: 0,
      dueDate: '2026-12-17',
    });
    expect(computeQuadrantDropPatch('q4', TODAY, mediumFuture)).toEqual({
      priority: 0,
      dueDate: '2026-12-20',
    });
    expect(computeQuadrantDropPatch('q4', TODAY, lowNull)).toEqual({
      priority: 0,
      dueDate: null,
    });
  });

  it('always re-classifies patched task into targetQuadrant across all quadrants and windows', () => {
    const samples = [
      makeTask({ id: 's1', priority: 3, dueDate: '2026-12-08' }),
      makeTask({ id: 's2', priority: 2, dueDate: '2026-12-15' }),
      makeTask({ id: 's3', priority: 1, dueDate: TODAY }),
      makeTask({ id: 's4', priority: 0, dueDate: null }),
    ];
    const quadrants: QuadrantId[] = ['q1', 'q2', 'q3', 'q4'];

    for (const windowDays of [0, 2, 7]) {
      for (const task of samples) {
        for (const target of quadrants) {
          const patch = computeQuadrantDropPatch(target, TODAY, task, windowDays);
          const updated = { ...task, ...patch };
          expect(classifyTaskQuadrant(updated, TODAY, windowDays)).toBe(target);
        }
      }
    }
  });
});
