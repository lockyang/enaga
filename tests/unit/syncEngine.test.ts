import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ARCHIVE_AFTER_MS, type DriveActiveSnapshot } from '../../src/core/types';
import { EnagaDatabase } from '../../src/db/dexie';
import { createRepositories } from '../../src/db/repositories';
import { MockAuthProvider, WorkerAuthProvider } from '../../src/sync/authProvider';
import { ensureDailyBackup, formatLocalDate } from '../../src/sync/backupService';
import {
  DriveHttpError,
  GoogleDriveClient,
  InMemoryDriveClient,
  InMemoryDriveStore,
} from '../../src/sync/driveClient';
import { createSyncEngine } from '../../src/sync/syncEngine';

const DAY_MS = 24 * 60 * 60 * 1000;

function makeTestDb() {
  return new EnagaDatabase(`sync_test_${crypto.randomUUID()}`);
}

describe('WorkerAuthProvider & GoogleDriveClient', () => {
  it('caches accessToken only in memory, refreshes within 5m of expiry, and handles 401/login/logout', async () => {
    let now = 1_700_000_000_000;
    let refreshCount = 0;
    const navigated: string[] = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/auth/status')) {
        return new Response(
          JSON.stringify({ authenticated: true, user: { email: 'user@example.com' } }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/refresh') && init?.method === 'POST') {
        refreshCount += 1;
        return new Response(
          JSON.stringify({
            accessToken: `tok-${refreshCount}`,
            expiresIn: 3600,
            user: { email: 'user@example.com' },
          }),
          { status: 200 },
        );
      }
      if (url.endsWith('/api/auth/logout') && init?.method === 'POST') {
        return new Response(JSON.stringify({ ok: true }), { status: 200 });
      }
      return new Response('not found', { status: 404 });
    });

    const auth = new WorkerAuthProvider({
      fetchImpl: fetchMock as unknown as typeof fetch,
      nowFn: () => now,
      navigate: (url) => navigated.push(url),
    });

    const status = await auth.getStatus();
    expect(status).toEqual({ authenticated: true, user: { email: 'user@example.com' } });

    const first = await auth.getAccessToken();
    expect(first?.accessToken).toBe('tok-1');
    expect(refreshCount).toBe(1);

    // 50 minutes later (10m left > 5m): uses cached memory token
    now += 50 * 60 * 1000;
    const cached = await auth.getAccessToken();
    expect(cached?.accessToken).toBe('tok-1');
    expect(refreshCount).toBe(1);

    // 6 minutes later (4m left <= 5m): proactively refreshes
    now += 6 * 60 * 1000;
    const proactive = await auth.getAccessToken();
    expect(proactive?.accessToken).toBe('tok-2');
    expect(refreshCount).toBe(2);

    // Force refresh
    const forced = await auth.getAccessToken({ forceRefresh: true });
    expect(forced?.accessToken).toBe('tok-3');
    expect(refreshCount).toBe(3);

    auth.beginLogin();
    expect(navigated).toEqual(['/api/auth/login']);

    await auth.logout();
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/logout',
      expect.objectContaining({ method: 'POST' }),
    );
  });

  it('implements GoogleDriveClient REST v3 folder/file ops and throws 412 on pre-patch revision mismatch', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const method = init?.method ?? 'GET';
      if (url.includes('/drive/v3/files?') && method === 'GET') {
        if (url.includes('Enaga')) {
          return new Response(JSON.stringify({ files: [{ id: 'folder-1', name: 'Enaga' }] }), {
            status: 200,
          });
        }
        return new Response(JSON.stringify({ files: [] }), { status: 200 });
      }
      if (url.includes('/drive/v3/files/file-1?fields=') && method === 'GET') {
        return new Response(
          JSON.stringify({
            id: 'file-1',
            name: 'state-active.json',
            headRevisionId: 'rev-remote-newer',
            modifiedTime: '2026-12-10T00:00:00.000Z',
          }),
          { status: 200 },
        );
      }
      if (url.includes('/upload/drive/v3/files?uploadType=multipart') && method === 'POST') {
        return new Response(
          JSON.stringify({
            id: 'file-1',
            name: 'state-active.json',
            headRevisionId: 'rev-1',
            modifiedTime: '2026-12-10T00:00:00.000Z',
          }),
          { status: 200 },
        );
      }
      return new Response('{}', { status: 200 });
    });

    const client = new GoogleDriveClient(
      async () => 'token-abc',
      fetchMock as unknown as typeof fetch,
    );
    const folderId = await client.ensureAppFolder();
    expect(folderId).toBe('folder-1');

    const db = makeTestDb();
    try {
      const repos = createRepositories(db);
      const snap = await repos.exportActiveSnapshot();
      const created = await client.createActiveSnapshot(folderId, snap);
      expect(created.headRevisionId).toBe('rev-1');

      await expect(client.updateActiveSnapshot('file-1', snap, 'rev-1')).rejects.toMatchObject({
        status: 412,
      });
    } finally {
      db.close();
      await db.delete();
    }
  });
});

