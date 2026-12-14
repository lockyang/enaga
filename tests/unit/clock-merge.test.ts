import { describe, expect, it } from 'vitest';
import {
  buildFieldClock,
  compareFieldStamps,
  getSnapshotMaxStampTs,
  nextLogicalTimestamp,
} from '../../src/core/clock';
import {
  HABIT_LOG_SYNC_FIELDS,
  HABIT_SYNC_FIELDS,
  LIST_SYNC_FIELDS,
  mergeSnapshots,
  POMODORO_SYNC_FIELDS,
  SETTINGS_SYNC_FIELDS,
  TASK_SYNC_FIELDS,
} from '../../src/core/merge';
import type {
  DriveActiveSnapshot,
  FolderEntity,
  HabitEntity,
  HabitLogEntity,
  ListEntity,
  PomodoroSessionEntity,
  SubtaskItem,
  TagEntity,
  TaskEntity,
  UserSettingsEntity,
} from '../../src/core/types';
import { TOMBSTONE_RETENTION_MS } from '../../src/core/types';

function makeSubtask(overrides: Partial<SubtaskItem> & { id: string }): SubtaskItem {
  const ts = overrides.updatedAt ?? 1000;
  return {
    title: 'Subtask',
    completed: false,
    sortOrder: 'a0',
    updatedAt: ts,
    deletedAt: null,
    restoredAt: null,
    fieldClock: buildFieldClock(['title', 'completed', 'sortOrder'], ts, 'dev-a'),
    ...overrides,
  };
}

function makeTask(overrides: Partial<TaskEntity> & { id: string }): TaskEntity {
  const ts = overrides.updatedAt ?? 1000;
  return {
    listId: 'inbox',
    title: 'Task',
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
    createdAt: 1000,
    updatedAt: ts,
    deletedAt: null,
    restoredAt: null,
    fieldClock: buildFieldClock(TASK_SYNC_FIELDS, ts, 'dev-a'),
    ...overrides,
  };
}

function makeSettings(overrides: Partial<UserSettingsEntity> = {}): UserSettingsEntity {
  const ts = overrides.updatedAt ?? 1000;
  return {
    id: 'singleton',
    theme: 'light',
    weekStart: 1,
    defaultListId: 'inbox',
    showOverdueInToday: true,
    enableSwipeGestures: true,
    pomodoroWorkMinutes: 25,
    pomodoroBreakMinutes: 5,
    createdAt: 1000,
    updatedAt: ts,
    deletedAt: null,
    restoredAt: null,
    fieldClock: buildFieldClock(SETTINGS_SYNC_FIELDS, ts, 'dev-a'),
    ...overrides,
  };
}

function makeSnapshot(overrides: Partial<DriveActiveSnapshot> = {}): DriveActiveSnapshot {
  return {
    schemaVersion: 1,
    exportedAt: 1000,
    lastModifiedByDevice: 'dev-a',
    tasks: [],
    lists: [],
    folders: [],
    tags: [],
    settings: makeSettings(),
    pomodoroSessions: [],
    habits: [],
    habitLogs: [],
    ...overrides,
  };
}

describe('logical clock & skew protection', () => {
  it('protects monotonicity when local clock skews backward by 1 hour', () => {
    const baseWallTime = 1_750_000_000_000;
    const remoteMaxTs = baseWallTime + 5000;
    const skewedLocalWallTime = baseWallTime - 60 * 60 * 1000;

    const tsAfterSkew = nextLogicalTimestamp(remoteMaxTs, skewedLocalWallTime);
    expect(tsAfterSkew).toBe(remoteMaxTs + 1);
    expect(tsAfterSkew).toBeGreaterThan(remoteMaxTs);

    const priorStamp = { ts: remoteMaxTs, deviceId: 'dev-b' };
    const skewedEditStamp = { ts: tsAfterSkew, deviceId: 'dev-a' };
    expect(compareFieldStamps(skewedEditStamp, priorStamp)).toBeGreaterThan(0);
  });

  it('breaks same-millisecond ties deterministically by deviceId', () => {
    expect(
      compareFieldStamps({ ts: 5000, deviceId: 'dev-b' }, { ts: 5000, deviceId: 'dev-a' }),
    ).toBeGreaterThan(0);
    expect(
      compareFieldStamps({ ts: 5000, deviceId: 'dev-a' }, { ts: 5000, deviceId: 'dev-b' }),
    ).toBeLessThan(0);
    expect(
      compareFieldStamps({ ts: 5000, deviceId: 'dev-a' }, { ts: 5000, deviceId: 'dev-a' }),
    ).toBe(0);
  });
});

