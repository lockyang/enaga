import { describe, expect, it } from 'vitest';
import { mergeArchiveFiles, partitionArchivableTasks } from '../../src/core/archive';
import { buildFieldClock } from '../../src/core/clock';
import type { DriveArchiveFile, TaskEntity, TaskSyncField } from '../../src/core/types';
import { ARCHIVE_AFTER_MS } from '../../src/core/types';

const TASK_FIELDS: readonly TaskSyncField[] = ['title', 'content', 'status', 'completedAt'];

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
    fieldClock: buildFieldClock(TASK_FIELDS, ts, 'dev-a'),
    ...overrides,
  };
}

describe('partitionArchivableTasks', () => {
  it('moves completed non-deleted tasks older than 90 days into UTC year buckets', () => {
    const comp2025 = Date.UTC(2025, 11, 31, 23, 59, 59);
    const comp2026 = Date.UTC(2026, 0, 1, 0, 0, 0);
    const now = comp2026 + ARCHIVE_AFTER_MS + 1;

    const tasks: TaskEntity[] = [
      makeTask({ id: 'arch-2025', status: 'completed', completedAt: comp2025 }),
      makeTask({ id: 'arch-2026', status: 'completed', completedAt: comp2026 }),
      makeTask({
        id: 'boundary-keep',
        status: 'completed',
        completedAt: now - ARCHIVE_AFTER_MS,
      }),
      makeTask({ id: 'active-old', status: 'active', completedAt: null, createdAt: 100 }),
      makeTask({
        id: 'deleted-completed',
        status: 'completed',
        completedAt: comp2025,
        deletedAt: comp2025 + 1000,
      }),
    ];

    const { activeTasks, archivesByYear } = partitionArchivableTasks(tasks, now);
    expect(activeTasks.map((t) => t.id)).toEqual([
      'boundary-keep',
      'active-old',
      'deleted-completed',
    ]);
    expect(archivesByYear.get(2025)?.map((t) => t.id)).toEqual(['arch-2025']);
    expect(archivesByYear.get(2026)?.map((t) => t.id)).toEqual(['arch-2026']);
  });
});

describe('mergeArchiveFiles', () => {
  it('creates a new archive file when existing is null and deduplicates incoming tasks', () => {
    const older = makeTask({
      id: 't1',
      title: 'Old title',
      status: 'completed',
      completedAt: 1000,
      updatedAt: 1000,
      fieldClock: {},
    });
    const newer = makeTask({
      id: 't1',
      title: 'New title',
      status: 'completed',
      completedAt: 1000,
      updatedAt: 2000,
      fieldClock: {},
    });
    const second = makeTask({
      id: 't2',
      title: 'Second',
      status: 'completed',
      completedAt: 1200,
      updatedAt: 1200,
    });

    const archive = mergeArchiveFiles(null, 2025, [older, second, newer], 5000);
    expect(archive.schemaVersion).toBe(1);
    expect(archive.year).toBe(2025);
    expect(archive.exportedAt).toBe(5000);
    expect(archive.tasks.map((t) => t.id)).toEqual(['t1', 't2']);
    expect(archive.tasks[0]?.title).toBe('New title');
  });

  it('merges incoming tasks with an existing archive file using field-level LWW', () => {
    const existing: DriveArchiveFile = {
      schemaVersion: 1,
      year: 2026,
      exportedAt: 4000,
      tasks: [
        makeTask({
          id: 't1',
          title: 'Original',
          content: 'Existing content',
          status: 'completed',
          completedAt: 2000,
          updatedAt: 3000,
          fieldClock: buildFieldClock(['title', 'content', 'status', 'completedAt'], 3000, 'dev-a'),
        }),
        makeTask({
          id: 't0',
          title: 'Kept',
          status: 'completed',
          completedAt: 1500,
          updatedAt: 1500,
        }),
      ],
    };

    const incoming: TaskEntity[] = [
      makeTask({
        id: 't1',
        title: 'Updated title',
        content: 'Stale content',
        status: 'completed',
        completedAt: 2000,
        updatedAt: 3500,
        fieldClock: {
          title: { ts: 3500, deviceId: 'dev-b' },
          content: { ts: 2500, deviceId: 'dev-b' },
          status: { ts: 3000, deviceId: 'dev-a' },
          completedAt: { ts: 3000, deviceId: 'dev-a' },
        },
      }),
      makeTask({
        id: 't2',
        title: 'New archived',
        status: 'completed',
        completedAt: 2200,
        updatedAt: 2200,
      }),
    ];

    const merged = mergeArchiveFiles(existing, 2026, incoming, 6000);
    expect(merged.exportedAt).toBe(6000);
    expect(merged.tasks.map((t) => t.id)).toEqual(['t0', 't1', 't2']);

    const t1 = merged.tasks[1]!;
    expect(t1.title).toBe('Updated title');
    expect(t1.content).toBe('Existing content');
  });
});
