import type { EntityTable, InsertType } from 'dexie';
import { buildFieldClock, getSnapshotMaxStampTs } from '../core/clock';
import { SETTINGS_SYNC_FIELDS } from '../core/merge';
import {
  DEFAULT_PM_THRESHOLD_HOUR,
  DEFAULT_SETTINGS_ID,
  INBOX_LIST_ID,
  type BaseEntity,
  type ConflictRecordEntity,
  type DriveActiveSnapshot,
  type FieldClock,
  type FieldStamp,
  type FolderEntity,
  type FolderSyncField,
  type ListEntity,
  type ListSyncField,
  type SyncMetaEntity,
  type TagEntity,
  type TagSyncField,
  type UserSettingsEntity,
} from '../core/types';
import type { EnagaDatabase } from './dexie';
import {
  allocateWriteStamp,
  compareAscii,
  createTaskRepository,
  ensureSyncMeta,
} from './taskRepository';
import { createV2Repository } from './v2Repository';

export type {
  CreateHabitInput,
  CreatePomodoroSessionInput,
  UpdateHabitPatch,
  UpdatePomodoroSessionPatch,
  UpsertHabitLogInput,
} from './v2Repository';

export type {
  CreateTaskInput,
  SmartViewType,
  SubtaskInput,
  UpdateTaskPatch,
  UpsertSubtaskInput,
} from './taskRepository';

export interface CreateListInput {
  id?: string | undefined;
  name: string;
  folderId?: string | null | undefined;
  color?: string | undefined;
  icon?: string | undefined;
  sortOrder?: string | undefined;
  sortBy?: ListEntity['sortBy'] | undefined;
  archived?: boolean | undefined;
}

export type UpdateListPatch = Partial<Omit<CreateListInput, 'id' | 'name'>> & {
  name?: string | undefined;
};

export interface CreateFolderInput {
  id?: string | undefined;
  name: string;
  sortOrder?: string | undefined;
  collapsed?: boolean | undefined;
}

export type UpdateFolderPatch = Partial<Omit<CreateFolderInput, 'id' | 'name'>> & {
  name?: string | undefined;
};

export interface CreateTagInput {
  id?: string | undefined;
  name: string;
  color?: string | undefined;
  sortOrder?: string | undefined;
}

export type UpdateTagPatch = Partial<Omit<CreateTagInput, 'id' | 'name'>> & {
  name?: string | undefined;
};

export interface UpdateSettingsPatch {
  theme?: UserSettingsEntity['theme'] | undefined;
  language?: UserSettingsEntity['language'] | undefined;
  weekStart?: UserSettingsEntity['weekStart'] | undefined;
  defaultListId?: string | undefined;
  showOverdueInToday?: boolean | undefined;
  enableSwipeGestures?: boolean | undefined;
  enableClipboardDetection?: boolean | undefined;
  pmThresholdHour?: number | undefined;
  pomodoroWorkMinutes?: number | undefined;
  pomodoroBreakMinutes?: number | undefined;
  defaultReminderOffsets?: number[] | undefined;
  quietHoursEnabled?: boolean | undefined;
  quietHoursStart?: string | undefined;
  quietHoursEnd?: string | undefined;
  showLunarCalendar?: boolean | undefined;
}

export type MarkSyncedPatch = Partial<Omit<SyncMetaEntity, 'key'>>;

export interface ApplySnapshotOptions {
  markClean?: boolean | undefined;
  expectedLogicalClock?: number | undefined;
}
export type MarkSyncedOptions = Pick<ApplySnapshotOptions, 'expectedLogicalClock'>;

const hasConcurrentClock = (current: number, expected?: number) =>
  expected !== undefined && current > expected;

const LIST_SYNC_FIELDS: readonly ListSyncField[] = [
  'name',
  'folderId',
  'color',
  'icon',
  'sortOrder',
  'sortBy',
  'archived',
];
const FOLDER_SYNC_FIELDS: readonly FolderSyncField[] = ['name', 'sortOrder', 'collapsed'];
const TAG_SYNC_FIELDS: readonly TagSyncField[] = ['name', 'color', 'sortOrder'];

function createDefaultSettings(now: number): UserSettingsEntity {
  return {
    id: DEFAULT_SETTINGS_ID,
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    restoredAt: null,
    fieldClock: {},
    theme: 'system',
    language: 'system',
    weekStart: 1,
    defaultListId: INBOX_LIST_ID,
    showOverdueInToday: true,
    enableSwipeGestures: true,
    enableClipboardDetection: true,
    pmThresholdHour: DEFAULT_PM_THRESHOLD_HOUR,
    pomodoroWorkMinutes: 25,
    pomodoroBreakMinutes: 5,
    defaultReminderOffsets: [30],
    quietHoursEnabled: false,
    quietHoursStart: '23:00',
    quietHoursEnd: '08:00',
    showLunarCalendar: true,
  };
}

