import { buildFieldClock, createFieldStamp } from '../../src/core/clock';
import { generateKeyBetween } from '../../src/core/fractionalIndex';
import { LIST_SYNC_FIELDS, TASK_SYNC_FIELDS } from '../../src/core/merge';
import { parseQuickAddInput } from '../../src/core/nlp';
import { resolveDefaultTaskReminders } from '../../src/core/reminders';
import { advanceRepeatingTask } from '../../src/core/repeat';
import {
  INBOX_LIST_ID,
  type DriveActiveSnapshot,
  type FieldClock,
  type HabitLogEntity,
  type HabitLogSyncField,
  type ListEntity,
  type Priority,
  type RepeatRule,
  type SubtaskItem,
  type SubtaskSyncField,
  type TagEntity,
  type TagSyncField,
  type TaskEntity,
  type TaskSyncField,
} from '../../src/core/types';
import type { MutationStampContext } from './driveBridge';
import { formatDateInTimeZone, inferUserTimeZone, toWallClockDate } from './dateTime';

const SUBTASK_SYNC_FIELDS: readonly SubtaskSyncField[] = ['title', 'completed', 'sortOrder'];
const TAG_SYNC_FIELDS: readonly TagSyncField[] = ['name', 'color', 'sortOrder'];
const HABIT_LOG_SYNC_FIELDS: readonly HabitLogSyncField[] = ['habitId', 'date', 'status', 'note'];

const PATCHABLE_TASK_FIELDS: readonly TaskSyncField[] = [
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
  'tags',
  'reminders',
  'isPinned',
];

export interface CreateTaskParams {
  quickAddText?: string | undefined;
  title?: string | undefined;
  content?: string | undefined;
  listId?: string | undefined;
  listName?: string | undefined;
  priority?: Priority | undefined;
  startDate?: string | null | undefined;
  dueDate?: string | null | undefined;
  dueTime?: string | null | undefined;
  isAllDay?: boolean | undefined;
  timeZone?: string | undefined;
  repeatRule?: RepeatRule | null | undefined;
  tags?: string[] | undefined;
  reminders?: number[] | undefined;
  subtasks?: Array<{ title: string; completed?: boolean | undefined }> | undefined;
  isPinned?: boolean | undefined;
}

export interface UpdateTaskParams {
  taskId: string;
  listId?: string | undefined;
  listName?: string | undefined;
  title?: string | undefined;
  content?: string | undefined;
  priority?: Priority | undefined;
  startDate?: string | null | undefined;
  dueDate?: string | null | undefined;
  dueTime?: string | null | undefined;
  isAllDay?: boolean | undefined;
  timeZone?: string | undefined;
  repeatRule?: RepeatRule | null | undefined;
  tags?: string[] | undefined;
  reminders?: number[] | undefined;
  isPinned?: boolean | undefined;
}

export interface ManageSubtaskParams {
  taskId: string;
  action: 'add' | 'update' | 'toggle' | 'delete';
  subtaskId?: string | undefined;
  title?: string | undefined;
  completed?: boolean | undefined;
}

function getLastSortOrder(
  items: ReadonlyArray<{ sortOrder: string; deletedAt: number | null }>,
): string | null {
  let maxOrder: string | null = null;
  for (const item of items) {
    if (item.deletedAt === null && (maxOrder === null || item.sortOrder > maxOrder)) {
      maxOrder = item.sortOrder;
    }
  }
  return maxOrder;
}

function resolveListId(
  snapshot: DriveActiveSnapshot,
  listId: string | undefined,
  listName: string | null | undefined,
): string {
  if (listId) {
    if (listId === INBOX_LIST_ID) return INBOX_LIST_ID;
    const found = snapshot.lists.find((l) => l.id === listId && l.deletedAt === null);
    if (!found) throw new Error(`List not found: ${listId}`);
    return found.id;
  }
  if (listName) {
    const lower = listName.trim().toLowerCase();
    if (lower === 'inbox' || lower === '收集箱') return INBOX_LIST_ID;
    const byName = snapshot.lists.find(
      (l) => l.deletedAt === null && l.name.trim().toLowerCase() === lower,
    );
    if (byName) return byName.id;
  }
  return snapshot.settings.defaultListId || INBOX_LIST_ID;
}

