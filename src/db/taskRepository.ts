import { buildFieldClock, createFieldStamp, nextLogicalTimestamp } from '../core/clock';
import { normalizeReminders, resolveDefaultTaskReminders } from '../core/reminders';
import {
  DEFAULT_SETTINGS_ID,
  INBOX_LIST_ID,
  type FieldClock,
  type FieldStamp,
  type Priority,
  type RepeatRule,
  type SubtaskItem,
  type SubtaskSyncField,
  type SyncMetaEntity,
  type TaskEntity,
  type TaskStatus,
  type TaskSyncField,
} from '../core/types';
import type { EnagaDatabase } from './dexie';

export type SmartViewType = 'inbox' | 'today' | 'next7' | 'all' | 'completed' | 'trash';

export interface SubtaskInput {
  id?: string | undefined;
  title: string;
  completed?: boolean | undefined;
  sortOrder?: string | undefined;
}

export interface CreateTaskInput {
  id?: string | undefined;
  listId?: string | undefined;
  title: string;
  content?: string | undefined;
  status?: TaskStatus | undefined;
  completedAt?: number | null | undefined;
  priority?: Priority | undefined;
  startDate?: string | null | undefined;
  dueDate?: string | null | undefined;
  dueTime?: string | null | undefined;
  isAllDay?: boolean | undefined;
  timeZone?: string | undefined;
  repeatRule?: RepeatRule | null | undefined;
  tags?: readonly string[] | undefined;
  reminders?: readonly number[] | undefined;
  subtasks?: readonly SubtaskInput[] | undefined;
  sortOrder?: string | undefined;
  isPinned?: boolean | undefined;
}

export type UpdateTaskPatch = Partial<Omit<CreateTaskInput, 'id' | 'subtasks' | 'title'>> & {
  title?: string | undefined;
  subtasks?: readonly SubtaskItem[] | undefined;
};

export interface UpsertSubtaskInput {
  id?: string | undefined;
  title?: string | undefined;
  completed?: boolean | undefined;
  sortOrder?: string | undefined;
}

const DIRECT_TASK_FIELDS: readonly TaskSyncField[] = [
  'listId',
  'title',
  'content',
  'priority',
  'startDate',
  'dueDate',
  'dueTime',
  'isAllDay',
  'timeZone',
  'repeatRule',
  'reminders',
  'sortOrder',
  'isPinned',
];

const ALL_TASK_SYNC_FIELDS: readonly TaskSyncField[] = [
  ...DIRECT_TASK_FIELDS,
  'status',
  'completedAt',
  'tags',
];

const SUBTASK_SYNC_FIELDS: readonly SubtaskSyncField[] = ['title', 'completed', 'sortOrder'];