describe('mergeSnapshots field-level LWW, commutativity, and idempotency', () => {
  it('merges non-overlapping task fields from two devices without data loss', () => {
    const baseTask = makeTask({
      id: 't1',
      title: 'Prepare report',
      content: 'Initial draft',
      priority: 1,
    });

    const localTask: TaskEntity = {
      ...baseTask,
      status: 'completed',
      completedAt: 2000,
      updatedAt: 2000,
      fieldClock: {
        ...baseTask.fieldClock,
        status: { ts: 2000, deviceId: 'dev-a' },
        completedAt: { ts: 2000, deviceId: 'dev-a' },
      },
    };

    const remoteTask: TaskEntity = {
      ...baseTask,
      content: 'Updated offline notes',
      priority: 3,
      updatedAt: 2500,
      fieldClock: {
        ...baseTask.fieldClock,
        content: { ts: 2500, deviceId: 'dev-b' },
        priority: { ts: 2500, deviceId: 'dev-b' },
      },
    };

    const result = mergeSnapshots(
      makeSnapshot({ exportedAt: 2000, lastModifiedByDevice: 'dev-a', tasks: [localTask] }),
      makeSnapshot({ exportedAt: 2500, lastModifiedByDevice: 'dev-b', tasks: [remoteTask] }),
      { now: 3000, lastSyncedAt: 1500 },
    );

    expect(result.conflicts).toHaveLength(0);
    expect(result.snapshot.tasks).toHaveLength(1);
    const merged = result.snapshot.tasks[0]!;
    expect(merged.status).toBe('completed');
    expect(merged.completedAt).toBe(2000);
    expect(merged.content).toBe('Updated offline notes');
    expect(merged.priority).toBe(3);
    expect(result.maxLogicalClock).toBe(2500);
    expect(getSnapshotMaxStampTs(result.snapshot)).toBe(2500);
  });

  it('is strictly commutative and idempotent across all entity collections', () => {
    const listA: ListEntity = {
      id: 'l1',
      name: 'Work',
      folderId: 'f1',
      color: '#3F74B8',
      icon: 'briefcase',
      sortOrder: 'a0',
      sortBy: 'manual',
      archived: false,
      createdAt: 1000,
      updatedAt: 2000,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(LIST_SYNC_FIELDS, 2000, 'dev-a'),
    };
    const listB: ListEntity = {
      ...listA,
      color: '#E5484D',
      archived: true,
      updatedAt: 2200,
      fieldClock: {
        ...listA.fieldClock,
        color: { ts: 2200, deviceId: 'dev-b' },
        archived: { ts: 2200, deviceId: 'dev-b' },
      },
    };
    const folderA: FolderEntity = {
      id: 'f1',
      name: 'Areas',
      sortOrder: 'a0',
      collapsed: false,
      createdAt: 1000,
      updatedAt: 1500,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(['name', 'sortOrder', 'collapsed'], 1500, 'dev-a'),
    };
    const tagB: TagEntity = {
      id: 'tag1',
      name: 'urgent',
      color: '#E5484D',
      sortOrder: 'a0',
      createdAt: 1000,
      updatedAt: 1800,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(['name', 'color', 'sortOrder'], 1800, 'dev-b'),
    };
    const sessionA: PomodoroSessionEntity = {
      id: 'p1',
      taskId: 't1',
      startedAt: 1000,
      endedAt: 2500,
      durationSec: 1500,
      mode: 'countdown',
      completed: true,
      note: 'Focus',
      createdAt: 1000,
      updatedAt: 2500,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(POMODORO_SYNC_FIELDS, 2500, 'dev-a'),
    };
    const habitB: HabitEntity = {
      id: 'h1',
      name: 'Read',
      icon: 'book',
      color: '#3F74B8',
      frequency: 'weekly_days',
      targetDays: [1, 3, 5],
      targetCountPerWeek: 3,
      sortOrder: 'a0',
      archived: false,
      createdAt: 1000,
      updatedAt: 2400,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(HABIT_SYNC_FIELDS, 2400, 'dev-b'),
    };
    const habitLogA: HabitLogEntity = {
      id: 'hl1',
      habitId: 'h1',
      date: '2026-12-10',
      status: 'done',
      note: '20 pages',
      createdAt: 1000,
      updatedAt: 2600,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(HABIT_LOG_SYNC_FIELDS, 2600, 'dev-a'),
    };

    const taskA = makeTask({
      id: 't1',
      title: 'Alpha',
      content: 'Note A',
      tags: ['tag1'],
      sortOrder: 'a1',
      updatedAt: 2100,
      fieldClock: buildFieldClock(TASK_SYNC_FIELDS, 2100, 'dev-a'),
      subtasks: [
        makeSubtask({ id: 's2', title: 'Second', sortOrder: 'a1', updatedAt: 2100 }),
        makeSubtask({ id: 's1', title: 'First A', sortOrder: 'a0', updatedAt: 2000 }),
      ],
    });
    const taskB = makeTask({
      id: 't1',
      title: 'Alpha B',
      content: 'Note B',
      tags: ['tag1', 'tag2'],
      sortOrder: 'a0',
      updatedAt: 2100,
      fieldClock: {
        ...buildFieldClock(TASK_SYNC_FIELDS, 2100, 'dev-b'),
        title: { ts: 2000, deviceId: 'dev-a' },
      },
      subtasks: [
        makeSubtask({
          id: 's1',
          title: 'First B',
          completed: true,
          sortOrder: 'a0',
          updatedAt: 2200,
          fieldClock: buildFieldClock(['title', 'completed', 'sortOrder'], 2200, 'dev-b'),
        }),
        makeSubtask({ id: 's3', title: 'Third', sortOrder: 'a2', updatedAt: 2200 }),
      ],
    });

    const snapA = makeSnapshot({
      exportedAt: 3000,
      lastModifiedByDevice: 'dev-a',
      tasks: [taskA, makeTask({ id: 't2', sortOrder: 'a2' })],
      lists: [listA],
      folders: [folderA],
      pomodoroSessions: [sessionA],
      habitLogs: [habitLogA],
      settings: makeSettings({ theme: 'dark', updatedAt: 3000 }),
    });
    const snapB = makeSnapshot({
      exportedAt: 3000,
      lastModifiedByDevice: 'dev-b',
      tasks: [taskB, makeTask({ id: 't3', sortOrder: 'a0' })],
      lists: [listB],
      tags: [tagB],
      habits: [habitB],
      settings: makeSettings({
        weekStart: 0,
        pmThresholdHour: 6,
        updatedAt: 3100,
        fieldClock: {
          ...makeSettings().fieldClock,
          weekStart: { ts: 3100, deviceId: 'dev-b' },
          pmThresholdHour: { ts: 3100, deviceId: 'dev-b' },
        },
      }),
    });

    const ab = mergeSnapshots(snapA, snapB, { now: 5000, lastSyncedAt: 1500 });
    const ba = mergeSnapshots(snapB, snapA, { now: 5000, lastSyncedAt: 1500 });
    expect(ab.snapshot).toEqual(ba.snapshot);
    expect(ab.conflicts).toEqual(ba.conflicts);
    expect(ab.maxLogicalClock).toBe(ba.maxLogicalClock);
    expect(ab.snapshot.pomodoroSessions).toHaveLength(1);
    expect(ab.snapshot.habits).toHaveLength(1);
    expect(ab.snapshot.habitLogs).toHaveLength(1);
    expect(ab.snapshot.settings.theme).toBe('dark');
    expect(ab.snapshot.settings.weekStart).toBe(0);
    expect(ab.snapshot.settings.pmThresholdHour).toBe(6);

    const abThenB = mergeSnapshots(ab.snapshot, snapB, { now: 5000, lastSyncedAt: 1500 });
    expect(abThenB.snapshot).toEqual(ab.snapshot);
  });
});

