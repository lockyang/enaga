import { compareFieldStamps, getSnapshotMaxStampTs } from './clock';
import {
  cloneHabitFields,
  cloneTaskFields,
  compareStrings,
  detectContentConflict,
  isExpiredTombstone,
  mergeEntityFields,
  mergeSubtasks,
  normalizeSingleEntity,
  normalizeSingleSubtask,
} from './mergeHelpers';
import type {
  BaseEntity,
  ConflictRecordEntity,
  DriveActiveSnapshot,
  FolderSyncField,
  HabitEntity,
  HabitLogSyncField,
  HabitSyncField,
  ListSyncField,
  PomodoroSessionSyncField,
  TagSyncField,
  TaskEntity,
  TaskSyncField,
  UserSettingsEntity,
  UserSettingsSyncField,
} from './types';

export interface MergeOptions {
  now: number;
  lastSyncedAt?: number | null | undefined;
}

export interface MergeResult {
  snapshot: DriveActiveSnapshot;
  conflicts: ConflictRecordEntity[];
  maxLogicalClock: number;
}

export const TASK_SYNC_FIELDS: readonly TaskSyncField[] = [
  'listId',
  'title',
  'content',
  'status',
  'completedAt',
  'priority',
  'startDate',
  'dueDate',
  'dueTime',
  'isAllDay',
  'timeZone',
  'repeatRule',
  'tags',
  'reminders',
  'sortOrder',
  'isPinned',
];

export const LIST_SYNC_FIELDS: readonly ListSyncField[] = [
  'name',
  'folderId',
  'color',
  'icon',
  'sortOrder',
  'sortBy',
  'archived',
];

export const FOLDER_SYNC_FIELDS: readonly FolderSyncField[] = ['name', 'sortOrder', 'collapsed'];

export const TAG_SYNC_FIELDS: readonly TagSyncField[] = ['name', 'color', 'sortOrder'];

export const SETTINGS_SYNC_FIELDS: readonly UserSettingsSyncField[] = [
  'theme',
  'language',
  'weekStart',
  'defaultListId',
  'showOverdueInToday',
  'enableSwipeGestures',
  'enableClipboardDetection',
  'pmThresholdHour',
  'pomodoroWorkMinutes',
  'pomodoroBreakMinutes',
  'defaultReminderOffsets',
  'quietHoursEnabled',
  'quietHoursStart',
  'quietHoursEnd',
  'showLunarCalendar',
];

export const POMODORO_SYNC_FIELDS: readonly PomodoroSessionSyncField[] = [
  'taskId',
  'startedAt',
  'endedAt',
  'durationSec',
  'mode',
  'completed',
  'note',
];

export const HABIT_SYNC_FIELDS: readonly HabitSyncField[] = [
  'name',
  'icon',
  'color',
  'frequency',
  'targetDays',
  'targetCountPerWeek',
  'sortOrder',
  'archived',
];

export const HABIT_LOG_SYNC_FIELDS: readonly HabitLogSyncField[] = [
  'habitId',
  'date',
  'status',
  'note',
];

function compareById(a: { id: string }, b: { id: string }): number {
  return compareStrings(a.id, b.id);
}

function compareBySortOrderThenId(
  a: { id: string; sortOrder: string },
  b: { id: string; sortOrder: string },
): number {
  const orderCmp = compareStrings(a.sortOrder, b.sortOrder);
  return orderCmp !== 0 ? orderCmp : compareStrings(a.id, b.id);
}

export function normalizeTask(task: TaskEntity, now: number): TaskEntity {
  const normalized = cloneTaskFields(normalizeSingleEntity(task, TASK_SYNC_FIELDS));
  const subtasks = normalized.subtasks
    .map((sub) => normalizeSingleSubtask(sub))
    .filter((sub) => !isExpiredTombstone(sub.deletedAt, now));
  subtasks.sort((a, b) => {
    const orderCmp = compareStrings(a.sortOrder, b.sortOrder);
    return orderCmp !== 0 ? orderCmp : compareStrings(a.id, b.id);
  });
  normalized.subtasks = subtasks;
  return normalized;
}

export function mergeTasks(local: TaskEntity, remote: TaskEntity, now: number): TaskEntity {
  const merged = cloneTaskFields(mergeEntityFields(local, remote, TASK_SYNC_FIELDS));
  merged.subtasks = mergeSubtasks(local.subtasks, remote.subtasks, now);
  return merged;
}

