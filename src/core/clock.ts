import type {
  BaseEntity,
  DeviceId,
  DriveActiveSnapshot,
  FieldClock,
  FieldStamp,
  SubtaskItem,
} from './types';

export function nextLogicalTimestamp(lastLogicalClock: number, now = Date.now()): number {
  const safeNow = Number.isFinite(now) ? Math.floor(now) : 0;
  const safeClock = Number.isFinite(lastLogicalClock) ? Math.floor(lastLogicalClock) : 0;
  return Math.max(safeNow, safeClock + 1);
}

export function createFieldStamp(ts: number, deviceId: DeviceId): FieldStamp {
  return { ts, deviceId };
}

export function buildFieldClock<K extends string>(
  fields: readonly K[],
  ts: number,
  deviceId: DeviceId,
): FieldClock<K> {
  const clock: FieldClock<K> = {};
  const stamp = createFieldStamp(ts, deviceId);
  for (const field of fields) {
    clock[field] = stamp;
  }
  return clock;
}

/**
 * Compare two FieldStamps deterministically.
 * Returns > 0 if `a` is newer than `b`, < 0 if `b` is newer than `a`, 0 if identical.
 */
export function compareFieldStamps(a: FieldStamp | undefined, b: FieldStamp | undefined): number {
  if (a === undefined && b === undefined) {
    return 0;
  }
  if (a === undefined) {
    return -1;
  }
  if (b === undefined) {
    return 1;
  }
  if (a.ts !== b.ts) {
    return a.ts > b.ts ? 1 : -1;
  }
  if (a.deviceId === b.deviceId) {
    return 0;
  }
  return a.deviceId > b.deviceId ? 1 : -1;
}

export function isRemoteStampNewer(
  localStamp: FieldStamp | undefined,
  remoteStamp: FieldStamp | undefined,
): boolean {
  return compareFieldStamps(remoteStamp, localStamp) > 0;
}

export function getClockMaxTs(clock: FieldClock<string> | undefined): number {
  if (!clock) {
    return 0;
  }
  let maxTs = 0;
  for (const stamp of Object.values(clock)) {
    if (stamp && stamp.ts > maxTs) {
      maxTs = stamp.ts;
    }
  }
  return maxTs;
}

export function getSubtaskMaxTs(subtask: SubtaskItem): number {
  return Math.max(
    subtask.updatedAt,
    subtask.deletedAt ?? 0,
    subtask.restoredAt ?? 0,
    getClockMaxTs(subtask.fieldClock),
  );
}

export function getEntityMaxStampTs(entity: BaseEntity<string>): number {
  return Math.max(
    entity.createdAt,
    entity.updatedAt,
    entity.deletedAt ?? 0,
    entity.restoredAt ?? 0,
    getClockMaxTs(entity.fieldClock),
  );
}

export function getSnapshotMaxStampTs(snapshot: DriveActiveSnapshot): number {
  let maxTs = Math.max(snapshot.exportedAt, getEntityMaxStampTs(snapshot.settings));

  for (const task of snapshot.tasks) {
    maxTs = Math.max(maxTs, getEntityMaxStampTs(task));
    for (const sub of task.subtasks) {
      maxTs = Math.max(maxTs, getSubtaskMaxTs(sub));
    }
  }
  for (const list of snapshot.lists) {
    maxTs = Math.max(maxTs, getEntityMaxStampTs(list));
  }
  for (const folder of snapshot.folders) {
    maxTs = Math.max(maxTs, getEntityMaxStampTs(folder));
  }
  for (const tag of snapshot.tags) {
    maxTs = Math.max(maxTs, getEntityMaxStampTs(tag));
  }
  for (const session of snapshot.pomodoroSessions) {
    maxTs = Math.max(maxTs, getEntityMaxStampTs(session));
  }
  for (const habit of snapshot.habits) {
    maxTs = Math.max(maxTs, getEntityMaxStampTs(habit));
  }
  for (const log of snapshot.habitLogs) {
    maxTs = Math.max(maxTs, getEntityMaxStampTs(log));
  }
  return maxTs;
}