describe('SyncEngine & BackupService', () => {
  const dbs: EnagaDatabase[] = [];

  beforeEach(() => {
    vi.stubGlobal('navigator', { onLine: true });
  });

  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
    while (dbs.length > 0) {
      const db = dbs.pop();
      if (db) {
        db.close();
        await db.delete();
      }
    }
  });

  function setupDevice(store: InMemoryDriveStore, nowRef: { value: number }) {
    const db = makeTestDb();
    dbs.push(db);
    const repos = createRepositories(db, () => nowRef.value);
    const authProvider = new MockAuthProvider({ nowFn: () => nowRef.value });
    const driveClient = new InMemoryDriveClient(store);
    const engine = createSyncEngine({
      repos,
      authProvider,
      driveClient,
      nowFn: () => nowRef.value,
      backoffBaseMs: 1,
      debounceMs: 25,
    });
    return { db, repos, authProvider, driveClient, engine };
  }

  it('skips download (zero traffic) when headRevisionId matches and no local changes exist', async () => {
    const nowRef = { value: 1_765_000_000_000 };
    const store = new InMemoryDriveStore(() => nowRef.value);
    const dev = setupDevice(store, nowRef);
    await dev.repos.ensureInitialized();
    await dev.repos.createTask({ title: 'Synced task' });

    const first = await dev.engine.syncNow('manual');
    expect(first.status).toBe('synced');
    expect(first.pushed).toBe(true);

    store.resetOpCounts();
    nowRef.value += 5_000; // same day
    const second = await dev.engine.syncNow('poll');
    expect(second.status).toBe('synced');
    expect(second.pushed).toBe(false);
    expect(second.pulled).toBe(false);
    expect(store.opCounts.getActiveFileMeta).toBe(1);
    expect(store.opCounts.readActiveSnapshot ?? 0).toBe(0);
    expect(store.opCounts.updateActiveSnapshot ?? 0).toBe(0);
    expect(store.opCounts.createBackupSnapshot ?? 0).toBe(0);
  });

  it('converges two offline devices cleanly and records content conflicts', async () => {
    const nowRef = { value: 1_765_000_000_000 };
    const store = new InMemoryDriveStore(() => nowRef.value);
    const devA = setupDevice(store, nowRef);
    const devB = setupDevice(store, nowRef);

    await devA.repos.ensureInitialized();
    await devB.repos.ensureInitialized();

    const taskX = await devA.repos.createTask({
      title: 'Shared task',
      content: 'initial note',
      priority: 1,
    });
    await devA.engine.syncNow('manual');
    await devB.engine.syncNow('manual');

    // Both devices go offline
    vi.stubGlobal('navigator', { onLine: false });
    nowRef.value += 1000;
    await devA.repos.toggleTaskComplete(taskX.id, true);
    await devA.repos.upsertSubtask(taskX.id, {
      id: 'sub-1',
      title: 'Subtask from A',
      sortOrder: 'a0',
    });
    await devA.repos.updateTask(taskX.id, { content: 'note from A' });

    const offlineResult = await devA.engine.syncNow('manual');
    expect(offlineResult.status).toBe('offline');
    expect(devA.engine.getState().status).toBe('offline');
    expect(devA.engine.getState().hasPendingLocalChanges).toBe(true);

    nowRef.value += 2000; // B edits later so B's content wins LWW, triggering conflict record on B
    await devB.repos.updateTask(taskX.id, { content: 'note from B', priority: 3 });
    const taskY = await devB.repos.createTask({ title: 'New task Y from B' });

    // Come back online
    vi.stubGlobal('navigator', { onLine: true });
    nowRef.value += 1000;
    await devA.engine.syncNow('online');
    await devB.engine.syncNow('online');
    await devA.engine.syncNow('manual');

    const today = formatLocalDate(nowRef.value);
    const aTasks = await devA.repos.listTasksBySmartView('all', today);
    const bTasks = await devB.repos.listTasksBySmartView('all', today);
    const aDone = await devA.repos.listTasksBySmartView('completed', today);
    const bDone = await devB.repos.listTasksBySmartView('completed', today);

    expect(aTasks.map((t) => t.id)).toEqual([taskY.id]);
    expect(bTasks.map((t) => t.id)).toEqual([taskY.id]);
    expect(aDone.length).toBe(1);
    expect(bDone.length).toBe(1);

    const aX = aDone[0];
    const bX = bDone[0];
    expect(aX?.status).toBe('completed');
    expect(bX?.status).toBe('completed');
    expect(aX?.priority).toBe(3);
    expect(bX?.priority).toBe(3);
    expect(aX?.content).toBe('note from B');
    expect(bX?.content).toBe('note from B');
    expect(aX?.subtasks.map((s) => s.title)).toEqual(['Subtask from A']);
    expect(bX?.subtasks.map((s) => s.title)).toEqual(['Subtask from A']);

    const bConflicts = await devB.repos.listConflicts(true);
    expect(bConflicts.length).toBe(1);
    expect(bConflicts[0]?.discardedValue).toBe('note from A');
    expect(bConflicts[0]?.keptValue).toBe('note from B');
  });

  it('handles 401 with silent forceRefresh + 1 retry, and falls back to auth_required without losing data', async () => {
    const nowRef = { value: 1_765_000_000_000 };
    const store = new InMemoryDriveStore(() => nowRef.value);
    const dev = setupDevice(store, nowRef);
    await dev.repos.ensureInitialized();
    const task = await dev.repos.createTask({ title: 'Keep me safe' });

    // Single 401 triggers forceRefresh and succeeds on retry
    dev.driveClient.injectFault('createActiveSnapshot', 401, 1);
    const ok = await dev.engine.syncNow('manual');
    expect(ok.status).toBe('synced');
    expect(dev.authProvider.forceRefreshCalls).toBe(1);

    // Persistent 401 transitions to auth_required while keeping pending local changes
    await dev.repos.updateTask(task.id, { title: 'Keep me safe v2' });
    dev.driveClient.injectFault('updateActiveSnapshot', 401, 2);
    const failed = await dev.engine.syncNow('manual');
    expect(failed.status).toBe('auth_required');
    expect(dev.engine.getState().status).toBe('auth_required');
    expect((await dev.repos.getSyncMeta()).hasPendingLocalChanges).toBe(true);
    expect((await dev.repos.getTask(task.id))?.title).toBe('Keep me safe v2');
  });

  it('retries on 412 optimistic lock conflict by re-pulling and re-merging', async () => {
    const nowRef = { value: 1_765_000_000_000 };
    const store = new InMemoryDriveStore(() => nowRef.value);
    const devA = setupDevice(store, nowRef);
    const devB = setupDevice(store, nowRef);
    await devA.repos.ensureInitialized();
    await devB.repos.ensureInitialized();

    const task = await devA.repos.createTask({ title: 'Original' });
    await devA.engine.syncNow('manual');
    await devB.engine.syncNow('manual');

    // Device B pushes a newer task first
    nowRef.value += 1000;
    const taskB = await devB.repos.createTask({ title: 'From B' });
    await devB.engine.syncNow('manual');

    // Device A modifies locally and hits 412 twice before succeeding on 3rd attempt
    nowRef.value += 1000;
    await devA.repos.updateTask(task.id, { title: 'Updated on A' });
    devA.driveClient.injectFault('updateActiveSnapshot', 412, 2);

    const res = await devA.engine.syncNow('manual');
    expect(res.status).toBe('synced');
    expect(res.pushed).toBe(true);
    const allA = await devA.repos.listTasksBySmartView('all', formatLocalDate(nowRef.value));
    expect(allA.map((t) => t.title).sort()).toEqual(['From B', 'Updated on A']);
    expect(allA.some((t) => t.id === taskB.id)).toBe(true);
  });

  it('writes archive-YYYY.json before pruning >90d completed tasks and keeps them if archive fails', async () => {
    const nowRef = { value: Date.UTC(2026, 11, 10, 12, 0, 0) };
    const store = new InMemoryDriveStore(() => nowRef.value);
    const dev = setupDevice(store, nowRef);
    await dev.repos.ensureInitialized();

    // Create a task completed 95 days ago
    const completedTime = nowRef.value - (ARCHIVE_AFTER_MS + 5 * DAY_MS);
    nowRef.value = completedTime;
    const oldTask = await dev.repos.createTask({ title: 'Ancient completed task' });
    await dev.repos.toggleTaskComplete(oldTask.id, true);

    nowRef.value = Date.UTC(2026, 11, 10, 12, 0, 0);
    const recentTask = await dev.repos.createTask({ title: 'Recent task' });

    // Archive write failure must NOT prune from local DB or Drive active file
    dev.driveClient.injectFault('writeArchiveFile', 500, 1);
    const failed = await dev.engine.syncNow('manual');
    expect(failed.status).toBe('error');
    expect(await dev.repos.getTask(oldTask.id)).toBeDefined();

    // Retry succeeds: archive written first, then pruned from active snapshot & local DB
    const succeeded = await dev.engine.syncNow('manual');
    expect(succeeded.status).toBe('synced');
    expect(succeeded.archivedCount).toBe(1);
    expect(await dev.repos.getTask(oldTask.id)).toBeUndefined();
    expect(await dev.repos.getTask(recentTask.id)).toBeDefined();

    const archiveYear = new Date(completedTime).getUTCFullYear();
    const archivedTasks = await dev.engine.loadArchiveYear(archiveYear);
    expect(archivedTasks.map((t) => t.id)).toEqual([oldTask.id]);
  });

  it('rotates daily backups keeping only the newest 7 files and exports/imports schemaVersion 1 JSON', async () => {
    const baseTime = new Date(2026, 11, 1, 10, 0, 0).getTime();
    const nowRef = { value: baseTime };
    const store = new InMemoryDriveStore(() => nowRef.value);
    const dev = setupDevice(store, nowRef);
    await dev.repos.ensureInitialized();
    const task = await dev.repos.createTask({ title: 'Backup me' });
    const folderId = await dev.driveClient.ensureAppFolder();
    const snapshot = await dev.repos.exportActiveSnapshot();

    let lastDate: string | null = null;
    for (let day = 0; day < 9; day += 1) {
      const ts = baseTime + day * DAY_MS;
      const res = await ensureDailyBackup({
        driveClient: dev.driveClient,
        folderId,
        snapshot,
        lastBackupDate: lastDate,
        now: ts,
      });
      expect(res.created).not.toBeNull();
      lastDate = res.backupDate;
    }

    // Calling again on the same day does nothing
    const sameDay = await ensureDailyBackup({
      driveClient: dev.driveClient,
      folderId,
      snapshot,
      lastBackupDate: lastDate,
      now: baseTime + 8 * DAY_MS,
    });
    expect(sameDay.created).toBeNull();

    const backups = await dev.driveClient.listBackups(folderId);
    expect(backups.length).toBe(7);
    expect(backups[0]?.date).toBe(formatLocalDate(baseTime + 8 * DAY_MS));
    expect(backups.at(-1)?.date).toBe(formatLocalDate(baseTime + 2 * DAY_MS));

    // Export and import into a fresh device
    const exportedJson = await dev.engine.exportLocalJson();
    await expect(dev.engine.importLocalJson('{"schemaVersion":2}')).rejects.toThrow(
      /schemaVersion/i,
    );
    await expect(dev.engine.importLocalJson('not-json')).rejects.toThrow(/Invalid JSON/i);

    const devFresh = setupDevice(store, nowRef);
    await devFresh.repos.ensureInitialized();
    await devFresh.engine.importLocalJson(exportedJson);
    const importedTask = await devFresh.repos.getTask(task.id);
    expect(importedTask?.title).toBe('Backup me');
    expect((await devFresh.repos.getSyncMeta()).hasPendingLocalChanges).toBe(true);
  });

  it('queues at most one follow-up pass for concurrent syncNow and debounces notifyLocalChange', async () => {
    const nowRef = { value: 1_765_000_000_000 };
    const store = new InMemoryDriveStore(() => nowRef.value);
    const dev = setupDevice(store, nowRef);
    await dev.repos.ensureInitialized();

    let releaseFirst!: () => void;
    const gate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });
    let metaCalls = 0;
    const origGetMeta = dev.driveClient.getActiveFileMeta.bind(dev.driveClient);
    dev.driveClient.getActiveFileMeta = async (folderId: string) => {
      metaCalls += 1;
      if (metaCalls === 1) await gate;
      return origGetMeta(folderId);
    };

    const p1 = dev.engine.syncNow('manual');
    const p2 = dev.engine.syncNow('poll');
    const p3 = dev.engine.syncNow('manual');
    expect(p2).toBe(p3); // Only 1 follow-up pass queued

    releaseFirst();
    const [r1, r2, r3] = await Promise.all([p1, p2, p3]);
    expect(r1.status).toBe('synced');
    expect(r2.status).toBe('synced');
    expect(r3.status).toBe('synced');
    expect(metaCalls).toBe(2);

    // Debounced notifyLocalChange triggers sync
    await dev.repos.createTask({ title: 'Debounced task' });
    dev.engine.notifyLocalChange();
    expect(dev.engine.getState().hasPendingLocalChanges).toBe(true);
    await new Promise((resolve) => setTimeout(resolve, 60));
    expect(dev.engine.getState().status).toBe('synced');
    expect(dev.engine.getState().hasPendingLocalChanges).toBe(false);
    dev.engine.stop();
  });

  it('transitions to error after exhausting 3 412 retries and supports restoreDriveBackup + logout', async () => {
    const nowRef = { value: 1_765_000_000_000 };
    const store = new InMemoryDriveStore(() => nowRef.value);
    const dev = setupDevice(store, nowRef);
    await dev.repos.ensureInitialized();
    const t1 = await dev.repos.createTask({ title: 'Before backup' });
    await dev.engine.syncNow('manual');

    // Exhaust 412 retries
    nowRef.value += 1000;
    await dev.repos.updateTask(t1.id, { title: 'After backup' });
    dev.driveClient.injectFault('updateActiveSnapshot', 412, 3);
    const failRes = await dev.engine.syncNow('manual');
    expect(failRes.status).toBe('error');
    expect(dev.engine.getState().hasPendingLocalChanges).toBe(true);

    // List and restore Drive backup from earlier today
    const backups = await dev.engine.listDriveBackups();
    expect(backups.length).toBe(1);
    const firstBackup = backups[0];
    expect(firstBackup).toBeDefined();
    if (firstBackup) {
      await dev.engine.restoreDriveBackup(firstBackup.id);
    }
    expect((await dev.repos.getTask(t1.id))?.title).toBe('Before backup');
    expect((await dev.repos.getSyncMeta()).hasPendingLocalChanges).toBe(true);

    // Logout clears remote Drive cursors while retaining local tasks
    await dev.engine.logout();
    expect(dev.engine.getState().status).toBe('unauthenticated');
    const postLogoutMeta = await dev.repos.getSyncMeta();
    expect(postLogoutMeta.driveFolderId).toBeNull();
    expect(postLogoutMeta.activeFileId).toBeNull();
    expect(postLogoutMeta.lastHeadRevisionId).toBeNull();
    expect((await dev.repos.getTask(t1.id))?.title).toBe('Before backup');
  });

  it('preserves and syncs a local soft-delete (move to trash) made while another sync is in flight', async () => {
    const nowRef = { value: 1_765_000_000_000 };
    const store = new InMemoryDriveStore(() => nowRef.value);
    const devA = setupDevice(store, nowRef);
    const devB = setupDevice(store, nowRef);

    // 1. Seed task on A and sync both A and B
    const task = await devA.repos.createTask({ title: 'Trash me while syncing' });
    await devA.engine.syncNow('manual');
    await devB.engine.syncNow('manual');

    // 2. Remote B modifies task title so A's next sync WILL need to call applyMergedSnapshot
    nowRef.value += 1000;
    await devB.repos.updateTask(task.id, { title: 'Updated on B' });
    await devB.engine.syncNow('manual');

    // 3. Intercept A's readActiveSnapshot to simulate user moving task to Trash mid-sync
    let deletedMidSync = false;
    const origRead = devA.driveClient.readActiveSnapshot.bind(devA.driveClient);
    devA.driveClient.readActiveSnapshot = async (fileId: string) => {
      const result = await origRead(fileId);
      if (!deletedMidSync) {
        deletedMidSync = true;
        nowRef.value += 1000;
        await devA.repos.softDeleteTask(task.id);
      }
      return result;
    };

    await devA.engine.syncNow('manual');

    // Local A must still have deletedAt set (not overwritten by stale snapshot)
    const afterA = await devA.repos.getTask(task.id);
    expect(afterA?.deletedAt).not.toBeNull();
    expect((await devA.repos.getSyncMeta()).hasPendingLocalChanges).toBe(false);

    // And remote B must receive the trashed task after syncing
    await devB.engine.syncNow('manual');
    const afterB = await devB.repos.getTask(task.id);
    expect(afterB?.deletedAt).not.toBeNull();
    expect(afterB?.title).toBe('Updated on B');
  });
});

export type { DriveActiveSnapshot };
export type { DriveHttpError };