function mergeCollection<K extends string, T extends BaseEntity<K>>(
  localItems: readonly T[],
  remoteItems: readonly T[],
  fields: readonly K[],
  now: number,
  sortFn: (a: T, b: T) => number,
  cloneItem?: (item: T) => T,
): T[] {
  const localMap = new Map<string, T>();
  for (const item of localItems) {
    localMap.set(item.id, item);
  }
  const remoteMap = new Map<string, T>();
  for (const item of remoteItems) {
    remoteMap.set(item.id, item);
  }

  const allIds = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);
  const mergedItems: T[] = [];

  for (const id of allIds) {
    const localItem = localMap.get(id);
    const remoteItem = remoteMap.get(id);
    let merged: T;
    if (localItem !== undefined && remoteItem !== undefined) {
      merged = mergeEntityFields(localItem, remoteItem, fields);
    } else if (localItem !== undefined) {
      merged = normalizeSingleEntity(localItem, fields);
    } else if (remoteItem !== undefined) {
      merged = normalizeSingleEntity(remoteItem, fields);
    } else {
      continue;
    }

    if (!isExpiredTombstone(merged.deletedAt, now)) {
      mergedItems.push(cloneItem ? cloneItem(merged) : merged);
    }
  }

  mergedItems.sort(sortFn);
  return mergedItems;
}

function mergeTaskCollection(
  localTasks: readonly TaskEntity[],
  remoteTasks: readonly TaskEntity[],
  options: MergeOptions,
): { tasks: TaskEntity[]; conflicts: ConflictRecordEntity[] } {
  const localMap = new Map<string, TaskEntity>();
  for (const task of localTasks) {
    localMap.set(task.id, task);
  }
  const remoteMap = new Map<string, TaskEntity>();
  for (const task of remoteTasks) {
    remoteMap.set(task.id, task);
  }

  const allIds = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);
  const tasks: TaskEntity[] = [];
  const conflicts: ConflictRecordEntity[] = [];

  for (const id of allIds) {
    const localTask = localMap.get(id);
    const remoteTask = remoteMap.get(id);
    let merged: TaskEntity;
    if (localTask !== undefined && remoteTask !== undefined) {
      merged = mergeTasks(localTask, remoteTask, options.now);
      if (!isExpiredTombstone(merged.deletedAt, options.now)) {
        const conflict = detectContentConflict(localTask, remoteTask, merged.title, options);
        if (conflict !== null) {
          conflicts.push(conflict);
        }
      }
    } else if (localTask !== undefined) {
      merged = normalizeTask(localTask, options.now);
    } else if (remoteTask !== undefined) {
      merged = normalizeTask(remoteTask, options.now);
    } else {
      continue;
    }

    if (!isExpiredTombstone(merged.deletedAt, options.now)) {
      tasks.push(merged);
    }
  }

  tasks.sort(compareBySortOrderThenId);
  conflicts.sort(compareById);
  return { tasks, conflicts };
}

function mergeSettings(local: UserSettingsEntity, remote: UserSettingsEntity): UserSettingsEntity {
  return mergeEntityFields(local, remote, SETTINGS_SYNC_FIELDS);
}

export function mergeSnapshots(
  local: DriveActiveSnapshot,
  remote: DriveActiveSnapshot,
  options: MergeOptions,
): MergeResult {
  const exportedAt = Math.max(local.exportedAt, remote.exportedAt);
  const lastModifiedByDevice =
    compareFieldStamps(
      { ts: remote.exportedAt, deviceId: remote.lastModifiedByDevice },
      { ts: local.exportedAt, deviceId: local.lastModifiedByDevice },
    ) > 0
      ? remote.lastModifiedByDevice
      : local.lastModifiedByDevice;

  const { tasks, conflicts } = mergeTaskCollection(local.tasks, remote.tasks, options);
  const lists = mergeCollection(
    local.lists,
    remote.lists,
    LIST_SYNC_FIELDS,
    options.now,
    compareBySortOrderThenId,
  );
  const folders = mergeCollection(
    local.folders,
    remote.folders,
    FOLDER_SYNC_FIELDS,
    options.now,
    compareBySortOrderThenId,
  );
  const tags = mergeCollection(
    local.tags,
    remote.tags,
    TAG_SYNC_FIELDS,
    options.now,
    compareBySortOrderThenId,
  );
  const settings = mergeSettings(local.settings, remote.settings);
  const pomodoroSessions = mergeCollection(
    local.pomodoroSessions,
    remote.pomodoroSessions,
    POMODORO_SYNC_FIELDS,
    options.now,
    compareById,
  );
  const habits = mergeCollection<HabitSyncField, HabitEntity>(
    local.habits,
    remote.habits,
    HABIT_SYNC_FIELDS,
    options.now,
    compareBySortOrderThenId,
    cloneHabitFields,
  );
  const habitLogs = mergeCollection(
    local.habitLogs,
    remote.habitLogs,
    HABIT_LOG_SYNC_FIELDS,
    options.now,
    compareById,
  );

  const snapshot: DriveActiveSnapshot = {
    schemaVersion: 1,
    exportedAt,
    lastModifiedByDevice,
    tasks,
    lists,
    folders,
    tags,
    settings,
    pomodoroSessions,
    habits,
    habitLogs,
  };

  return {
    snapshot,
    conflicts,
    maxLogicalClock: Math.max(getSnapshotMaxStampTs(local), getSnapshotMaxStampTs(remote)),
  };
}
