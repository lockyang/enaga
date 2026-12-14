import { compareFieldStamps } from './clock';
import type {
  BaseEntity,
  ConflictRecordEntity,
  FieldClock,
  FieldStamp,
  HabitEntity,
  RepeatRule,
  SubtaskItem,
  SubtaskSyncField,
  TaskEntity,
} from './types';
import { TOMBSTONE_RETENTION_MS } from './types';

export const SUBTASK_SYNC_FIELDS: readonly SubtaskSyncField[] = ['title', 'completed', 'sortOrder'];

export function compareStrings(a: string, b: string): number {
  if (a === b) {
    return 0;
  }
  return a > b ? 1 : -1;
}

export function compareValuesDeterministically(a: unknown, b: unknown): number {
  const aJson = JSON.stringify(a) ?? '';
  const bJson = JSON.stringify(b) ?? '';
  return compareStrings(aJson, bJson);
}

export function resolveTombstone(
  localDeletedAt: number | null | undefined,
  localRestoredAt: number | null | undefined,
  remoteDeletedAt: number | null | undefined,
  remoteRestoredAt: number | null | undefined,
): { deletedAt: number | null; restoredAt: number | null } {
  const effectiveDeletedAt = Math.max(localDeletedAt ?? 0, remoteDeletedAt ?? 0);
  const effectiveRestoredAt = Math.max(localRestoredAt ?? 0, remoteRestoredAt ?? 0);
  const restoredAt = effectiveRestoredAt > 0 ? effectiveRestoredAt : null;

  if (effectiveDeletedAt > effectiveRestoredAt) {
    return {
      deletedAt: effectiveDeletedAt,
      restoredAt,
    };
  }
  return {
    deletedAt: null,
    restoredAt,
  };
}

export function isExpiredTombstone(deletedAt: number | null, now: number): boolean {
  return deletedAt !== null && now - deletedAt > TOMBSTONE_RETENTION_MS;
}

export function pickWinnerSide(
  localStamp: FieldStamp | undefined,
  remoteStamp: FieldStamp | undefined,
  localUpdatedAt: number,
  remoteUpdatedAt: number,
  localValue: unknown,
  remoteValue: unknown,
): 'local' | 'remote' {
  const stampCmp = compareFieldStamps(remoteStamp, localStamp);
  if (stampCmp !== 0) {
    return stampCmp > 0 ? 'remote' : 'local';
  }
  if (remoteUpdatedAt !== localUpdatedAt) {
    return remoteUpdatedAt > localUpdatedAt ? 'remote' : 'local';
  }
  return compareValuesDeterministically(remoteValue, localValue) > 0 ? 'remote' : 'local';
}

export function cloneFieldClock<K extends string>(
  clock: FieldClock<K>,
  fields: readonly K[],
): FieldClock<K> {
  const result: FieldClock<K> = {};
  for (const field of fields) {
    const stamp = clock[field];
    if (stamp !== undefined) {
      result[field] = { ts: stamp.ts, deviceId: stamp.deviceId };
    }
  }
  return result;
}

export function cloneRepeatRule(rule: RepeatRule | null): RepeatRule | null {
  if (rule === null) {
    return null;
  }
  return {
    ...rule,
    ...(rule.byWeekday !== undefined ? { byWeekday: [...rule.byWeekday] } : {}),
  };
}

export function cloneTaskFields(task: TaskEntity): TaskEntity {
  return {
    ...task,
    tags: [...task.tags],
    repeatRule: cloneRepeatRule(task.repeatRule),
    ...(task.reminders !== undefined ? { reminders: [...task.reminders] } : {}),
  };
}

export function cloneHabitFields(habit: HabitEntity): HabitEntity {
  return {
    ...habit,
    targetDays: [...habit.targetDays],
  };
}

export function normalizeSingleEntity<K extends string, T extends BaseEntity<K>>(
  entity: T,
  fields: readonly K[],
): T {
  const tombstone = resolveTombstone(entity.deletedAt, entity.restoredAt, null, null);
  return {
    ...entity,
    deletedAt: tombstone.deletedAt,
    restoredAt: tombstone.restoredAt,
    fieldClock: cloneFieldClock(entity.fieldClock, fields),
  };
}

export function mergeEntityFields<K extends string, T extends BaseEntity<K>>(
  local: T,
  remote: T,
  fields: readonly K[],
): T {
  const tombstone = resolveTombstone(
    local.deletedAt,
    local.restoredAt,
    remote.deletedAt,
    remote.restoredAt,
  );
  const mergedClock: FieldClock<K> = {};
  const mergedRecord = {
    ...local,
    id: local.id,
    createdAt: Math.min(local.createdAt, remote.createdAt),
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    deletedAt: tombstone.deletedAt,
    restoredAt: tombstone.restoredAt,
    fieldClock: mergedClock,
  } as unknown as Record<K, unknown>;
  const localRecord = local as unknown as Record<K, unknown>;
  const remoteRecord = remote as unknown as Record<K, unknown>;

  for (const field of fields) {
    const localStamp = local.fieldClock[field];
    const remoteStamp = remote.fieldClock[field];
    const localVal = localRecord[field];
    const remoteVal = remoteRecord[field];
    const side = pickWinnerSide(
      localStamp,
      remoteStamp,
      local.updatedAt,
      remote.updatedAt,
      localVal,
      remoteVal,
    );
    const winningStamp = side === 'remote' ? remoteStamp : localStamp;
    mergedRecord[field] = side === 'remote' ? remoteVal : localVal;
    if (winningStamp !== undefined) {
      mergedClock[field] = { ts: winningStamp.ts, deviceId: winningStamp.deviceId };
    }
  }

  return mergedRecord as unknown as T;
}

