import { describe, expect, it } from 'vitest';
import type { ListEntity, TaskEntity } from '../../src/core/types';
import {
  clampIndexToPinnedPartition,
  computeTaskDropUpdate,
  moveTaskInGroups,
  toGroupDroppableId,
} from '../../src/features/tasks/taskDnd';
import { buildTaskGroups, type TaskGroup } from '../../src/features/tasks/taskQueries';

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
    dueDate: '2026-12-15',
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

function makeList(id: string, name: string): ListEntity {
  return {
    id,
    name,
    folderId: null,
    color: 'cobalt',
    icon: 'list',
    sortOrder: 'a0',
    sortBy: 'manual',
    archived: false,
    createdAt: 1_700_000_000_000,
    updatedAt: 1_700_000_000_000,
    deletedAt: null,
    restoredAt: null,
    fieldClock: {},
  };
}

describe('buildTaskGroups flatTasks alignment', () => {
  it('aligns flatTasks with groups order in next7 view even when sortOrders interleave across days', () => {
    const tasks = [
      makeTask({ id: 'd2-first', dueDate: '2026-12-16', sortOrder: 'a0' }),
      makeTask({ id: 'd1-first', dueDate: '2026-12-15', sortOrder: 'a1' }),
      makeTask({ id: 'd2-second', dueDate: '2026-12-16', sortOrder: 'a2' }),
      makeTask({ id: 'd1-second', dueDate: '2026-12-15', sortOrder: 'a3' }),
    ];

    const { groups, flatTasks } = buildTaskGroups(tasks, [], {
      activeView: 'next7',
      activeListId: null,
      activeTagId: null,
      todayIso: '2026-12-14',
      showOverdueInToday: true,
      sortBy: 'manual',
    });

    expect(flatTasks.map((t) => t.id)).toEqual(groups.flatMap((g) => g.tasks).map((t) => t.id));
    expect(flatTasks.map((t) => t.id)).toEqual(['d1-first', 'd1-second', 'd2-first', 'd2-second']);
  });

  it('aligns flatTasks with groups order in all view even when sortOrders interleave across lists', () => {
    const lists = [makeList('work', '工作'), makeList('life', '生活')];
    const tasks = [
      makeTask({ id: 'w1', listId: 'work', sortOrder: 'a0' }),
      makeTask({ id: 'l1', listId: 'life', sortOrder: 'a1' }),
      makeTask({ id: 'w2', listId: 'work', sortOrder: 'a2' }),
      makeTask({ id: 'l2', listId: 'life', sortOrder: 'a3' }),
    ];

    const { groups, flatTasks } = buildTaskGroups(tasks, lists, {
      activeView: 'all',
      activeListId: null,
      activeTagId: null,
      todayIso: '2026-12-14',
      showOverdueInToday: true,
      sortBy: 'manual',
    });

    expect(flatTasks.map((t) => t.id)).toEqual(groups.flatMap((g) => g.tasks).map((t) => t.id));
    expect(flatTasks.map((t) => t.id)).toEqual(['w1', 'w2', 'l1', 'l2']);
  });
});

describe('moveTaskInGroups & clampIndexToPinnedPartition', () => {
  it('clamps insertion index strictly inside pinned or unpinned partition', () => {
    const tasks = [
      makeTask({ id: 'p1', isPinned: true, sortOrder: 'a0' }),
      makeTask({ id: 'p2', isPinned: true, sortOrder: 'a1' }),
      makeTask({ id: 'u1', isPinned: false, sortOrder: 'a2' }),
    ];
    expect(clampIndexToPinnedPartition(tasks, true, 99)).toBe(2);
    expect(clampIndexToPinnedPartition(tasks, false, 0)).toBe(2);
    expect(clampIndexToPinnedPartition(tasks, false, 3)).toBe(3);
  });

  it('returns the exact same reference for same-group hover', () => {
    const groups: TaskGroup[] = [
      {
        id: 'day-2026-12-15',
        title: '明天',
        tasks: [makeTask({ id: 't1', sortOrder: 'a0' }), makeTask({ id: 't2', sortOrder: 'a1' })],
        dropPatch: { dueDate: '2026-12-15' },
      },
    ];

    const next = moveTaskInGroups(groups, 't1', 't2', true);
    expect(next).toBe(groups);
  });

  it('moves task across groups and rejects groups without dropPatch (e.g. overdue)', () => {
    const tOverdue = makeTask({ id: 'ov1', dueDate: '2026-12-13', sortOrder: 'a0' });
    const tToday = makeTask({ id: 'td1', dueDate: '2026-12-14', sortOrder: 'a1' });
    const tTomorrow = makeTask({ id: 'tm1', dueDate: '2026-12-15', sortOrder: 'a2' });

    const groups: TaskGroup[] = [
      { id: 'overdue', title: '已过期', tasks: [tOverdue], isOverdue: true },
      {
        id: 'today',
        title: '今天',
        tasks: [tToday],
        dropPatch: { dueDate: '2026-12-14' },
      },
      {
        id: 'day-2026-12-15',
        title: '明天',
        tasks: [tTomorrow],
        dropPatch: { dueDate: '2026-12-15' },
      },
    ];

    const rejected = moveTaskInGroups(groups, 'td1', 'ov1', false);
    expect(rejected).toBe(groups);

    const movedToEmptyOrTarget = moveTaskInGroups(
      groups,
      'td1',
      toGroupDroppableId('day-2026-12-15'),
      false,
    );
    expect(movedToEmptyOrTarget[1]?.tasks.map((t) => t.id)).toEqual([]);
    expect(movedToEmptyOrTarget[2]?.tasks.map((t) => t.id)).toEqual(['tm1', 'td1']);
  });
});

