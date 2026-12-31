import type { DriveActiveSnapshot, SyncMetaEntity, TaskEntity } from '../core/types';
import {
  countPendingEntities,
  emptySyncResult,
  ensureDailyBackup,
  exportLocalJson,
  formatLocalDate,
  importLocalJson,
  isNetworkError,
  isOfflineEnvironment,
  type MergeOutcome,
  pullMergePushRemoteSnapshot,
  pushInitialRemoteSnapshot,
  type SyncRepositories,
  validateActiveSnapshot,
} from './backupService';
import { DriveHttpError } from './driveClient';
import type {
  AuthProvider,
  AuthUser,
  BackupFileInfo,
  DriveClient,
  DriveFileMeta,
  SyncController,
  SyncResult,
  SyncStateSnapshot,
  SyncTriggerReason,
} from './syncTypes';

const DEBOUNCE_MS = 2500;
const POLL_INTERVAL_MS = 60_000;
const VISIBILITY_MIN_GAP_MS = 15_000;
const MAX_CONFLICT_RETRIES = 3;
const DEFAULT_BACKOFF_BASE_MS = 150;

export interface CreateSyncEngineOptions {
  repos: SyncRepositories;
  authProvider: AuthProvider;
  driveClient: DriveClient;
  nowFn?: (() => number) | undefined;
  backoffBaseMs?: number | undefined;
  debounceMs?: number | undefined;
  pollIntervalMs?: number | undefined;
}

interface QueuedFollowUp {
  reason: SyncTriggerReason;
  promise: Promise<SyncResult>;
  resolve: (result: SyncResult) => void;
  reject: (error: unknown) => void;
}

function sleep(ms: number): Promise<void> {
  return ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
}

class SyncEngineController implements SyncController {
  private readonly repos: SyncRepositories;
  private readonly authProvider: AuthProvider;
  private readonly driveClient: DriveClient;
  private readonly nowFn: () => number;
  private readonly backoffBaseMs: number;
  private readonly debounceMs: number;
  private readonly pollIntervalMs: number;

  private readonly listeners = new Set<(state: SyncStateSnapshot) => void>();
  private state: SyncStateSnapshot = {
    status: 'idle',
    user: null,
    lastSyncAt: null,
    hasPendingLocalChanges: false,
    lastError: null,
    pendingCount: 0,
  };

