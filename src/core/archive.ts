import { mergeTasks, normalizeTask } from './merge';
import { compareStrings, isExpiredTombstone } from './mergeHelpers';
import type { DriveArchiveFile, TaskEntity } from './types';
import { ARCHIVE_AFTER_MS } from './types';

export interface ArchivePartitionResult {
  activeTasks: TaskEntity[];
  archivesByYear: Map<number, TaskEntity[]>;
}

export function partitionArchivableTasks(
  tasks: readonly TaskEntity[],
  now: number,
): ArchivePartitionResult {
  const activeTasks: TaskEntity[] = [];
  const archivesByYear = new Map<number, TaskEntity[]>();

  for (const task of tasks) {
    const isArchivable =
      task.status === 'completed' &&
      task.deletedAt === null &&
      task.completedAt !== null &&
      now - task.completedAt > ARCHIVE_AFTER_MS;

    if (!isArchivable || task.completedAt === null) {
      activeTasks.push(task);
      continue;
    }

    const year = new Date(task.completedAt).getUTCFullYear();
    const bucket = archivesByYear.get(year);
    if (bucket !== undefined) {
      bucket.push(task);
    } else {
      archivesByYear.set(year, [task]);
    }
  }

  return { activeTasks, archivesByYear };
}

export function mergeArchiveFiles(
  existing: DriveArchiveFile | null,
  year: number,
  incomingTasks: readonly TaskEntity[],
  now: number,
): DriveArchiveFile {
  const byId = new Map<string, TaskEntity>();

  if (existing !== null) {
    for (const task of existing.tasks) {
      const normalized = normalizeTask(task, now);
      if (isExpiredTombstone(normalized.deletedAt, now)) {
        continue;
      }
      const prev = byId.get(normalized.id);
      byId.set(normalized.id, prev !== undefined ? mergeTasks(prev, normalized, now) : normalized);
    }
  }

  for (const task of incomingTasks) {
    const normalized = normalizeTask(task, now);
    if (isExpiredTombstone(normalized.deletedAt, now)) {
      continue;
    }
    const prev = byId.get(normalized.id);
    byId.set(normalized.id, prev !== undefined ? mergeTasks(prev, normalized, now) : normalized);
  }

  const mergedTasks = Array.from(byId.values()).filter(
    (task) => !isExpiredTombstone(task.deletedAt, now),
  );
  mergedTasks.sort((a, b) => compareStrings(a.id, b.id));

  return {
    schemaVersion: 1,
    year,
    exportedAt: existing !== null ? Math.max(existing.exportedAt, now) : now,
    tasks: mergedTasks,
  };
}