describe('computeTaskDropUpdate', () => {
  it('computes sortOrder within same group without touching dueDate or listId', () => {
    const t1 = makeTask({ id: 't1', sortOrder: 'a0' });
    const t2 = makeTask({ id: 't2', sortOrder: 'a1' });
    const t3 = makeTask({ id: 't3', sortOrder: 'a2' });
    const groups: TaskGroup[] = [
      {
        id: 'day-2026-12-15',
        title: '明天',
        tasks: [t1, t2, t3],
        dropPatch: { dueDate: '2026-12-15' },
      },
    ];

    const result = computeTaskDropUpdate(groups, groups, 't1', 't3');
    expect(result).not.toBeNull();
    expect(result!.patch.dueDate).toBeUndefined();
    expect(result!.patch.listId).toBeUndefined();
    expect(result!.patch.sortOrder > t3.sortOrder).toBe(true);
    expect(result!.nextGroups[0]?.tasks.map((t) => t.id)).toEqual(['t2', 't3', 't1']);
  });

  it('updates dueDate and sortOrder on cross-group drop in next7', () => {
    const t1 = makeTask({ id: 't1', dueDate: '2026-12-15', sortOrder: 'a0' });
    const t2 = makeTask({ id: 't2', dueDate: '2026-12-16', sortOrder: 'a1' });
    const t3 = makeTask({ id: 't3', dueDate: '2026-12-16', sortOrder: 'a3' });
    const originGroups: TaskGroup[] = [
      {
        id: 'day-2026-12-15',
        title: '明天',
        tasks: [t1],
        dropPatch: { dueDate: '2026-12-15' },
      },
      {
        id: 'day-2026-12-16',
        title: '后天',
        tasks: [t2, t3],
        dropPatch: { dueDate: '2026-12-16' },
      },
    ];

    const draft = moveTaskInGroups(originGroups, 't1', 't3', false);
    const result = computeTaskDropUpdate(originGroups, draft, 't1', 't1');
    expect(result).not.toBeNull();
    expect(result!.patch.dueDate).toBe('2026-12-16');
    expect(result!.patch.sortOrder > t2.sortOrder).toBe(true);
    expect(result!.patch.sortOrder < t3.sortOrder).toBe(true);

    const directResult = computeTaskDropUpdate(originGroups, originGroups, 't1', 't3');
    expect(directResult).not.toBeNull();
    expect(directResult!.patch.dueDate).toBe('2026-12-16');
    expect(directResult!.patch.sortOrder > t2.sortOrder).toBe(true);
    expect(directResult!.patch.sortOrder < t3.sortOrder).toBe(true);
  });

  it('updates listId and sortOrder on cross-group drop in all view', () => {
    const t1 = makeTask({ id: 't1', listId: 'inbox', sortOrder: 'a0' });
    const t2 = makeTask({ id: 't2', listId: 'work', sortOrder: 'a2' });
    const originGroups: TaskGroup[] = [
      { id: 'list-inbox', title: '收集箱', tasks: [t1], dropPatch: { listId: 'inbox' } },
      { id: 'list-work', title: '工作', tasks: [t2], dropPatch: { listId: 'work' } },
    ];

    const draft = moveTaskInGroups(originGroups, 't1', 't2', false);
    const result = computeTaskDropUpdate(originGroups, draft, 't1', 't1');
    expect(result).not.toBeNull();
    expect(result!.patch.listId).toBe('work');
    expect(result!.patch.sortOrder < t2.sortOrder).toBe(true);
  });

  it('returns null when dropped back at original position', () => {
    const t1 = makeTask({ id: 't1', sortOrder: 'a0' });
    const t2 = makeTask({ id: 't2', sortOrder: 'a1' });
    const groups: TaskGroup[] = [{ id: 'default', title: '', tasks: [t1, t2] }];

    expect(computeTaskDropUpdate(groups, groups, 't1', 't1')).toBeNull();
  });

  it('computes sortOrder strictly within same isPinned partition', () => {
    const p1 = makeTask({ id: 'p1', isPinned: true, sortOrder: 'a5' });
    const u1 = makeTask({ id: 'u1', isPinned: false, sortOrder: 'a0' });
    const u2 = makeTask({ id: 'u2', isPinned: false, sortOrder: 'a2' });
    const groups: TaskGroup[] = [{ id: 'default', title: '', tasks: [p1, u1, u2] }];

    // Dragging unpinned u2 over pinned p1 clamps insertion to index 1 (before u1, after p1),
    // so sortOrder must be generated < u1.sortOrder ('a0'), NOT between p1 ('a5') and u1 ('a0').
    const result = computeTaskDropUpdate(groups, groups, 'u2', 'p1');
    expect(result).not.toBeNull();
    expect(result!.patch.sortOrder < u1.sortOrder).toBe(true);
    expect(result!.nextGroups[0]?.tasks.map((t) => t.id)).toEqual(['p1', 'u2', 'u1']);
  });
});