  private started = false;
  private inFlight: Promise<SyncResult> | null = null;
  private queuedFollowUp: QueuedFollowUp | null = null;
  private debounceTimer: ReturnType<typeof setTimeout> | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private lastVisibilitySyncAt: number | null = null;

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === 'undefined' || document.visibilityState !== 'visible') return;
    const elapsed =
      this.lastVisibilitySyncAt === null ? Infinity : this.nowFn() - this.lastVisibilitySyncAt;
    if (elapsed > VISIBILITY_MIN_GAP_MS) void this.syncNow('visibility');
  };

  private readonly handleOnline = (): void => {
    void this.syncNow('online');
  };

  constructor(options: CreateSyncEngineOptions) {
    this.repos = options.repos;
    this.authProvider = options.authProvider;
    this.driveClient = options.driveClient;
    this.nowFn = options.nowFn ?? (() => Date.now());
    this.backoffBaseMs = options.backoffBaseMs ?? DEFAULT_BACKOFF_BASE_MS;
    this.debounceMs = options.debounceMs ?? DEBOUNCE_MS;
    this.pollIntervalMs = options.pollIntervalMs ?? POLL_INTERVAL_MS;
  }

  start(): void {
    if (this.started) return;
    this.started = true;
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('online', this.handleOnline);
    }
    this.pollTimer = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        void this.syncNow('poll');
      }
    }, this.pollIntervalMs);
    void this.syncNow('startup');
  }

  stop(): void {
    this.started = false;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('online', this.handleOnline);
    }
    if (this.pollTimer !== null) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.debounceTimer !== null) {
      clearTimeout(this.debounceTimer);
      this.debounceTimer = null;
    }
  }

  getState(): SyncStateSnapshot {
    return this.state;
  }

  subscribe(listener: (state: SyncStateSnapshot) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  notifyLocalChange(): void {
    this.emitState({
      hasPendingLocalChanges: true,
      pendingCount: Math.max(1, this.state.pendingCount),
    });
    if (this.debounceTimer !== null) clearTimeout(this.debounceTimer);
    this.debounceTimer = setTimeout(() => {
      this.debounceTimer = null;
      void this.syncNow('mutation');
    }, this.debounceMs);
  }

  syncNow(reason: SyncTriggerReason = 'manual'): Promise<SyncResult> {
    if (this.inFlight !== null) return this.enqueueFollowUp(reason);
    const run = this.executeSyncWithDrain(reason);
    this.inFlight = run;
    return run;
  }

  beginLogin(): void {
    this.authProvider.beginLogin();
  }

  async logout(): Promise<void> {
    await this.authProvider.logout();
    const meta = await this.repos.getSyncMeta();
    await this.repos.markSynced({
      driveFolderId: null,
      activeFileId: null,
      lastHeadRevisionId: null,
      lastSyncedModifiedTime: null,
      lastSyncAt: null,
      hasPendingLocalChanges: meta.hasPendingLocalChanges,
    });
    this.emitState({ status: 'unauthenticated', user: null, lastSyncAt: null, lastError: null });
  }

  async listDriveBackups(): Promise<BackupFileInfo[]> {
    return this.withAuthRetry(async () => {
      const folderId = await this.resolveAppFolderId();
      return this.driveClient.listBackups(folderId);
    });
  }

  async restoreDriveBackup(fileId: string): Promise<void> {
    const rawSnapshot = await this.withAuthRetry(() => this.driveClient.readBackupSnapshot(fileId));
    const snapshot = validateActiveSnapshot(rawSnapshot);
    const meta = await this.repos.applyMergedSnapshot(snapshot, { markClean: false });
    this.emitState({
      hasPendingLocalChanges: meta.hasPendingLocalChanges,
      pendingCount: countPendingEntities(snapshot, meta.lastSyncAt, meta.hasPendingLocalChanges),
      lastError: null,
    });
  }

  async loadArchiveYear(year: number): Promise<TaskEntity[]> {
    return this.withAuthRetry(async () => {
      const folderId = await this.resolveAppFolderId();
      const archive = await this.driveClient.readArchiveFile(folderId, year);
      return archive?.data.tasks ?? [];
    });
  }

  exportLocalJson(): Promise<string> {
    return exportLocalJson(this.repos);
  }

  async importLocalJson(jsonText: string): Promise<void> {
    const snapshot = await importLocalJson(this.repos, jsonText);
    const meta = await this.repos.getSyncMeta();
    this.emitState({
      hasPendingLocalChanges: meta.hasPendingLocalChanges,
      pendingCount: countPendingEntities(snapshot, meta.lastSyncAt, meta.hasPendingLocalChanges),
      lastError: null,
    });
  }

  private emitState(patch: Partial<SyncStateSnapshot>): void {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) listener(this.state);
  }

  private enqueueFollowUp(reason: SyncTriggerReason): Promise<SyncResult> {
    if (this.queuedFollowUp !== null) {
      if (reason === 'manual') this.queuedFollowUp.reason = 'manual';
      return this.queuedFollowUp.promise;
    }
    const { promise, resolve, reject } = Promise.withResolvers<SyncResult>();
    this.queuedFollowUp = { reason, promise, resolve, reject };
    return promise;
  }

  private async executeSyncWithDrain(reason: SyncTriggerReason): Promise<SyncResult> {
    try {
      const result = await this.runSinglePass(reason);
      while (this.queuedFollowUp !== null) {
        const next = this.queuedFollowUp;
        this.queuedFollowUp = null;
        try {
          next.resolve(await this.runSinglePass(next.reason));
        } catch (error) {
          next.reject(error);
        }
      }
      return result;
    } finally {
      this.inFlight = null;
    }
  }

  private async runSinglePass(_reason: SyncTriggerReason): Promise<SyncResult> {
    const meta = await this.repos.getSyncMeta();
    const localSnapshot = await this.repos.exportActiveSnapshot();
    const pendingCount = countPendingEntities(
      localSnapshot,
      meta.lastSyncAt,
      meta.hasPendingLocalChanges,
    );

    if (isOfflineEnvironment()) {
      this.emitState({
        status: 'offline',
        lastSyncAt: meta.lastSyncAt,
        hasPendingLocalChanges: meta.hasPendingLocalChanges,
        pendingCount,
        lastError: null,
      });
      return emptySyncResult('offline');
    }

    this.emitState({
      status: 'syncing',
      lastSyncAt: meta.lastSyncAt,
      hasPendingLocalChanges: meta.hasPendingLocalChanges,
      pendingCount,
      lastError: null,
    });

    try {
      const authStatus = await this.authProvider.getStatus();
      if (!authStatus.authenticated) {
        this.emitState({ status: 'unauthenticated', user: null, lastError: null });
        return emptySyncResult('unauthenticated');
      }
      const token = await this.authProvider.getAccessToken();
      const user = token?.user ?? authStatus.user;
      if (token === null) {
        this.emitState({ status: 'auth_required', user, lastError: null });
        return emptySyncResult('auth_required');
      }
      return await this.withAuthRetry(() => this.runSyncCycle(user));
    } catch (error) {
      return this.handleSyncFailure(error);
    }
  }

  private async handleSyncFailure(error: unknown): Promise<SyncResult> {
    const latestMeta = await this.repos.getSyncMeta();
    const latestSnapshot = await this.repos.exportActiveSnapshot();
    const pendingCount = countPendingEntities(
      latestSnapshot,
      latestMeta.lastSyncAt,
      latestMeta.hasPendingLocalChanges,
    );
    const message = error instanceof Error ? error.message : String(error);

    if (error instanceof DriveHttpError && error.status === 401) {
      this.emitState({
        status: 'auth_required',
        hasPendingLocalChanges: latestMeta.hasPendingLocalChanges,
        pendingCount,
        lastError: message,
      });
      return emptySyncResult('auth_required', message);
    }

    const nextStatus = isNetworkError(error, error instanceof DriveHttpError) ? 'offline' : 'error';
    this.emitState({
      status: nextStatus,
      hasPendingLocalChanges: latestMeta.hasPendingLocalChanges,
      pendingCount,
      lastError: nextStatus === 'offline' ? null : message,
    });
    return emptySyncResult(nextStatus, message);
  }

  private async withAuthRetry<T>(operation: () => Promise<T>): Promise<T> {
    try {
      return await operation();
    } catch (error) {
      if (!(error instanceof DriveHttpError) || error.status !== 401) throw error;
      const refreshed = await this.authProvider.getAccessToken({ forceRefresh: true });
      if (refreshed === null) {
        throw new DriveHttpError(401, 'Session expired: re-authentication required');
      }
      this.emitState({ user: refreshed.user ?? this.state.user });
      return operation();
    }
  }

  private async resolveAppFolderId(): Promise<string> {
    const meta = await this.repos.getSyncMeta();
    if (meta.driveFolderId !== null && meta.driveFolderId.length > 0) return meta.driveFolderId;
    const folderId = await this.driveClient.ensureAppFolder();
    await this.repos.markSynced({
      driveFolderId: folderId,
      hasPendingLocalChanges: meta.hasPendingLocalChanges,
    });
    return folderId;
  }

  private finalizeSyncState(user: AuthUser | null, lastSyncAt: number | null, pending: boolean) {
    this.lastVisibilitySyncAt = lastSyncAt;
    if (pending) this.enqueueFollowUp('mutation');
    this.emitState({
      status: pending ? 'syncing' : 'synced',
      user,
      lastSyncAt,
      hasPendingLocalChanges: pending,
      pendingCount: pending ? Math.max(1, this.state.pendingCount) : 0,
      lastError: null,
    });
  }

  private async runSyncCycle(user: AuthUser | null): Promise<SyncResult> {
    const folderId = await this.resolveAppFolderId();
    const meta = await this.repos.getSyncMeta();
    const activeMeta = await this.driveClient.getActiveFileMeta(folderId);

    if (
      activeMeta !== null &&
      activeMeta.headRevisionId !== null &&
      activeMeta.headRevisionId === meta.lastHeadRevisionId &&
      !meta.hasPendingLocalChanges
    ) {
      return this.finishSkippedSync(folderId, activeMeta, meta, user);
    }

    const outcome = await this.runOptimisticMergeLoop(folderId, activeMeta);
    await this.runDailyBackupSafe(folderId, outcome.snapshot, outcome.meta, this.nowFn());
    const finalMeta = await this.repos.getSyncMeta();
    this.finalizeSyncState(
      user,
      finalMeta.lastSyncAt,
      outcome.concurrentLocalChanges || finalMeta.hasPendingLocalChanges,
    );
    return {
      status: 'synced',
      pushed: outcome.pushed,
      pulled: outcome.pulled,
      archivedCount: outcome.archivedCount,
      conflictsAdded: outcome.conflictsAdded,
    };
  }

  private async finishSkippedSync(
    folderId: string,
    activeMeta: DriveFileMeta,
    meta: SyncMetaEntity,
    user: AuthUser | null,
  ): Promise<SyncResult> {
    const now = this.nowFn();
    const localSnapshot = await this.repos.exportActiveSnapshot();
    await this.runDailyBackupSafe(folderId, localSnapshot, meta, now);
    const updatedMeta = await this.repos.markSynced(
      {
        driveFolderId: folderId,
        activeFileId: activeMeta.id,
        lastHeadRevisionId: activeMeta.headRevisionId,
        lastSyncedModifiedTime: activeMeta.modifiedTime,
        lastSyncAt: now,
        hasPendingLocalChanges: false,
      },
      { expectedLogicalClock: meta.lastLogicalClock },
    );
    this.finalizeSyncState(user, updatedMeta.lastSyncAt, updatedMeta.hasPendingLocalChanges);
    return emptySyncResult('synced');
  }

  private async runOptimisticMergeLoop(
    folderId: string,
    initialActiveMeta: DriveFileMeta | null,
  ): Promise<MergeOutcome> {
    for (let attempt = 0; attempt < MAX_CONFLICT_RETRIES; attempt += 1) {
      try {
        const activeMeta =
          attempt === 0 ? initialActiveMeta : await this.driveClient.getActiveFileMeta(folderId);
        const meta = await this.repos.getSyncMeta();
        const localSnapshot = await this.repos.exportActiveSnapshot();
        const now = this.nowFn();
        return activeMeta === null
          ? await pushInitialRemoteSnapshot({
              repos: this.repos,
              driveClient: this.driveClient,
              folderId,
              meta,
              localSnapshot,
              now,
            })
          : await pullMergePushRemoteSnapshot({
              repos: this.repos,
              driveClient: this.driveClient,
              folderId,
              activeMeta,
              meta,
              localSnapshot,
              now,
            });
      } catch (error) {
        const isConflict = error instanceof DriveHttpError && error.status === 412;
        if (!isConflict || attempt === MAX_CONFLICT_RETRIES - 1) throw error;
        await sleep(this.backoffBaseMs * 2 ** attempt);
      }
    }
    throw new Error('Unreachable retry loop termination');
  }

  private async runDailyBackupSafe(
    folderId: string,
    snapshot: DriveActiveSnapshot,
    meta: SyncMetaEntity,
    now: number,
  ): Promise<void> {
    if (meta.lastBackupDate === formatLocalDate(now)) return;
    const backupResult = await ensureDailyBackup({
      driveClient: this.driveClient,
      folderId,
      snapshot,
      lastBackupDate: meta.lastBackupDate,
      now,
    });
    await this.repos.markSynced(
      {
        lastBackupDate: backupResult.backupDate,
        hasPendingLocalChanges: false,
      },
      { expectedLogicalClock: meta.lastLogicalClock },
    );
  }
}

export function createSyncEngine(options: CreateSyncEngineOptions): SyncController {
  return new SyncEngineController(options);
}