async function ensureSettingsRecord(
  db: EnagaDatabase,
  nowFn: () => number,
): Promise<UserSettingsEntity> {
  const existing = await db.settings.get(DEFAULT_SETTINGS_ID);
  if (existing) return existing;
  const initial = createDefaultSettings(nowFn());
  await db.settings.put(initial);
  return initial;
}

async function ensureInitializedOp(
  db: EnagaDatabase,
  nowFn: () => number,
): Promise<{ syncMeta: SyncMetaEntity; settings: UserSettingsEntity }> {
  return db.transaction('rw', [db.syncMeta, db.settings], async () => {
    const syncMeta = await ensureSyncMeta(db);
    const settings = await ensureSettingsRecord(db, nowFn);
    return { syncMeta, settings };
  });
}

async function getSyncMetaOp(db: EnagaDatabase, nowFn: () => number): Promise<SyncMetaEntity> {
  const existing = await db.syncMeta.get('primary');
  if (existing && existing.deviceId.length > 0) return existing;
  const { syncMeta } = await ensureInitializedOp(db, nowFn);
  return syncMeta;
}

async function markSyncedOp(
  db: EnagaDatabase,
  patch: MarkSyncedPatch,
  options?: MarkSyncedOptions,
): Promise<SyncMetaEntity> {
  return db.transaction('rw', [db.syncMeta], async () => {
    const current = await ensureSyncMeta(db);
    const next: SyncMetaEntity = {
      ...current,
      ...patch,
      key: 'primary',
      hasPendingLocalChanges: hasConcurrentClock(
        current.lastLogicalClock,
        options?.expectedLogicalClock,
      )
        ? true
        : (patch.hasPendingLocalChanges ?? false),
      lastLogicalClock: Math.max(current.lastLogicalClock, patch.lastLogicalClock ?? 0),
    };
    await db.syncMeta.put(next);
    return next;
  });
}

async function listConflictsOp(
  db: EnagaDatabase,
  onlyUnresolved = false,
): Promise<ConflictRecordEntity[]> {
  const all = await db.conflictRecords.orderBy('detectedAt').reverse().toArray();
  return onlyUnresolved ? all.filter((record) => !record.resolved) : all;
}

async function resolveConflictOp(
  db: EnagaDatabase,
  id: string,
): Promise<ConflictRecordEntity | undefined> {
  return db.transaction('rw', [db.conflictRecords], async () => {
    const existing = await db.conflictRecords.get(id);
    if (!existing) return undefined;
    const updated: ConflictRecordEntity = { ...existing, resolved: true };
    await db.conflictRecords.put(updated);
    return updated;
  });
}

function mergeSyncedFields<K extends string, E extends BaseEntity<K>>(
  existing: E,
  syncFields: readonly K[],
  patch: Partial<Record<K, unknown>>,
  stamp: FieldStamp,
): E {
  const nextClock: FieldClock<K> = { ...existing.fieldClock };
  const definedPatch: Partial<E> = {};
  for (const field of syncFields) {
    const value = patch[field];
    if (value !== undefined) {
      (definedPatch as Record<string, unknown>)[field] = value;
      nextClock[field] = stamp;
    }
  }
  return { ...existing, ...definedPatch, updatedAt: stamp.ts, fieldClock: nextClock };
}

async function updateEntityOp<K extends string, E extends BaseEntity<K>>(
  db: EnagaDatabase,
  table: EntityTable<E, 'id'>,
  nowFn: () => number,
  id: string,
  label: string,
  syncFields: readonly K[],
  patch: Partial<Record<K, unknown>>,
): Promise<E> {
  return db.transaction('rw', [table, db.syncMeta], async () => {
    const existing = await table.where('id').equals(id).first();
    if (!existing) throw new Error(`${label} not found: ${id}`);
    const stamp = await allocateWriteStamp(db, nowFn);
    const updated = mergeSyncedFields(existing, syncFields, patch, stamp);
    await table.put(updated as InsertType<E, 'id'>);
    return updated;
  });
}

