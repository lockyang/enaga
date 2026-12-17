import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type {
  ConflictRecordEntity,
  HabitEntity,
  HabitLogEntity,
  PomodoroSessionEntity,
} from '../../src/core/types';
import { EnagaDatabase } from '../../src/db/dexie';
import { createRepositories } from '../../src/db/repositories';

describe('EnagaDatabase & repositories', () => {
  let db: EnagaDatabase;
  let now = 1_700_000_000_000;

  beforeEach(() => {
    now = 1_700_000_000_000;
    db = new EnagaDatabase(`test_${crypto.randomUUID()}`);
  });

  afterEach(async () => {
    db.close();
    await db.delete();
  });

  it('initializes syncMeta and singleton settings idempotently', async () => {
    const repo = createRepositories(db, () => now);
    const first = await repo.ensureInitialized();
    expect(first.syncMeta.key).toBe('primary');
    expect(first.syncMeta.deviceId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
    );
    expect(first.syncMeta.lastLogicalClock).toBe(0);
    expect(first.syncMeta.hasPendingLocalChanges).toBe(false);
    expect(first.settings.id).toBe('singleton');

    const second = await repo.ensureInitialized();
    expect(second.syncMeta.deviceId).toBe(first.syncMeta.deviceId);
  });

  it('maintains monotonic logical clock, selective fieldClock, dirty flag, and rollback atomicity', async () => {
    const repo = createRepositories(db, () => now);
    const { syncMeta } = await repo.ensureInitialized();

    const created = await repo.createTask({ title: 'Write spec', priority: 1 });
    expect(created.createdAt).toBe(now);
    expect(created.updatedAt).toBe(now);
    expect(created.fieldClock.title).toEqual({ ts: now, deviceId: syncMeta.deviceId });
    expect(created.fieldClock.priority).toEqual({ ts: now, deviceId: syncMeta.deviceId });

    let meta = await repo.getSyncMeta();
    expect(meta.lastLogicalClock).toBe(now);
    expect(meta.hasPendingLocalChanges).toBe(true);

    // Simulate local clock skew moving backwards by 1 hour
    now -= 3_600_000;
    const updated = await repo.updateTask(created.id, { title: 'Write final spec' });
    const expectedNextTs = 1_700_000_000_001;
    expect(updated.updatedAt).toBe(expectedNextTs);
    expect(updated.fieldClock.title).toEqual({ ts: expectedNextTs, deviceId: syncMeta.deviceId });
    // Untouched fields retain original timestamp
    expect(updated.fieldClock.priority).toEqual({
      ts: 1_700_000_000_000,
      deviceId: syncMeta.deviceId,
    });

    await repo.markSynced({ lastHeadRevisionId: 'rev-1', lastSyncAt: expectedNextTs });
    meta = await repo.getSyncMeta();
    expect(meta.hasPendingLocalChanges).toBe(false);
    expect(meta.lastHeadRevisionId).toBe('rev-1');

    // Missing entity throws and rolls back transaction without dirtying syncMeta
    await expect(repo.updateTask('non-existent', { title: 'oops' })).rejects.toThrow(
      /Task not found/,
    );
    meta = await repo.getSyncMeta();
    expect(meta.hasPendingLocalChanges).toBe(false);
    expect(meta.lastLogicalClock).toBe(expectedNextTs);
  });

  it('supports task CRUD, completion toggle, subtasks, softDelete, restore, and purge', async () => {
    const repo = createRepositories(db, () => (now += 10));
    const task = await repo.createTask({
      title: 'Prepare release',
      subtasks: [{ id: 'sub-1', title: 'Run tests', sortOrder: 'a0' }],
    });

    const completed = await repo.toggleTaskComplete(task.id, true);
    expect(completed.status).toBe('completed');
    expect(completed.completedAt).toBe(completed.updatedAt);
    expect(completed.fieldClock.status?.ts).toBe(completed.updatedAt);
    expect(completed.fieldClock.completedAt?.ts).toBe(completed.updatedAt);

    const reopened = await repo.toggleTaskComplete(task.id, false);
    expect(reopened.status).toBe('active');
    expect(reopened.completedAt).toBeNull();

    const withSubtask = await repo.upsertSubtask(task.id, {
      id: 'sub-2',
      title: 'Deploy worker',
      sortOrder: 'a1',
    });
    expect(withSubtask.subtasks).toHaveLength(2);

    const editedSubtask = await repo.upsertSubtask(task.id, {
      id: 'sub-1',
      completed: true,
    });
    expect(editedSubtask.subtasks[0]?.completed).toBe(true);
    expect(editedSubtask.subtasks[0]?.fieldClock.completed?.ts).toBe(editedSubtask.updatedAt);

    const subDeleted = await repo.softDeleteSubtask(task.id, 'sub-2');
    expect(subDeleted.subtasks[1]?.deletedAt).toBe(subDeleted.updatedAt);

    const trashed = await repo.softDeleteTask(task.id);
    expect(trashed.deletedAt).not.toBeNull();
    expect(await repo.listTasksBySmartView('trash', '2026-12-10')).toHaveLength(1);
    expect(await repo.listTasksBySmartView('all', '2026-12-10')).toHaveLength(0);

    const restored = await repo.restoreTask(task.id);
    expect(restored.deletedAt).toBeNull();
    expect(restored.restoredAt).toBeGreaterThan(trashed.deletedAt ?? 0);
    expect(await repo.listTasksBySmartView('trash', '2026-12-10')).toHaveLength(0);
    expect(await repo.listTasksBySmartView('all', '2026-12-10')).toHaveLength(1);

    await repo.purgeTask(task.id);
    expect(await repo.getTask(task.id)).toBeUndefined();
  });

  it('queries *tags multi-entry index and [habitId+date] composite index', async () => {
    const repo = createRepositories(db, () => (now += 10));
    await repo.createTask({ title: 'Work A', tags: ['tag-work', 'tag-urgent'] });
    await repo.createTask({ title: 'Work B', tags: ['tag-work'] });
    await repo.createTask({ title: 'Home C', tags: ['tag-home'] });

    const workViaDexie = await db.tasks.where('tags').equals('tag-work').toArray();
    expect(workViaDexie.map((t) => t.title).sort()).toEqual(['Work A', 'Work B']);

    const urgentViaView = await repo.listTasksBySmartView(
      'all',
      '2026-12-10',
      undefined,
      'tag-urgent',
    );
    expect(urgentViaView.map((t) => t.title)).toEqual(['Work A']);

    const log1: HabitLogEntity = {
      id: 'log-1',
      habitId: 'habit-read',
      date: '2026-12-10',
      status: 'done',
      note: '20 pages',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      restoredAt: null,
      fieldClock: {},
    };
    const log2: HabitLogEntity = {
      ...log1,
      id: 'log-2',
      date: '2026-12-11',
      status: 'skipped',
    };
    await db.habitLogs.bulkPut([log1, log2]);

    const found = await db.habitLogs
      .where('[habitId+date]')
      .equals(['habit-read', '2026-12-10'])
      .first();
    expect(found?.id).toBe('log-1');
    expect(found?.note).toBe('20 pages');
  });

  it('filters smart views accurately (inbox, today, next7, all, completed, trash)', async () => {
    const repo = createRepositories(db, () => (now += 10));
    const today = '2026-12-10';

    await repo.createTask({ id: 't-inbox-overdue', title: 'Overdue', dueDate: '2026-12-08' });
    await repo.createTask({
      id: 't-work-today',
      title: 'Today work',
      listId: 'list-work',
      dueDate: '2026-12-10',
      isPinned: true,
    });
    await repo.createTask({
      id: 't-work-day3',
      title: 'Day 3',
      listId: 'list-work',
      dueDate: '2026-12-13',
    });
    await repo.createTask({
      id: 't-work-day6',
      title: 'Day 6',
      listId: 'list-work',
      dueDate: '2026-12-16',
    });
    await repo.createTask({
      id: 't-work-day7',
      title: 'Day 7',
      listId: 'list-work',
      dueDate: '2026-12-17',
    });
    await repo.createTask({ id: 't-inbox-nodate', title: 'No date' });
    await repo.createTask({
      id: 't-done',
      title: 'Completed task',
      status: 'completed',
      dueDate: '2026-12-10',
    });
    const toTrash = await repo.createTask({
      id: 't-trashed',
      title: 'Trashed',
      dueDate: '2026-12-10',
    });
    await repo.softDeleteTask(toTrash.id);

    const inboxIds = (await repo.listTasksBySmartView('inbox', today)).map((t) => t.id);
    expect(inboxIds.sort()).toEqual(['t-inbox-nodate', 't-inbox-overdue']);

    const todayIds = (await repo.listTasksBySmartView('today', today)).map((t) => t.id);
    expect(todayIds).toEqual(['t-work-today', 't-inbox-overdue']);

    const next7Ids = (await repo.listTasksBySmartView('next7', today)).map((t) => t.id);
    expect(next7Ids).toEqual(['t-work-today', 't-work-day3', 't-work-day6']);

    const allWorkIds = (await repo.listTasksBySmartView('all', today, 'list-work')).map(
      (t) => t.id,
    );
    expect(allWorkIds).toHaveLength(4);

    const completedIds = (await repo.listTasksBySmartView('completed', today)).map((t) => t.id);
    expect(completedIds).toEqual(['t-done']);

    const trashIds = (await repo.listTasksBySmartView('trash', today)).map((t) => t.id);
    expect(trashIds).toEqual(['t-trashed']);
  });

  it('supports list, folder, tag, settings CRUD and conflict records', async () => {
    const repo = createRepositories(db, () => (now += 10));
    await repo.ensureInitialized();

    const folder = await repo.createFolder({ name: 'Projects', sortOrder: 'a0' });
    const list = await repo.createList({ name: 'Backend', folderId: folder.id, sortOrder: 'a0' });
    const tag = await repo.createTag({ name: 'urgent', color: '#E5484D', sortOrder: 'a0' });

    const updatedFolder = await repo.updateFolder(folder.id, { collapsed: true });
    expect(updatedFolder.collapsed).toBe(true);
    expect(updatedFolder.fieldClock.collapsed?.ts).toBe(updatedFolder.updatedAt);

    const updatedList = await repo.updateList(list.id, { sortBy: 'priority' });
    expect(updatedList.sortBy).toBe('priority');
    expect(updatedList.fieldClock.sortBy?.ts).toBe(updatedList.updatedAt);

    const updatedTag = await repo.updateTag(tag.id, { name: 'p0' });
    expect(updatedTag.name).toBe('p0');
    expect(updatedTag.fieldClock.name?.ts).toBe(updatedTag.updatedAt);

    const settings = await repo.updateSettings({
      theme: 'dark',
      pomodoroWorkMinutes: 50,
      pmThresholdHour: 5,
    });
    expect(settings.theme).toBe('dark');
    expect(settings.pomodoroWorkMinutes).toBe(50);
    expect(settings.pmThresholdHour).toBe(5);
    expect(settings.fieldClock.theme?.ts).toBe(settings.updatedAt);
    expect(settings.fieldClock.pmThresholdHour?.ts).toBe(settings.updatedAt);
    expect(settings.fieldClock.weekStart).toBeUndefined();

    await repo.softDeleteList(list.id);
    await repo.softDeleteFolder(folder.id);
    await repo.softDeleteTag(tag.id);
    expect(await repo.listLists()).toHaveLength(0);
    expect(await repo.listFolders()).toHaveLength(0);
    expect(await repo.listTags()).toHaveLength(0);
    expect(await repo.listLists(true)).toHaveLength(1);

    const conflict: ConflictRecordEntity = {
      id: 'c-1',
      taskId: 't-1',
      taskTitle: 'Task',
      field: 'content',
      discardedValue: 'old note',
      keptValue: 'new note',
      discardedAt: now,
      sourceDeviceId: 'dev-remote',
      detectedAt: now + 1,
      resolved: false,
    };
    await repo.recordConflicts([conflict]);
    expect(await repo.listConflicts(true)).toHaveLength(1);
    await repo.resolveConflict('c-1');
    expect(await repo.listConflicts(true)).toHaveLength(0);
    expect(await repo.listConflicts(false)).toHaveLength(1);
  });

  it('round-trips exportActiveSnapshot and applyMergedSnapshot atomically', async () => {
    const repo = createRepositories(db, () => (now += 10));
    const { syncMeta } = await repo.ensureInitialized();
    const list = await repo.createList({ id: 'l-1', name: 'Personal' });
    const folder = await repo.createFolder({ id: 'f-1', name: 'Life' });
    const tag = await repo.createTag({ id: 'tag-1', name: 'focus' });
    await repo.createTask({ id: 't-1', title: 'Read book', listId: list.id, tags: [tag.id] });
    await repo.updateSettings({ theme: 'light' });

    const session: PomodoroSessionEntity = {
      id: 'p-1',
      taskId: 't-1',
      startedAt: now,
      endedAt: now + 1500,
      durationSec: 1500,
      mode: 'countdown',
      completed: true,
      note: 'Deep focus',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      restoredAt: null,
      fieldClock: {},
    };
    const habit: HabitEntity = {
      id: 'h-1',
      name: 'Stretch',
      icon: 'flame',
      color: '#3F74B8',
      frequency: 'daily',
      targetDays: [0, 1, 2, 3, 4, 5, 6],
      targetCountPerWeek: 7,
      sortOrder: 'a0',
      archived: false,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      restoredAt: null,
      fieldClock: {},
    };
    await db.pomodoroSessions.put(session);
    await db.habits.put(habit);

    const snapshot = await repo.exportActiveSnapshot();
    expect(snapshot.schemaVersion).toBe(1);
    expect(snapshot.lastModifiedByDevice).toBe(syncMeta.deviceId);
    expect(snapshot.tasks).toHaveLength(1);
    expect(snapshot.lists).toHaveLength(1);
    expect(snapshot.folders).toHaveLength(1);
    expect(snapshot.tags).toHaveLength(1);
    expect(snapshot.pomodoroSessions).toHaveLength(1);
    expect(snapshot.habits).toHaveLength(1);
    expect(snapshot.settings.theme).toBe('light');

    const db2 = new EnagaDatabase(`test_target_${crypto.randomUUID()}`);
    try {
      const repo2 = createRepositories(db2, () => now - 50_000);
      await repo2.ensureInitialized();
      const metaAfter = await repo2.applyMergedSnapshot(snapshot, { markClean: true });
      expect(metaAfter.hasPendingLocalChanges).toBe(false);
      expect(metaAfter.lastLogicalClock).toBeGreaterThanOrEqual(snapshot.exportedAt);

      const exported2 = await repo2.exportActiveSnapshot();
      expect(exported2.tasks).toEqual(snapshot.tasks);
      expect(exported2.lists).toEqual(snapshot.lists);
      expect(exported2.folders).toEqual([folder]);
      expect(exported2.tags).toEqual(snapshot.tags);
      expect(exported2.settings).toEqual(snapshot.settings);
      expect(exported2.pomodoroSessions).toEqual(snapshot.pomodoroSessions);
      expect(exported2.habits).toEqual(snapshot.habits);
    } finally {
      db2.close();
      await db2.delete();
    }
  });

  it('orders same-day tasks chronologically by dueTime before all-day in today and next7 views', async () => {
    const repo = createRepositories(db, () => (now += 10));
    const today = '2026-12-10';

    await repo.createTask({ id: 'td-allday', title: 'All day', dueDate: today, sortOrder: 'a0' });
    await repo.createTask({
      id: 'td-1600',
      title: 'Late',
      dueDate: today,
      dueTime: '16:00',
      sortOrder: 'a1',
    });
    await repo.createTask({
      id: 'td-0900',
      title: 'Early',
      dueDate: today,
      dueTime: '09:00',
      sortOrder: 'a2',
    });
    await repo.createTask({
      id: 'tm-allday',
      title: 'Tomorrow all day',
      dueDate: '2026-12-11',
      sortOrder: 'a0',
    });
    await repo.createTask({
      id: 'tm-1030',
      title: 'Tomorrow timed',
      dueDate: '2026-12-11',
      dueTime: '10:30',
      sortOrder: 'a1',
    });

    const todayIds = (await repo.listTasksBySmartView('today', today)).map((t) => t.id);
    expect(todayIds).toEqual(['td-0900', 'td-1600', 'td-allday']);

    const next7Ids = (await repo.listTasksBySmartView('next7', today)).map((t) => t.id);
    expect(next7Ids).toEqual(['td-0900', 'td-1600', 'td-allday', 'tm-1030', 'tm-allday']);
  });
});