export function compareAscii(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export async function ensureSyncMeta(db: EnagaDatabase): Promise<SyncMetaEntity> {
  const existing = await db.syncMeta.get('primary');
  if (existing && existing.deviceId.length > 0) {
    return existing;
  }
  const initial: SyncMetaEntity = {
    key: 'primary',
    deviceId:
      existing?.deviceId && existing.deviceId.length > 0 ? existing.deviceId : crypto.randomUUID(),
    driveFolderId: existing?.driveFolderId ?? null,
    activeFileId: existing?.activeFileId ?? null,
    lastHeadRevisionId: existing?.lastHeadRevisionId ?? null,
    lastSyncedModifiedTime: existing?.lastSyncedModifiedTime ?? null,
    lastSyncAt: existing?.lastSyncAt ?? null,
    lastLogicalClock: existing?.lastLogicalClock ?? 0,
    hasPendingLocalChanges: existing?.hasPendingLocalChanges ?? false,
    lastBackupDate: existing?.lastBackupDate ?? null,
  };
  await db.syncMeta.put(initial);
  return initial;
}

export async function allocateWriteStamp(
  db: EnagaDatabase,
  nowFn: () => number,
): Promise<FieldStamp> {
  const meta = await ensureSyncMeta(db);
  const ts = nextLogicalTimestamp(meta.lastLogicalClock, nowFn());
  await db.syncMeta.put({ ...meta, lastLogicalClock: ts, hasPendingLocalChanges: true });
  return createFieldStamp(ts, meta.deviceId);
}

function buildInitialSubtask(input: SubtaskInput, stamp: FieldStamp): SubtaskItem {
  return {
    id: input.id ?? crypto.randomUUID(),
    title: input.title,
    completed: input.completed ?? false,
    sortOrder: input.sortOrder ?? 'a0',
    updatedAt: stamp.ts,
    deletedAt: null,
    restoredAt: null,
    fieldClock: buildFieldClock(SUBTASK_SYNC_FIELDS, stamp.ts, stamp.deviceId),
  };
}

function applyTaskPatch(
  existing: TaskEntity,
  patch: UpdateTaskPatch,
  stamp: FieldStamp,
): TaskEntity {
  const nextClock: FieldClock<TaskSyncField> = { ...existing.fieldClock };
  const definedPatch: Partial<TaskEntity> = {};

  for (const field of DIRECT_TASK_FIELDS) {
    const value = patch[field];
    if (value !== undefined) {
      (definedPatch as Record<string, unknown>)[field] = value;
      nextClock[field] = stamp;
    }
  }
  if (patch.tags !== undefined) {
    definedPatch.tags = [...patch.tags];
    nextClock.tags = stamp;
  }
  if (patch.reminders !== undefined) {
    definedPatch.reminders = normalizeReminders(patch.reminders);
  }
  if (patch.subtasks !== undefined) {
    definedPatch.subtasks = [...patch.subtasks];
  }
  if (patch.status !== undefined) {
    definedPatch.status = patch.status;
    nextClock.status = stamp;
    if (patch.completedAt === undefined) {
      if (patch.status === 'completed' && existing.status !== 'completed') {
        definedPatch.completedAt = stamp.ts;
        nextClock.completedAt = stamp;
      } else if (patch.status === 'active' && existing.status !== 'active') {
        definedPatch.completedAt = null;
        nextClock.completedAt = stamp;
      }
    }
  }
  if (patch.completedAt !== undefined) {
    definedPatch.completedAt = patch.completedAt;
    nextClock.completedAt = stamp;
  }

  return {
    ...existing,
    ...definedPatch,
    tags: definedPatch.tags ?? [...existing.tags],
    subtasks: definedPatch.subtasks ?? [...existing.subtasks],
    updatedAt: stamp.ts,
    fieldClock: nextClock,
  };
}

async function getTaskOrThrow(db: EnagaDatabase, id: string): Promise<TaskEntity> {
  const task = await db.tasks.get(id);
  if (!task) {
    throw new Error(`Task not found: ${id}`);
  }
  return task;
}

async function createTaskOp(
  db: EnagaDatabase,
  nowFn: () => number,
  input: CreateTaskInput,
): Promise<TaskEntity> {
  return db.transaction('rw', [db.tasks, db.syncMeta, db.settings], async () => {
    const stamp = await allocateWriteStamp(db, nowFn);
    const status = input.status ?? 'active';
    const dueTime = input.dueTime ?? null;
    const isAllDay = input.isAllDay ?? dueTime === null;
    const hasTimedDue = Boolean(input.dueDate && dueTime && !isAllDay);
    const defaultOffsets =
      hasTimedDue && input.reminders === undefined
        ? (await db.settings.get(DEFAULT_SETTINGS_ID))?.defaultReminderOffsets
        : undefined;
    const reminders = resolveDefaultTaskReminders(hasTimedDue, input.reminders, defaultOffsets);
    const task: TaskEntity = {
      id: input.id ?? crypto.randomUUID(),
      listId: input.listId ?? INBOX_LIST_ID,
      title: input.title,
      content: input.content ?? '',
      status,
      completedAt:
        input.completedAt !== undefined
          ? input.completedAt
          : status === 'completed'
            ? stamp.ts
            : null,
      priority: input.priority ?? 0,
      startDate: input.startDate ?? null,
      dueDate: input.dueDate ?? null,
      dueTime,
      isAllDay,
      timeZone: input.timeZone ?? (Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'),
      repeatRule: input.repeatRule ?? null,
      tags: input.tags ? [...input.tags] : [],
      ...(reminders !== undefined ? { reminders } : {}),
      subtasks: input.subtasks ? input.subtasks.map((s) => buildInitialSubtask(s, stamp)) : [],
      sortOrder: input.sortOrder ?? 'a0',
      isPinned: input.isPinned ?? false,
      createdAt: stamp.ts,
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(ALL_TASK_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
    await db.tasks.put(task);
    return task;
  });
}

async function mutateTaskOp(
  db: EnagaDatabase,
  nowFn: () => number,
  id: string,
  buildNext: (existing: TaskEntity, stamp: FieldStamp) => TaskEntity,
): Promise<TaskEntity> {
  return db.transaction('rw', [db.tasks, db.syncMeta], async () => {
    const existing = await getTaskOrThrow(db, id);
    const stamp = await allocateWriteStamp(db, nowFn);
    const updated = buildNext(existing, stamp);
    await db.tasks.put(updated);
    return updated;
  });
}

function updateTaskOp(
  db: EnagaDatabase,
  nowFn: () => number,
  id: string,
  patch: UpdateTaskPatch,
): Promise<TaskEntity> {
  return mutateTaskOp(db, nowFn, id, (existing, stamp) => applyTaskPatch(existing, patch, stamp));
}

function toggleTaskCompleteOp(
  db: EnagaDatabase,
  nowFn: () => number,
  id: string,
  completed: boolean,
): Promise<TaskEntity> {
  return mutateTaskOp(db, nowFn, id, (existing, stamp) => ({
    ...existing,
    status: completed ? 'completed' : 'active',
    completedAt: completed ? stamp.ts : null,
    updatedAt: stamp.ts,
    fieldClock: { ...existing.fieldClock, status: stamp, completedAt: stamp },
  }));
}

function softDeleteTaskOp(db: EnagaDatabase, nowFn: () => number, id: string): Promise<TaskEntity> {
  return mutateTaskOp(db, nowFn, id, (existing, stamp) => ({
    ...existing,
    deletedAt: stamp.ts,
    updatedAt: stamp.ts,
  }));
}

function restoreTaskOp(db: EnagaDatabase, nowFn: () => number, id: string): Promise<TaskEntity> {
  return mutateTaskOp(db, nowFn, id, (existing, stamp) => ({
    ...existing,
    deletedAt: null,
    restoredAt: stamp.ts,
    updatedAt: stamp.ts,
  }));
}

async function purgeTaskOp(db: EnagaDatabase, nowFn: () => number, id: string): Promise<void> {
  await db.transaction('rw', [db.tasks, db.syncMeta], async () => {
    const existing = await db.tasks.get(id);
    if (!existing) return;
    await allocateWriteStamp(db, nowFn);
    await db.tasks.delete(id);
  });
}

function mergeUpdatedSubtask(
  current: SubtaskItem,
  patch: UpsertSubtaskInput,
  stamp: FieldStamp,
): SubtaskItem {
  const nextClock: FieldClock<SubtaskSyncField> = { ...current.fieldClock };
  if (patch.title !== undefined) nextClock.title = stamp;
  if (patch.completed !== undefined) nextClock.completed = stamp;
  if (patch.sortOrder !== undefined) nextClock.sortOrder = stamp;
  return {
    ...current,
    title: patch.title ?? current.title,
    completed: patch.completed ?? current.completed,
    sortOrder: patch.sortOrder ?? current.sortOrder,
    updatedAt: stamp.ts,
    deletedAt: null,
    restoredAt: current.deletedAt !== null ? stamp.ts : (current.restoredAt ?? null),
    fieldClock: nextClock,
  };
}

async function upsertSubtaskOp(
  db: EnagaDatabase,
  nowFn: () => number,
  taskId: string,
  subtaskPatch: UpsertSubtaskInput,
): Promise<TaskEntity> {
  return db.transaction('rw', [db.tasks, db.syncMeta], async () => {
    const task = await getTaskOrThrow(db, taskId);
    const stamp = await allocateWriteStamp(db, nowFn);
    const nextSubtasks = [...task.subtasks];
    const idx = subtaskPatch.id ? nextSubtasks.findIndex((s) => s.id === subtaskPatch.id) : -1;
    const current = idx >= 0 ? nextSubtasks[idx] : undefined;

    if (current) {
      nextSubtasks[idx] = mergeUpdatedSubtask(current, subtaskPatch, stamp);
    } else {
      nextSubtasks.push(
        buildInitialSubtask(
          {
            id: subtaskPatch.id,
            title: subtaskPatch.title ?? '',
            completed: subtaskPatch.completed,
            sortOrder: subtaskPatch.sortOrder,
          },
          stamp,
        ),
      );
    }

    const updated: TaskEntity = { ...task, subtasks: nextSubtasks, updatedAt: stamp.ts };
    await db.tasks.put(updated);
    return updated;
  });
}

async function softDeleteSubtaskOp(
  db: EnagaDatabase,
  nowFn: () => number,
  taskId: string,
  subtaskId: string,
): Promise<TaskEntity> {
  return db.transaction('rw', [db.tasks, db.syncMeta], async () => {
    const task = await getTaskOrThrow(db, taskId);
    const idx = task.subtasks.findIndex((s) => s.id === subtaskId);
    const current = idx >= 0 ? task.subtasks[idx] : undefined;
    if (!current) {
      throw new Error(`Subtask not found: ${subtaskId}`);
    }
    const stamp = await allocateWriteStamp(db, nowFn);
    const nextSubtasks = [...task.subtasks];
    nextSubtasks[idx] = { ...current, deletedAt: stamp.ts, updatedAt: stamp.ts };
    const updated: TaskEntity = { ...task, subtasks: nextSubtasks, updatedAt: stamp.ts };
    await db.tasks.put(updated);
    return updated;
  });
}

function addDaysIso(dateStr: string, days: number): string {
  const parts = dateStr.split('-');
  const utc = new Date(
    Date.UTC(Number(parts[0] ?? 0), Number(parts[1] ?? 1) - 1, Number(parts[2] ?? 1) + days),
  );
  return utc.toISOString().slice(0, 10);
}

function matchesSmartView(
  task: TaskEntity,
  view: SmartViewType,
  todayDate: string,
  next7EndDate: string,
  listId?: string,
  tagId?: string,
): boolean {
  if (tagId && !task.tags.includes(tagId)) return false;
  if (listId && task.listId !== listId) return false;
  if (view === 'trash') return task.deletedAt !== null;
  if (task.deletedAt !== null) return false;
  if (view === 'completed') return task.status === 'completed';
  if (task.status !== 'active') return false;
  if (view === 'inbox') return task.listId === INBOX_LIST_ID;
  if (view === 'today') return task.dueDate !== null && task.dueDate <= todayDate;
  if (view === 'next7') {
    return task.dueDate !== null && task.dueDate >= todayDate && task.dueDate <= next7EndDate;
  }
  return true;
}

function sortTasksForView(tasks: TaskEntity[], view: SmartViewType): TaskEntity[] {
  return tasks.toSorted((a, b) => {
    if (view === 'trash') return (b.deletedAt ?? 0) - (a.deletedAt ?? 0);
    if (view === 'completed')
      return (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt);
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if ((view === 'today' || view === 'next7') && a.dueDate !== b.dueDate) {
      if (a.dueDate === null) return 1;
      if (b.dueDate === null) return -1;
      return compareAscii(a.dueDate, b.dueDate);
    }
    const orderCmp = compareAscii(a.sortOrder, b.sortOrder);
    return orderCmp !== 0 ? orderCmp : a.createdAt - b.createdAt;
  });
}

async function listTasksBySmartViewOp(
  db: EnagaDatabase,
  view: SmartViewType,
  todayDate: string,
  listId?: string,
  tagId?: string,
): Promise<TaskEntity[]> {
  let candidates: TaskEntity[];
  if (tagId) {
    candidates = await db.tasks.where('tags').equals(tagId).toArray();
  } else if (view === 'inbox') {
    candidates = await db.tasks
      .where('listId')
      .equals(listId ?? INBOX_LIST_ID)
      .toArray();
  } else if (listId) {
    candidates = await db.tasks.where('listId').equals(listId).toArray();
  } else if (view === 'completed') {
    candidates = await db.tasks.where('status').equals('completed').toArray();
  } else if (view === 'trash') {
    candidates = await db.tasks.toArray();
  } else {
    candidates = await db.tasks.where('status').equals('active').toArray();
  }

  const next7EndDate = addDaysIso(todayDate, 6);
  const filtered = candidates.filter((task) =>
    matchesSmartView(task, view, todayDate, next7EndDate, listId, tagId),
  );
  return sortTasksForView(filtered, view);
}

export function createTaskRepository(db: EnagaDatabase, nowFn: () => number = () => Date.now()) {
  return {
    getTask: (id: string) => db.tasks.get(id),
    createTask: (input: CreateTaskInput) => createTaskOp(db, nowFn, input),
    updateTask: (id: string, patch: UpdateTaskPatch) => updateTaskOp(db, nowFn, id, patch),
    toggleTaskComplete: (id: string, completed: boolean) =>
      toggleTaskCompleteOp(db, nowFn, id, completed),
    softDeleteTask: (id: string) => softDeleteTaskOp(db, nowFn, id),
    restoreTask: (id: string) => restoreTaskOp(db, nowFn, id),
    purgeTask: (id: string) => purgeTaskOp(db, nowFn, id),
    upsertSubtask: (taskId: string, subtaskPatch: UpsertSubtaskInput) =>
      upsertSubtaskOp(db, nowFn, taskId, subtaskPatch),
    softDeleteSubtask: (taskId: string, subtaskId: string) =>
      softDeleteSubtaskOp(db, nowFn, taskId, subtaskId),
    listTasksBySmartView: (
      view: SmartViewType,
      todayDate: string,
      listId?: string,
      tagId?: string,
    ) => listTasksBySmartViewOp(db, view, todayDate, listId, tagId),
  };
}
