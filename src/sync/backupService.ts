import { mergeArchiveFiles, partitionArchivableTasks } from '../core/archive';
import { mergeSnapshots } from '../core/merge';
import {
  DEFAULT_SETTINGS_ID,
  type ConflictRecordEntity,
  type DriveActiveSnapshot,
  type SyncMetaEntity,
  type TaskEntity,
} from '../core/types';
import type { createRepositories } from '../db/repositories';
import type { BackupFileInfo, DriveClient, DriveFileMeta, SyncResult } from './syncTypes';

export type SyncRepositories = ReturnType<typeof createRepositories>;

const DEFAULT_MAX_BACKUPS = 7;

export interface EnsureDailyBackupOptions {
  driveClient: DriveClient;
  folderId: string;
  snapshot: DriveActiveSnapshot;
  lastBackupDate: string | null;
  now: number;
  maxBackups?: number | undefined;
}

export interface EnsureDailyBackupResult {
  created: BackupFileInfo | null;
  deletedIds: string[];
  backupDate: string;
}

export interface MergeOutcome {
  pushed: boolean;
  pulled: boolean;
  archivedCount: number;
  conflictsAdded: ConflictRecordEntity[];
  snapshot: DriveActiveSnapshot;
  meta: SyncMetaEntity;
  concurrentLocalChanges: boolean;
}