export function normalizeSingleSubtask(subtask: SubtaskItem): SubtaskItem {
  const tombstone = resolveTombstone(subtask.deletedAt, subtask.restoredAt, null, null);
  return {
    ...subtask,
    deletedAt: tombstone.deletedAt,
    restoredAt: tombstone.restoredAt,
    fieldClock: cloneFieldClock(subtask.fieldClock, SUBTASK_SYNC_FIELDS),
  };
}

export function mergeSubtaskPair(local: SubtaskItem, remote: SubtaskItem): SubtaskItem {
  const tombstone = resolveTombstone(
    local.deletedAt,
    local.restoredAt,
    remote.deletedAt,
    remote.restoredAt,
  );
  const mergedClock: FieldClock<SubtaskSyncField> = {};
  const merged: SubtaskItem = {
    id: local.id,
    title: local.title,
    completed: local.completed,
    sortOrder: local.sortOrder,
    updatedAt: Math.max(local.updatedAt, remote.updatedAt),
    deletedAt: tombstone.deletedAt,
    restoredAt: tombstone.restoredAt,
    fieldClock: mergedClock,
  };

  for (const field of SUBTASK_SYNC_FIELDS) {
    const localStamp = local.fieldClock[field];
    const remoteStamp = remote.fieldClock[field];
    const side = pickWinnerSide(
      localStamp,
      remoteStamp,
      local.updatedAt,
      remote.updatedAt,
      local[field],
      remote[field],
    );
    const winningStamp = side === 'remote' ? remoteStamp : localStamp;
    if (field === 'title') {
      merged.title = side === 'remote' ? remote.title : local.title;
    } else if (field === 'completed') {
      merged.completed = side === 'remote' ? remote.completed : local.completed;
    } else {
      merged.sortOrder = side === 'remote' ? remote.sortOrder : local.sortOrder;
    }
    if (winningStamp !== undefined) {
      mergedClock[field] = { ts: winningStamp.ts, deviceId: winningStamp.deviceId };
    }
  }

  return merged;
}

export function compareSubtasks(a: SubtaskItem, b: SubtaskItem): number {
  const orderCmp = compareStrings(a.sortOrder, b.sortOrder);
  return orderCmp !== 0 ? orderCmp : compareStrings(a.id, b.id);
}

export function mergeSubtasks(
  localSubtasks: readonly SubtaskItem[],
  remoteSubtasks: readonly SubtaskItem[],
  now: number,
): SubtaskItem[] {
  const localMap = new Map<string, SubtaskItem>();
  for (const item of localSubtasks) {
    localMap.set(item.id, item);
  }
  const remoteMap = new Map<string, SubtaskItem>();
  for (const item of remoteSubtasks) {
    remoteMap.set(item.id, item);
  }

  const allIds = new Set<string>([...localMap.keys(), ...remoteMap.keys()]);
  const result: SubtaskItem[] = [];

  for (const id of allIds) {
    const localItem = localMap.get(id);
    const remoteItem = remoteMap.get(id);
    let merged: SubtaskItem;
    if (localItem !== undefined && remoteItem !== undefined) {
      merged = mergeSubtaskPair(localItem, remoteItem);
    } else if (localItem !== undefined) {
      merged = normalizeSingleSubtask(localItem);
    } else if (remoteItem !== undefined) {
      merged = normalizeSingleSubtask(remoteItem);
    } else {
      continue;
    }

    if (!isExpiredTombstone(merged.deletedAt, now)) {
      result.push(merged);
    }
  }

  result.sort(compareSubtasks);
  return result;
}

export function detectContentConflict(
  local: TaskEntity,
  remote: TaskEntity,
  mergedTitle: string,
  options: { now: number; lastSyncedAt?: number | null | undefined },
): ConflictRecordEntity | null {
  if (local.content === remote.content) {
    return null;
  }
  const localStamp = local.fieldClock.content;
  const remoteStamp = remote.fieldClock.content;
  if (localStamp === undefined || remoteStamp === undefined) {
    return null;
  }

  const { lastSyncedAt } = options;
  if (lastSyncedAt !== undefined && lastSyncedAt !== null) {
    if (localStamp.ts <= lastSyncedAt || remoteStamp.ts <= lastSyncedAt) {
      return null;
    }
  } else {
    const localBlank = local.content.trim().length === 0;
    const remoteBlank = remote.content.trim().length === 0;
    if (localBlank || remoteBlank || compareFieldStamps(localStamp, remoteStamp) === 0) {
      return null;
    }
  }

  const side = pickWinnerSide(
    localStamp,
    remoteStamp,
    local.updatedAt,
    remote.updatedAt,
    local.content,
    remote.content,
  );
  const winnerStamp = side === 'remote' ? remoteStamp : localStamp;
  const loserStamp = side === 'remote' ? localStamp : remoteStamp;
  const keptValue = side === 'remote' ? remote.content : local.content;
  const discardedValue = side === 'remote' ? local.content : remote.content;

  return {
    id: `conflict:${local.id}:${winnerStamp.ts}:${loserStamp.ts}`,
    taskId: local.id,
    taskTitle: mergedTitle,
    field: 'content',
    discardedValue,
    keptValue,
    discardedAt: loserStamp.ts,
    sourceDeviceId: loserStamp.deviceId,
    detectedAt: options.now,
    resolved: false,
  };
}