describe('Tombstone vs Restore and 30-day physical GC', () => {
  it('resolves delete vs restore using latest timestamp across devices', () => {
    const deletedEarlier = makeTask({
      id: 't1',
      deletedAt: 5000,
      restoredAt: null,
      updatedAt: 5000,
    });
    const restoredLater = makeTask({
      id: 't1',
      deletedAt: null,
      restoredAt: 6000,
      updatedAt: 6000,
    });

    const resRestored = mergeSnapshots(
      makeSnapshot({ tasks: [deletedEarlier] }),
      makeSnapshot({ tasks: [restoredLater] }),
      { now: 7000 },
    );
    expect(resRestored.snapshot.tasks[0]?.deletedAt).toBeNull();
    expect(resRestored.snapshot.tasks[0]?.restoredAt).toBe(6000);

    const deletedAgain = makeTask({ id: 't1', deletedAt: 8000, restoredAt: 6000, updatedAt: 8000 });
    const resDeleted = mergeSnapshots(
      makeSnapshot({ tasks: [restoredLater] }),
      makeSnapshot({ tasks: [deletedAgain] }),
      { now: 9000 },
    );
    expect(resDeleted.snapshot.tasks[0]?.deletedAt).toBe(8000);
    expect(resDeleted.snapshot.tasks[0]?.restoredAt).toBe(6000);
  });

  it('retains tombstones at exact 30-day boundary and drops after 30 days + 1ms', () => {
    const deletedAt = 10_000;
    const singleSidedTombstone = makeTask({ id: 't-single', deletedAt, updatedAt: deletedAt });
    const taskWithTombstoneSubtask = makeTask({
      id: 't-parent',
      subtasks: [
        makeSubtask({ id: 'sub-keep', deletedAt: null }),
        makeSubtask({ id: 'sub-gc', deletedAt }),
      ],
    });

    const atBoundary = mergeSnapshots(
      makeSnapshot({ tasks: [singleSidedTombstone, taskWithTombstoneSubtask] }),
      makeSnapshot(),
      { now: deletedAt + TOMBSTONE_RETENTION_MS },
    );
    expect(atBoundary.snapshot.tasks.map((t) => t.id)).toEqual(['t-parent', 't-single']);
    expect(atBoundary.snapshot.tasks[0]?.subtasks.map((s) => s.id)).toEqual(['sub-gc', 'sub-keep']);

    const pastBoundary = mergeSnapshots(
      makeSnapshot({ tasks: [singleSidedTombstone, taskWithTombstoneSubtask] }),
      makeSnapshot(),
      { now: deletedAt + TOMBSTONE_RETENTION_MS + 1 },
    );
    expect(pastBoundary.snapshot.tasks.map((t) => t.id)).toEqual(['t-parent']);
    expect(pastBoundary.snapshot.tasks[0]?.subtasks.map((s) => s.id)).toEqual(['sub-keep']);
  });
});