export function formatLocalDate(ts: number): string {
  const date = new Date(ts);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export async function ensureDailyBackup(
  options: EnsureDailyBackupOptions,
): Promise<EnsureDailyBackupResult> {
  const backupDate = formatLocalDate(options.now);
  if (options.lastBackupDate === backupDate) {
    return { created: null, deletedIds: [], backupDate };
  }

  const maxBackups = options.maxBackups ?? DEFAULT_MAX_BACKUPS;
  const existing = await options.driveClient.listBackups(options.folderId);
  const alreadyHasToday = existing.some((item) => item.date === backupDate);

  let created: BackupFileInfo | null = null;
  if (!alreadyHasToday) {
    created = await options.driveClient.createBackupSnapshot(
      options.folderId,
      backupDate,
      options.snapshot,
    );
  }

  const allBackups = created !== null ? [created, ...existing] : [...existing];
  const uniqueById = new Map<string, BackupFileInfo>();
  for (const item of allBackups) uniqueById.set(item.id, item);
  const sorted = Array.from(uniqueById.values()).sort((a, b) =>
    b.date !== a.date ? b.date.localeCompare(a.date) : b.name.localeCompare(a.name),
  );

  const deletedIds: string[] = [];
  for (const obsolete of sorted.slice(maxBackups)) {
    await options.driveClient.deleteFile(obsolete.id);
    deletedIds.push(obsolete.id);
  }
  return { created, deletedIds, backupDate };
}

export async function archiveOldCompletedTasks(
  driveClient: DriveClient,
  folderId: string,
  tasks: readonly TaskEntity[],
  now: number,
): Promise<{ activeTasks: TaskEntity[]; archivedCount: number }> {
  const { activeTasks, archivesByYear } = partitionArchivableTasks(tasks, now);
  if (archivesByYear.size === 0) return { activeTasks: [...tasks], archivedCount: 0 };

  let archivedCount = 0;
  for (const [year, bucket] of archivesByYear.entries()) {
    const existing = await driveClient.readArchiveFile(folderId, year);
    const mergedArchive = mergeArchiveFiles(existing?.data ?? null, year, bucket, now);
    const writtenMeta = await driveClient.writeArchiveFile(
      folderId,
      year,
      mergedArchive,
      existing?.meta.id,
    );
    if (!writtenMeta.id) throw new Error(`Archive confirmation missing for year ${year}`);
    archivedCount += bucket.length;
  }
  return { activeTasks, archivedCount };
}

function sortById<T extends { id: string }>(items: readonly T[]): T[] {
  return items.toSorted((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function canonicalizeSnapshot(snapshot: DriveActiveSnapshot): string {
  return JSON.stringify({
    schemaVersion: snapshot.schemaVersion,
    tasks: sortById(snapshot.tasks).map((task) => ({ ...task, subtasks: sortById(task.subtasks) })),
    lists: sortById(snapshot.lists),
    folders: sortById(snapshot.folders),
    tags: sortById(snapshot.tags),
    settings: snapshot.settings,
    pomodoroSessions: sortById(snapshot.pomodoroSessions),
    habits: sortById(snapshot.habits),
    habitLogs: sortById(snapshot.habitLogs),
  });
}

export function snapshotsDataEqual(a: DriveActiveSnapshot, b: DriveActiveSnapshot): boolean {
  return a.schemaVersion === b.schemaVersion && canonicalizeSnapshot(a) === canonicalizeSnapshot(b);
}

export function countPendingEntities(
  snapshot: DriveActiveSnapshot,
  lastSyncAt: number | null,
  hasPendingLocalChanges: boolean,
): number {
  if (!hasPendingLocalChanges) return 0;
  const threshold = lastSyncAt ?? 0;
  const collections = [
    snapshot.tasks,
    snapshot.lists,
    snapshot.folders,
    snapshot.tags,
    snapshot.pomodoroSessions,
    snapshot.habits,
    snapshot.habitLogs,
  ];
  let count = 0;
  for (const items of collections) {
    for (const item of items) {
      if (item.updatedAt > threshold) count += 1;
    }
  }
  return Math.max(1, count);
}

export async function pushInitialRemoteSnapshot(params: {
  repos: SyncRepositories;
  driveClient: DriveClient;
  folderId: string;
  meta: SyncMetaEntity;
  localSnapshot: DriveActiveSnapshot;
  now: number;
}): Promise<MergeOutcome> {
  const { repos, driveClient, folderId, meta, localSnapshot, now } = params;
  const normalized = mergeSnapshots(localSnapshot, localSnapshot, {
    now,
    lastSyncedAt: meta.lastSyncAt,
  });
  const { activeTasks, archivedCount } = await archiveOldCompletedTasks(
    driveClient,
    folderId,
    normalized.snapshot.tasks,
    now,
  );
  const toPush: DriveActiveSnapshot = {
    ...normalized.snapshot,
    exportedAt: now,
    lastModifiedByDevice: meta.deviceId,
    tasks: activeTasks,
  };
  const createdMeta = await driveClient.createActiveSnapshot(folderId, toPush);
  const expectedLogicalClock = meta.lastLogicalClock;
  if (!snapshotsDataEqual(toPush, localSnapshot)) {
    await repos.applyMergedSnapshot(toPush, { markClean: true, expectedLogicalClock });
  }
  const nextMeta = await repos.markSynced(
    {
      driveFolderId: folderId,
      activeFileId: createdMeta.id,
      lastHeadRevisionId: createdMeta.headRevisionId,
      lastSyncedModifiedTime: createdMeta.modifiedTime,
      lastSyncAt: now,
      lastLogicalClock: normalized.maxLogicalClock,
      hasPendingLocalChanges: false,
    },
    { expectedLogicalClock },
  );
  return {
    pushed: true,
    pulled: false,
    archivedCount,
    conflictsAdded: [],
    snapshot: toPush,
    meta: nextMeta,
    concurrentLocalChanges: nextMeta.hasPendingLocalChanges,
  };
}

export async function pullMergePushRemoteSnapshot(params: {
  repos: SyncRepositories;
  driveClient: DriveClient;
  folderId: string;
  activeMeta: DriveFileMeta;
  meta: SyncMetaEntity;
  localSnapshot: DriveActiveSnapshot;
  now: number;
}): Promise<MergeOutcome> {
  const { repos, driveClient, folderId, activeMeta, meta, localSnapshot, now } = params;
  const remoteRead = await driveClient.readActiveSnapshot(activeMeta.id);
  const pulledRevisionId = remoteRead.meta.headRevisionId ?? activeMeta.headRevisionId;
  const mergeResult = mergeSnapshots(localSnapshot, remoteRead.data, {
    now,
    lastSyncedAt: meta.lastSyncAt,
  });
  const { activeTasks, archivedCount } = await archiveOldCompletedTasks(
    driveClient,
    folderId,
    mergeResult.snapshot.tasks,
    now,
  );
  const finalSnapshot: DriveActiveSnapshot = {
    ...mergeResult.snapshot,
    exportedAt: now,
    lastModifiedByDevice: meta.deviceId,
    tasks: activeTasks,
  };

  const needsPush = archivedCount > 0 || !snapshotsDataEqual(finalSnapshot, remoteRead.data);
  const syncedMeta = needsPush
    ? await driveClient.updateActiveSnapshot(activeMeta.id, finalSnapshot, pulledRevisionId)
    : remoteRead.meta;

  const expectedLogicalClock = meta.lastLogicalClock;
  if (archivedCount > 0 || !snapshotsDataEqual(finalSnapshot, localSnapshot)) {
    await repos.applyMergedSnapshot(finalSnapshot, { markClean: true, expectedLogicalClock });
  }
  if (mergeResult.conflicts.length > 0) {
    await repos.recordConflicts(mergeResult.conflicts);
  }

  const nextMeta = await repos.markSynced(
    {
      driveFolderId: folderId,
      activeFileId: syncedMeta.id,
      lastHeadRevisionId: syncedMeta.headRevisionId,
      lastSyncedModifiedTime: syncedMeta.modifiedTime,
      lastSyncAt: now,
      lastLogicalClock: mergeResult.maxLogicalClock,
      hasPendingLocalChanges: false,
    },
    { expectedLogicalClock },
  );
  return {
    pushed: needsPush,
    pulled: true,
    archivedCount,
    conflictsAdded: mergeResult.conflicts,
    snapshot: finalSnapshot,
    meta: nextMeta,
    concurrentLocalChanges: nextMeta.hasPendingLocalChanges,
  };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertOptionalArray(obj: Record<string, unknown>, key: string): unknown[] {
  const val = obj[key];
  if (val === undefined) return [];
  if (!Array.isArray(val)) throw new Error(`Invalid backup snapshot: "${key}" must be an array`);
  return val;
}

export function validateActiveSnapshot(raw: unknown): DriveActiveSnapshot {
  if (!isPlainObject(raw)) throw new Error('Invalid backup JSON: expected object root');
  if (raw.schemaVersion !== 1) {
    throw new Error(`Unsupported backup schemaVersion: ${String(raw.schemaVersion)}`);
  }
  if (
    !Array.isArray(raw.tasks) ||
    !Array.isArray(raw.lists) ||
    !Array.isArray(raw.folders) ||
    !Array.isArray(raw.tags)
  ) {
    throw new Error('Invalid backup snapshot: missing required entity arrays');
  }
  if (!isPlainObject(raw.settings) || raw.settings.id !== DEFAULT_SETTINGS_ID) {
    throw new Error('Invalid backup snapshot: invalid settings record');
  }
  return {
    schemaVersion: 1,
    exportedAt: typeof raw.exportedAt === 'number' ? raw.exportedAt : Date.now(),
    lastModifiedByDevice:
      typeof raw.lastModifiedByDevice === 'string' && raw.lastModifiedByDevice.length > 0
        ? raw.lastModifiedByDevice
        : 'import',
    tasks: raw.tasks as DriveActiveSnapshot['tasks'],
    lists: raw.lists as DriveActiveSnapshot['lists'],
    folders: raw.folders as DriveActiveSnapshot['folders'],
    tags: raw.tags as DriveActiveSnapshot['tags'],
    settings: raw.settings as unknown as DriveActiveSnapshot['settings'],
    pomodoroSessions: assertOptionalArray(
      raw,
      'pomodoroSessions',
    ) as DriveActiveSnapshot['pomodoroSessions'],
    habits: assertOptionalArray(raw, 'habits') as DriveActiveSnapshot['habits'],
    habitLogs: assertOptionalArray(raw, 'habitLogs') as DriveActiveSnapshot['habitLogs'],
  };
}

export async function exportLocalJson(repos: SyncRepositories): Promise<string> {
  return JSON.stringify(await repos.exportActiveSnapshot(), null, 2);
}

export function isOfflineEnvironment(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

export function isNetworkError(error: unknown, isHttpError: boolean): boolean {
  if (isOfflineEnvironment()) return true;
  if (isHttpError) return false;
  if (error instanceof TypeError) return true;
  if (error instanceof Error) {
    return /failed to fetch|networkerror|network request failed|load failed|offline|econnrefused|enotfound|err_internet_disconnected/i.test(
      error.message,
    );
  }
  return false;
}

export function emptySyncResult(status: SyncResult['status'], errorMessage?: string): SyncResult {
  return {
    status,
    pushed: false,
    pulled: false,
    archivedCount: 0,
    conflictsAdded: [],
    ...(errorMessage !== undefined ? { errorMessage } : {}),
  };
}

export async function importLocalJson(
  repos: SyncRepositories,
  jsonText: string,
): Promise<DriveActiveSnapshot> {
  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON syntax in backup file');
  }
  const snapshot = validateActiveSnapshot(parsed);
  await repos.applyMergedSnapshot(snapshot, { markClean: false });
  return snapshot;
}