function resolveTagIds(
  snapshot: DriveActiveSnapshot,
  tagInputs: readonly string[],
  stamp: MutationStampContext,
): string[] {
  const result: string[] = [];
  for (const raw of tagInputs) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const existing = snapshot.tags.find(
      (t) =>
        t.deletedAt === null &&
        (t.id === trimmed || t.name.trim().toLowerCase() === trimmed.toLowerCase()),
    );
    if (existing) {
      if (!result.includes(existing.id)) result.push(existing.id);
      continue;
    }
    const newTag: TagEntity = {
      id: crypto.randomUUID(),
      name: trimmed,
      color: '#64748b',
      sortOrder: generateKeyBetween(getLastSortOrder(snapshot.tags), null),
      createdAt: stamp.ts,
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(TAG_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
    snapshot.tags.push(newTag);
    result.push(newTag.id);
  }
  return result;
}

export function createTaskInSnapshot(
  snapshot: DriveActiveSnapshot,
  params: CreateTaskParams,
  stamp: MutationStampContext,
): { snapshot: DriveActiveSnapshot; result: TaskEntity } {
  const effectiveTz = inferUserTimeZone(snapshot, params.timeZone);
  const parsed = params.quickAddText
    ? parseQuickAddInput(params.quickAddText, {
        referenceDate: toWallClockDate(stamp.now, effectiveTz),
        pmThresholdHour: snapshot.settings.pmThresholdHour,
      })
    : null;

  const title = (params.title ?? parsed?.cleanTitle ?? params.quickAddText ?? '').trim();
  if (!title) {
    throw new Error('Task title is required');
  }

  const listId = resolveListId(snapshot, params.listId, params.listName ?? parsed?.listName);
  const dueDate = params.dueDate !== undefined ? params.dueDate : (parsed?.dueDate ?? null);
  const dueTime = params.dueTime !== undefined ? params.dueTime : (parsed?.dueTime ?? null);
  const isAllDay = params.isAllDay ?? (dueTime !== null ? false : (parsed?.isAllDay ?? true));
  const priority: Priority = params.priority ?? parsed?.priority ?? 0;
  const repeatRule =
    params.repeatRule !== undefined ? params.repeatRule : (parsed?.repeatRule ?? null);
  const rawTags = params.tags ?? parsed?.tagNames ?? [];
  const tags = resolveTagIds(snapshot, rawTags, stamp);
  const reminders = resolveDefaultTaskReminders(
    dueDate !== null && dueTime !== null && !isAllDay,
    params.reminders,
    snapshot.settings.defaultReminderOffsets,
  );

  let prevSubOrder: string | null = null;
  const subtasks: SubtaskItem[] = (params.subtasks ?? []).map((sub) => {
    const sortOrder = generateKeyBetween(prevSubOrder, null);
    prevSubOrder = sortOrder;
    return {
      id: crypto.randomUUID(),
      title: sub.title.trim(),
      completed: sub.completed ?? false,
      sortOrder,
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(SUBTASK_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
  });

  const task: TaskEntity = {
    id: crypto.randomUUID(),
    listId,
    title,
    content: params.content ?? '',
    status: 'active',
    completedAt: null,
    priority,
    startDate: params.startDate ?? null,
    dueDate,
    dueTime,
    isAllDay,
    timeZone: effectiveTz,
    repeatRule,
    tags,
    ...(reminders !== undefined ? { reminders } : {}),
    subtasks,
    sortOrder: generateKeyBetween(getLastSortOrder(snapshot.tasks), null),
    isPinned: params.isPinned ?? false,
    createdAt: stamp.ts,
    updatedAt: stamp.ts,
    deletedAt: null,
    restoredAt: null,
    fieldClock: buildFieldClock(TASK_SYNC_FIELDS, stamp.ts, stamp.deviceId),
  };

  snapshot.tasks.push(task);
  return { snapshot, result: task };
}

export function updateTaskInSnapshot(
  snapshot: DriveActiveSnapshot,
  params: UpdateTaskParams,
  stamp: MutationStampContext,
): { snapshot: DriveActiveSnapshot; result: TaskEntity } {
  const index = snapshot.tasks.findIndex((t) => t.id === params.taskId && t.deletedAt === null);
  if (index === -1) {
    throw new Error(`Task not found: ${params.taskId}`);
  }
  const existing = snapshot.tasks[index]!;
  if (params.listId !== undefined) {
    resolveListId(snapshot, params.listId, null);
  }

  const fieldStamp = createFieldStamp(stamp.ts, stamp.deviceId);
  const nextClock: FieldClock<TaskSyncField> = { ...existing.fieldClock };
  const next = { ...existing } as Record<string, unknown>;

  for (const field of PATCHABLE_TASK_FIELDS) {
    const val = (params as unknown as Record<string, unknown>)[field];
    if (val !== undefined) {
      next[field] = field === 'tags' ? resolveTagIds(snapshot, val as string[], stamp) : val;
      nextClock[field] = fieldStamp;
    }
  }
  if (params.listId === undefined && params.listName !== undefined) {
    next.listId = resolveListId(snapshot, undefined, params.listName);
    nextClock.listId = fieldStamp;
  }
  if (params.dueTime !== undefined && params.isAllDay === undefined) {
    next.isAllDay = params.dueTime === null;
    nextClock.isAllDay = fieldStamp;
  }

  const updated: TaskEntity = {
    ...(next as unknown as TaskEntity),
    updatedAt: stamp.ts,
    fieldClock: nextClock,
  };
  snapshot.tasks[index] = updated;
  return { snapshot, result: updated };
}

export function completeTaskInSnapshot(
  snapshot: DriveActiveSnapshot,
  taskId: string,
  completed: boolean,
  stamp: MutationStampContext,
): { snapshot: DriveActiveSnapshot; result: { task: TaskEntity; nextTask: TaskEntity | null } } {
  const index = snapshot.tasks.findIndex((t) => t.id === taskId && t.deletedAt === null);
  if (index === -1) {
    throw new Error(`Task not found: ${taskId}`);
  }
  const existing = snapshot.tasks[index]!;

  if (completed) {
    if (existing.status === 'completed') {
      return { snapshot, result: { task: existing, nextTask: null } };
    }
    const { completedTask, nextTask } = advanceRepeatingTask(
      existing,
      stamp.now,
      stamp.deviceId,
      stamp.ts,
    );
    snapshot.tasks[index] = completedTask;
    if (nextTask) {
      snapshot.tasks.push(nextTask);
    }
    return { snapshot, result: { task: completedTask, nextTask } };
  }

  const fieldStamp = createFieldStamp(stamp.ts, stamp.deviceId);
  const reopened: TaskEntity = {
    ...existing,
    status: 'active',
    completedAt: null,
    updatedAt: stamp.ts,
    fieldClock: { ...existing.fieldClock, status: fieldStamp, completedAt: fieldStamp },
  };
  snapshot.tasks[index] = reopened;
  return { snapshot, result: { task: reopened, nextTask: null } };
}

export function deleteTaskInSnapshot(
  snapshot: DriveActiveSnapshot,
  taskId: string,
  restore: boolean,
  stamp: MutationStampContext,
): { snapshot: DriveActiveSnapshot; result: TaskEntity } {
  const index = snapshot.tasks.findIndex((t) => t.id === taskId);
  if (index === -1) {
    throw new Error(`Task not found: ${taskId}`);
  }
  const existing = snapshot.tasks[index]!;
  const updated: TaskEntity = restore
    ? { ...existing, deletedAt: null, restoredAt: stamp.ts, updatedAt: stamp.ts }
    : { ...existing, deletedAt: stamp.ts, updatedAt: stamp.ts };
  snapshot.tasks[index] = updated;
  return { snapshot, result: updated };
}

export function manageSubtaskInSnapshot(
  snapshot: DriveActiveSnapshot,
  params: ManageSubtaskParams,
  stamp: MutationStampContext,
): { snapshot: DriveActiveSnapshot; result: TaskEntity } {
  const index = snapshot.tasks.findIndex((t) => t.id === params.taskId && t.deletedAt === null);
  if (index === -1) {
    throw new Error(`Task not found: ${params.taskId}`);
  }
  const task = snapshot.tasks[index]!;
  const subtasks = [...task.subtasks];
  const fieldStamp = createFieldStamp(stamp.ts, stamp.deviceId);

  if (params.action === 'add') {
    const title = params.title?.trim() ?? '';
    if (!title) throw new Error('Subtask title is required for add');
    const newSub: SubtaskItem = {
      id: crypto.randomUUID(),
      title,
      completed: params.completed ?? false,
      sortOrder: generateKeyBetween(getLastSortOrder(subtasks), null),
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(SUBTASK_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
    subtasks.push(newSub);
  } else {
    const subIdx = subtasks.findIndex((s) => s.id === params.subtaskId && s.deletedAt === null);
    if (subIdx === -1) throw new Error(`Subtask not found: ${params.subtaskId ?? ''}`);
    const sub = subtasks[subIdx]!;
    if (params.action === 'delete') {
      subtasks[subIdx] = { ...sub, deletedAt: stamp.ts, updatedAt: stamp.ts };
    } else {
      const nextCompleted =
        params.action === 'toggle' ? !sub.completed : (params.completed ?? sub.completed);
      const nextTitle = params.title !== undefined ? params.title.trim() : sub.title;
      subtasks[subIdx] = {
        ...sub,
        title: nextTitle,
        completed: nextCompleted,
        updatedAt: stamp.ts,
        fieldClock: {
          ...sub.fieldClock,
          ...(params.title !== undefined ? { title: fieldStamp } : {}),
          ...(nextCompleted !== sub.completed ? { completed: fieldStamp } : {}),
        },
      };
    }
  }

  const updated: TaskEntity = { ...task, subtasks, updatedAt: stamp.ts };
  snapshot.tasks[index] = updated;
  return { snapshot, result: updated };
}

export function createListInSnapshot(
  snapshot: DriveActiveSnapshot,
  params: {
    name: string;
    color?: string | undefined;
    icon?: string | undefined;
    sortBy?: ListEntity['sortBy'] | undefined;
  },
  stamp: MutationStampContext,
): { snapshot: DriveActiveSnapshot; result: ListEntity } {
  const name = params.name.trim();
  if (!name) throw new Error('List name is required');
  const list: ListEntity = {
    id: crypto.randomUUID(),
    name,
    folderId: null,
    color: params.color?.trim() || '#3f74b8',
    icon: params.icon?.trim() || 'list',
    sortOrder: generateKeyBetween(getLastSortOrder(snapshot.lists), null),
    sortBy: params.sortBy ?? 'manual',
    archived: false,
    createdAt: stamp.ts,
    updatedAt: stamp.ts,
    deletedAt: null,
    restoredAt: null,
    fieldClock: buildFieldClock(LIST_SYNC_FIELDS, stamp.ts, stamp.deviceId),
  };
  snapshot.lists.push(list);
  return { snapshot, result: list };
}

export function logHabitInSnapshot(
  snapshot: DriveActiveSnapshot,
  params: {
    habitId?: string | undefined;
    habitName?: string | undefined;
    date?: string | undefined;
    timeZone?: string | undefined;
    status?: 'done' | 'skipped' | undefined;
    note?: string | undefined;
  },
  stamp: MutationStampContext,
): { snapshot: DriveActiveSnapshot; result: HabitLogEntity } {
  const idQuery = params.habitId?.trim();
  const nameQuery = params.habitName?.trim().toLowerCase();
  const habit = snapshot.habits.find(
    (h) =>
      h.deletedAt === null &&
      (idQuery ? h.id === idQuery : nameQuery ? h.name.trim().toLowerCase() === nameQuery : false),
  );
  if (!habit) {
    throw new Error(`Habit not found: ${params.habitId ?? params.habitName ?? ''}`);
  }
  const resolvedDate =
    params.date?.trim() ||
    formatDateInTimeZone(stamp.now, inferUserTimeZone(snapshot, params.timeZone));
  if (!/^\d{4}-\d{2}-\d{2}$/.test(resolvedDate)) {
    throw new Error('date must be YYYY-MM-DD');
  }

  const idx = snapshot.habitLogs.findIndex(
    (l) => l.habitId === habit.id && l.date === resolvedDate && l.deletedAt === null,
  );
  const status = params.status ?? 'done';
  const note = params.note ?? '';
  if (idx !== -1) {
    const existing = snapshot.habitLogs[idx]!;
    const fieldStamp = createFieldStamp(stamp.ts, stamp.deviceId);
    const updated: HabitLogEntity = {
      ...existing,
      status,
      note,
      updatedAt: stamp.ts,
      fieldClock: { ...existing.fieldClock, status: fieldStamp, note: fieldStamp },
    };
    snapshot.habitLogs[idx] = updated;
    return { snapshot, result: updated };
  }

  const created: HabitLogEntity = {
    id: crypto.randomUUID(),
    habitId: habit.id,
    date: resolvedDate,
    status,
    note,
    createdAt: stamp.ts,
    updatedAt: stamp.ts,
    deletedAt: null,
    restoredAt: null,
    fieldClock: buildFieldClock(HABIT_LOG_SYNC_FIELDS, stamp.ts, stamp.deviceId),
  };
  snapshot.habitLogs.push(created);
  return { snapshot, result: created };
}