describe('ConflictRecordEntity emission and subtask merging', () => {
  it('emits ConflictRecordEntity on concurrent content edits and skips non-concurrent edits', () => {
    const base = makeTask({ id: 't1', title: 'Spec review', content: 'v1' });
    const localEdit = makeTask({
      ...base,
      content: 'Local notes',
      updatedAt: 2000,
      fieldClock: { ...base.fieldClock, content: { ts: 2000, deviceId: 'dev-a' } },
    });
    const remoteEdit = makeTask({
      ...base,
      content: 'Remote notes',
      updatedAt: 2500,
      fieldClock: { ...base.fieldClock, content: { ts: 2500, deviceId: 'dev-b' } },
    });

    const concurrent = mergeSnapshots(
      makeSnapshot({ tasks: [localEdit] }),
      makeSnapshot({ tasks: [remoteEdit] }),
      { now: 3000, lastSyncedAt: 1500 },
    );
    expect(concurrent.snapshot.tasks[0]?.content).toBe('Remote notes');
    expect(concurrent.conflicts).toEqual([
      {
        id: 'conflict:t1:2500:2000',
        taskId: 't1',
        taskTitle: 'Spec review',
        field: 'content',
        discardedValue: 'Local notes',
        keptValue: 'Remote notes',
        discardedAt: 2000,
        sourceDeviceId: 'dev-a',
        detectedAt: 3000,
        resolved: false,
      },
    ]);

    const sequential = mergeSnapshots(
      makeSnapshot({ tasks: [localEdit] }),
      makeSnapshot({ tasks: [remoteEdit] }),
      { now: 3000, lastSyncedAt: 2200 },
    );
    expect(sequential.conflicts).toHaveLength(0);

    const blankVsNonEmpty = mergeSnapshots(
      makeSnapshot({
        tasks: [
          makeTask({
            id: 't2',
            content: '   ',
            fieldClock: { content: { ts: 2000, deviceId: 'dev-a' } },
          }),
        ],
      }),
      makeSnapshot({
        tasks: [
          makeTask({
            id: 't2',
            content: 'Real note',
            fieldClock: { content: { ts: 2500, deviceId: 'dev-b' } },
          }),
        ],
      }),
      { now: 3000, lastSyncedAt: null },
    );
    expect(blankVsNonEmpty.conflicts).toHaveLength(0);
  });

  it('merges subtasks independently for concurrent add, edit, toggle, and delete/restore', () => {
    const local = makeTask({
      id: 't1',
      subtasks: [
        makeSubtask({
          id: 's1',
          title: 'Step 1',
          completed: true,
          sortOrder: 'a0',
          updatedAt: 2200,
          fieldClock: {
            title: { ts: 1000, deviceId: 'dev-a' },
            completed: { ts: 2200, deviceId: 'dev-a' },
            sortOrder: { ts: 1000, deviceId: 'dev-a' },
          },
        }),
        makeSubtask({ id: 's2', title: 'Local added', sortOrder: 'a1', updatedAt: 2100 }),
        makeSubtask({
          id: 's4',
          title: 'Deleted',
          sortOrder: 'a3',
          deletedAt: 2300,
          updatedAt: 2300,
        }),
      ],
    });
    const remote = makeTask({
      id: 't1',
      subtasks: [
        makeSubtask({
          id: 's1',
          title: 'Step 1 renamed',
          completed: false,
          sortOrder: 'a0',
          updatedAt: 2100,
          fieldClock: {
            title: { ts: 2100, deviceId: 'dev-b' },
            completed: { ts: 1000, deviceId: 'dev-a' },
            sortOrder: { ts: 1000, deviceId: 'dev-a' },
          },
        }),
        makeSubtask({ id: 's3', title: 'Remote added', sortOrder: 'a2', updatedAt: 2150 }),
        makeSubtask({
          id: 's4',
          title: 'Restored',
          sortOrder: 'a3',
          deletedAt: null,
          restoredAt: 2400,
          updatedAt: 2400,
        }),
      ],
    });

    const result = mergeSnapshots(
      makeSnapshot({ tasks: [local] }),
      makeSnapshot({ tasks: [remote] }),
      { now: 3000 },
    );
    const subtasks = result.snapshot.tasks[0]!.subtasks;
    expect(subtasks.map((s) => s.id)).toEqual(['s1', 's2', 's3', 's4']);
    expect(subtasks[0]?.title).toBe('Step 1 renamed');
    expect(subtasks[0]?.completed).toBe(true);
    expect(subtasks[3]?.deletedAt).toBeNull();
    expect(subtasks[3]?.restoredAt).toBe(2400);
  });
});