async function softDeleteEntityOp<K extends string, E extends BaseEntity<K>>(
  db: EnagaDatabase,
  table: EntityTable<E, 'id'>,
  nowFn: () => number,
  id: string,
  label: string,
): Promise<E> {
  return db.transaction('rw', [table, db.syncMeta], async () => {
    const existing = await table.where('id').equals(id).first();
    if (!existing) throw new Error(`${label} not found: ${id}`);
    const stamp = await allocateWriteStamp(db, nowFn);
    const updated: E = { ...existing, deletedAt: stamp.ts, updatedAt: stamp.ts };
    await table.put(updated as InsertType<E, 'id'>);
    return updated;
  });
}

async function createListOp(
  db: EnagaDatabase,
  nowFn: () => number,
  input: CreateListInput,
): Promise<ListEntity> {
  return db.transaction('rw', [db.lists, db.syncMeta], async () => {
    const stamp = await allocateWriteStamp(db, nowFn);
    const list: ListEntity = {
      id: input.id ?? crypto.randomUUID(),
      name: input.name,
      folderId: input.folderId ?? null,
      color: input.color ?? '#3F74B8',
      icon: input.icon ?? 'list',
      sortOrder: input.sortOrder ?? 'a0',
      sortBy: input.sortBy ?? 'manual',
      archived: input.archived ?? false,
      createdAt: stamp.ts,
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(LIST_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
    await db.lists.put(list);
    return list;
  });
}

async function createFolderOp(
  db: EnagaDatabase,
  nowFn: () => number,
  input: CreateFolderInput,
): Promise<FolderEntity> {
  return db.transaction('rw', [db.folders, db.syncMeta], async () => {
    const stamp = await allocateWriteStamp(db, nowFn);
    const folder: FolderEntity = {
      id: input.id ?? crypto.randomUUID(),
      name: input.name,
      sortOrder: input.sortOrder ?? 'a0',
      collapsed: input.collapsed ?? false,
      createdAt: stamp.ts,
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(FOLDER_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
    await db.folders.put(folder);
    return folder;
  });
}

async function createTagOp(
  db: EnagaDatabase,
  nowFn: () => number,
  input: CreateTagInput,
): Promise<TagEntity> {
  return db.transaction('rw', [db.tags, db.syncMeta], async () => {
    const stamp = await allocateWriteStamp(db, nowFn);
    const tag: TagEntity = {
      id: input.id ?? crypto.randomUUID(),
      name: input.name,
      color: input.color ?? '#3F74B8',
      sortOrder: input.sortOrder ?? 'a0',
      createdAt: stamp.ts,
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(TAG_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
    await db.tags.put(tag);
    return tag;
  });
}

async function updateSettingsOp(
  db: EnagaDatabase,
  nowFn: () => number,
  patch: UpdateSettingsPatch,
): Promise<UserSettingsEntity> {
  return db.transaction('rw', [db.settings, db.syncMeta], async () => {
    const existing = await ensureSettingsRecord(db, nowFn);
    const stamp = await allocateWriteStamp(db, nowFn);
    const updated = mergeSyncedFields(existing, SETTINGS_SYNC_FIELDS, patch, stamp);
    await db.settings.put(updated);
    return updated;
  });
}

async function listSortedActive<
  T extends { id: string; deletedAt: number | null; sortOrder: string },
>(table: EntityTable<T, 'id'>, includeDeleted: boolean): Promise<T[]> {
  const rows = await table.toArray();
  const filtered = includeDeleted ? rows : rows.filter((row) => row.deletedAt === null);
  return filtered.sort((a, b) => compareAscii(a.sortOrder, b.sortOrder));
}

const getSyncTables = (db: EnagaDatabase) => [
  db.tasks,
  db.lists,
  db.folders,
  db.tags,
  db.settings,
  db.pomodoroSessions,
  db.habits,
  db.habitLogs,
  db.syncMeta,
];

async function exportActiveSnapshotOp(
  db: EnagaDatabase,
  nowFn: () => number,
): Promise<DriveActiveSnapshot> {
  return db.transaction('rw', getSyncTables(db), async () => {
    const syncMeta = await ensureSyncMeta(db);
    const settings = await ensureSettingsRecord(db, nowFn);
    const [tasks, lists, folders, tags, pomodoroSessions, habits, habitLogs] = await Promise.all([
      db.tasks.toArray(),
      db.lists.toArray(),
      db.folders.toArray(),
      db.tags.toArray(),
      db.pomodoroSessions.toArray(),
      db.habits.toArray(),
      db.habitLogs.toArray(),
    ]);
    return {
      schemaVersion: 1,
      exportedAt: nowFn(),
      lastModifiedByDevice: syncMeta.deviceId,
      tasks,
      lists,
      folders,
      tags,
      settings,
      pomodoroSessions,
      habits,
      habitLogs,
    };
  });
}

async function replaceTable<T extends { id: string }>(
  table: EntityTable<T, 'id'>,
  items: readonly InsertType<T, 'id'>[],
): Promise<void> {
  await table.clear();
  if (items.length > 0) await table.bulkPut([...items]);
}

async function applyMergedSnapshotOp(
  db: EnagaDatabase,
  snapshot: DriveActiveSnapshot,
  options?: ApplySnapshotOptions,
): Promise<SyncMetaEntity> {
  return db.transaction('rw', getSyncTables(db), async () => {
    const meta = await ensureSyncMeta(db);
    if (hasConcurrentClock(meta.lastLogicalClock, options?.expectedLogicalClock)) {
      return { ...meta, hasPendingLocalChanges: true };
    }
    await Promise.all([
      replaceTable(db.tasks, snapshot.tasks),
      replaceTable(db.lists, snapshot.lists),
      replaceTable(db.folders, snapshot.folders),
      replaceTable(db.tags, snapshot.tags),
      replaceTable(db.pomodoroSessions, snapshot.pomodoroSessions),
      replaceTable(db.habits, snapshot.habits),
      replaceTable(db.habitLogs, snapshot.habitLogs),
      db.settings.clear().then(() => db.settings.put(snapshot.settings)),
    ]);
    const nextMeta: SyncMetaEntity = {
      ...meta,
      lastLogicalClock: Math.max(meta.lastLogicalClock, getSnapshotMaxStampTs(snapshot)),
      hasPendingLocalChanges:
        options?.markClean !== undefined ? !options.markClean : meta.hasPendingLocalChanges,
    };
    await db.syncMeta.put(nextMeta);
    return nextMeta;
  });
}

export function createRepositories(db: EnagaDatabase, nowFn: () => number = () => Date.now()) {
  const taskRepo = createTaskRepository(db, nowFn);
  const v2Repo = createV2Repository(db, nowFn);
  return {
    ...taskRepo,
    ...v2Repo,
    ensureInitialized: () => ensureInitializedOp(db, nowFn),
    getSyncMeta: () => getSyncMetaOp(db, nowFn),
    markSynced: (patch: MarkSyncedPatch, options?: MarkSyncedOptions) =>
      markSyncedOp(db, patch, options),
    recordConflicts: async (records: readonly ConflictRecordEntity[]) => {
      if (records.length > 0) await db.conflictRecords.bulkPut([...records]);
    },
    listConflicts: (onlyUnresolved?: boolean) => listConflictsOp(db, onlyUnresolved),
    resolveConflict: (id: string) => resolveConflictOp(db, id),
    listLists: (includeDeleted = false) => listSortedActive(db.lists, includeDeleted),
    createList: (input: CreateListInput) => createListOp(db, nowFn, input),
    updateList: (id: string, patch: UpdateListPatch) =>
      updateEntityOp(db, db.lists, nowFn, id, 'List', LIST_SYNC_FIELDS, patch),
    softDeleteList: (id: string) => softDeleteEntityOp(db, db.lists, nowFn, id, 'List'),
    listFolders: (includeDeleted = false) => listSortedActive(db.folders, includeDeleted),
    createFolder: (input: CreateFolderInput) => createFolderOp(db, nowFn, input),
    updateFolder: (id: string, patch: UpdateFolderPatch) =>
      updateEntityOp(db, db.folders, nowFn, id, 'Folder', FOLDER_SYNC_FIELDS, patch),
    softDeleteFolder: (id: string) => softDeleteEntityOp(db, db.folders, nowFn, id, 'Folder'),
    listTags: (includeDeleted = false) => listSortedActive(db.tags, includeDeleted),
    createTag: (input: CreateTagInput) => createTagOp(db, nowFn, input),
    updateTag: (id: string, patch: UpdateTagPatch) =>
      updateEntityOp(db, db.tags, nowFn, id, 'Tag', TAG_SYNC_FIELDS, patch),
    softDeleteTag: (id: string) => softDeleteEntityOp(db, db.tags, nowFn, id, 'Tag'),
    getSettings: () => ensureSettingsRecord(db, nowFn),
    updateSettings: (patch: UpdateSettingsPatch) => updateSettingsOp(db, nowFn, patch),
    exportActiveSnapshot: () => exportActiveSnapshotOp(db, nowFn),
    applyMergedSnapshot: (snapshot: DriveActiveSnapshot, options?: ApplySnapshotOptions) =>
      applyMergedSnapshotOp(db, snapshot, options),
  };
}
