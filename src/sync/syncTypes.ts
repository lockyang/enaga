import type {
  ConflictRecordEntity,
  DriveActiveSnapshot,
  DriveArchiveFile,
  TaskEntity,
} from '../core/types';

export type SyncStatus =
  | 'unauthenticated'
  | 'idle'
  | 'syncing'
  | 'synced'
  | 'offline'
  | 'auth_required'
  | 'error';

export interface AuthUser {
  email: string;
  name?: string | undefined;
  picture?: string | undefined;
}

export interface AuthStatusResult {
  authenticated: boolean;
  user: AuthUser | null;
}

export interface AccessTokenResult {
  accessToken: string;
  expiresAt: number;
  user: AuthUser | null;
}

export interface AuthProvider {
  getStatus(): Promise<AuthStatusResult>;
  getAccessToken(options?: {
    forceRefresh?: boolean | undefined;
  }): Promise<AccessTokenResult | null>;
  beginLogin(): void;
  logout(): Promise<void>;
}

export interface DriveFileMeta {
  id: string;
  name: string;
  headRevisionId: string | null;
  modifiedTime: string | null;
  size?: number | undefined;
}

export interface DriveJsonReadResult<T> {
  meta: DriveFileMeta;
  data: T;
}

export interface BackupFileInfo {
  id: string;
  name: string;
  date: string;
  modifiedTime: string | null;
}

export interface DriveClient {
  ensureAppFolder(): Promise<string>;
  getActiveFileMeta(folderId: string): Promise<DriveFileMeta | null>;
  readActiveSnapshot(fileId: string): Promise<DriveJsonReadResult<DriveActiveSnapshot>>;
  createActiveSnapshot(folderId: string, snapshot: DriveActiveSnapshot): Promise<DriveFileMeta>;
  updateActiveSnapshot(
    fileId: string,
    snapshot: DriveActiveSnapshot,
    expectedRevisionId: string | null,
  ): Promise<DriveFileMeta>;
  readArchiveFile(
    folderId: string,
    year: number,
  ): Promise<DriveJsonReadResult<DriveArchiveFile> | null>;
  writeArchiveFile(
    folderId: string,
    year: number,
    archive: DriveArchiveFile,
    existingFileId?: string | null | undefined,
  ): Promise<DriveFileMeta>;
  listBackups(folderId: string): Promise<BackupFileInfo[]>;
  readBackupSnapshot(fileId: string): Promise<DriveActiveSnapshot>;
  createBackupSnapshot(
    folderId: string,
    dateStr: string,
    snapshot: DriveActiveSnapshot,
  ): Promise<BackupFileInfo>;
  deleteFile(fileId: string): Promise<void>;
}

export type SyncTriggerReason =
  | 'startup'
  | 'visibility'
  | 'online'
  | 'mutation'
  | 'poll'
  | 'manual';

export interface SyncResult {
  status: SyncStatus;
  pushed: boolean;
  pulled: boolean;
  archivedCount: number;
  conflictsAdded: ConflictRecordEntity[];
  errorMessage?: string | undefined;
}

export interface SyncStateSnapshot {
  status: SyncStatus;
  user: AuthUser | null;
  lastSyncAt: number | null;
  hasPendingLocalChanges: boolean;
  lastError: string | null;
  pendingCount: number;
}

export interface SyncController {
  start(): void;
  stop(): void;
  getState(): SyncStateSnapshot;
  subscribe(listener: (state: SyncStateSnapshot) => void): () => void;
  syncNow(reason?: SyncTriggerReason): Promise<SyncResult>;
  notifyLocalChange(): void;
  beginLogin(): void;
  logout(): Promise<void>;
  listDriveBackups(): Promise<BackupFileInfo[]>;
  restoreDriveBackup(fileId: string): Promise<void>;
  loadArchiveYear(year: number): Promise<TaskEntity[]>;
  exportLocalJson(): Promise<string>;
  importLocalJson(jsonText: string): Promise<void>;
}
