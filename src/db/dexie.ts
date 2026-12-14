import Dexie, { type EntityTable } from 'dexie';
import type {
  ConflictRecordEntity,
  FolderEntity,
  HabitEntity,
  HabitLogEntity,
  ListEntity,
  PomodoroSessionEntity,
  SyncMetaEntity,
  TagEntity,
  TaskEntity,
  UserSettingsEntity,
} from '../core/types';

export const DEFAULT_DB_NAME = 'enaga_db';

export class EnagaDatabase extends Dexie {
  tasks!: EntityTable<TaskEntity, 'id'>;
  lists!: EntityTable<ListEntity, 'id'>;
  folders!: EntityTable<FolderEntity, 'id'>;
  tags!: EntityTable<TagEntity, 'id'>;
  settings!: EntityTable<UserSettingsEntity, 'id'>;
  pomodoroSessions!: EntityTable<PomodoroSessionEntity, 'id'>;
  habits!: EntityTable<HabitEntity, 'id'>;
  habitLogs!: EntityTable<HabitLogEntity, 'id'>;
  conflictRecords!: EntityTable<ConflictRecordEntity, 'id'>;
  syncMeta!: EntityTable<SyncMetaEntity, 'key'>;

  constructor(dbName = DEFAULT_DB_NAME) {
    super(dbName);
    this.version(1).stores({
      tasks: 'id, listId, status, dueDate, completedAt, deletedAt, updatedAt, sortOrder, *tags',
      lists: 'id, folderId, archived, deletedAt, sortOrder',
      folders: 'id, deletedAt, sortOrder',
      tags: 'id, name, deletedAt, sortOrder',
      settings: 'id',
      pomodoroSessions: 'id, taskId, startedAt, deletedAt',
      habits: 'id, archived, deletedAt, sortOrder',
      habitLogs: 'id, habitId, date, [habitId+date], deletedAt',
      conflictRecords: 'id, taskId, resolved, detectedAt',
      syncMeta: 'key',
    });
  }
}
