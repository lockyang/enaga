import { getSnapshotMaxStampTs, nextLogicalTimestamp } from '../../src/core/clock';
import { buildUpcomingReminders } from '../../src/core/reminders';
import {
  DEFAULT_PM_THRESHOLD_HOUR,
  DEFAULT_SETTINGS_ID,
  INBOX_LIST_ID,
  type DriveActiveSnapshot,
  type TaskEntity,
  type UserSettingsEntity,
} from '../../src/core/types';
import { validateActiveSnapshot } from '../../src/sync/backupService';
import { DriveHttpError, GoogleDriveClient } from '../../src/sync/driveClient';
import type { DriveClient } from '../../src/sync/syncTypes';
import { GOOGLE_TOKEN_URL, readTrimmed } from '../authHandlers';
import { sha256Hex } from '../pushAuth';
import type { Env } from '../types';
import type { McpAuthContext } from './oauthTypes';

const ACCESS_TOKEN_CACHE = new Map<string, { accessToken: string; expiresAt: number }>();
const TOKEN_EXPIRY_MARGIN_MS = 60_000;
const MAX_DRIVE_CONFLICT_RETRIES = 3;
const CONFLICT_BACKOFF_BASE_MS = 100;

export const MCP_DEVICE_ID = 'mcp-worker';

export interface MutationStampContext {
  ts: number;
  deviceId: string;
  now: number;
}

export type DriveClientFactory = (
  auth: McpAuthContext,
  env: Env,
  fetchImpl: typeof fetch,
) => DriveClient;

function sleep(ms: number): Promise<void> {
  return ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
}

export function createDefaultSettings(now: number): UserSettingsEntity {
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

export function createEmptySnapshot(now: number, deviceId = MCP_DEVICE_ID): DriveActiveSnapshot {
  return {
    schemaVersion: 1,
    exportedAt: now,
    lastModifiedByDevice: deviceId,
    tasks: [],
    lists: [],
    folders: [],
    tags: [],
    settings: createDefaultSettings(now),
    pomodoroSessions: [],
    habits: [],
    habitLogs: [],
  };
}

async function fetchGoogleAccessToken(
  auth: McpAuthContext,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<string | null> {
  const cached = ACCESS_TOKEN_CACHE.get(auth.grantId);
  const now = Date.now();
  if (cached && cached.expiresAt - TOKEN_EXPIRY_MARGIN_MS > now) {
    return cached.accessToken;
  }

  const clientId = readTrimmed(env.GOOGLE_CLIENT_ID);
  const clientSecret = readTrimmed(env.GOOGLE_CLIENT_SECRET);
  if (!clientId || !clientSecret) {
    throw new Error('Google OAuth client credentials are not configured');
  }

  const res = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: auth.refreshToken,
      grant_type: 'refresh_token',
    }),
  });
  if (!res.ok) {
    ACCESS_TOKEN_CACHE.delete(auth.grantId);
    return null;
  }
  const data = (await res.json()) as { access_token?: string; expires_in?: number };
  if (!data.access_token) {
    return null;
  }
  const expiresInSec = typeof data.expires_in === 'number' ? data.expires_in : 3600;
  ACCESS_TOKEN_CACHE.set(auth.grantId, {
    accessToken: data.access_token,
    expiresAt: now + expiresInSec * 1000,
  });
  return data.access_token;
}

export function createUserDriveClient(
  auth: McpAuthContext,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): DriveClient {
  return new GoogleDriveClient(() => fetchGoogleAccessToken(auth, env, fetchImpl), fetchImpl);
}

export async function readUserSnapshot(
  driveClient: DriveClient,
  now = Date.now(),
  deviceId = MCP_DEVICE_ID,
): Promise<{
  folderId: string;
  fileId: string | null;
  headRevisionId: string | null;
  snapshot: DriveActiveSnapshot;
}> {
  const folderId = await driveClient.ensureAppFolder();
  const activeMeta = await driveClient.getActiveFileMeta(folderId);
  if (!activeMeta) {
    return {
      folderId,
      fileId: null,
      headRevisionId: null,
      snapshot: createEmptySnapshot(now, deviceId),
    };
  }
  const readRes = await driveClient.readActiveSnapshot(activeMeta.id);
  return {
    folderId,
    fileId: readRes.meta.id,
    headRevisionId: readRes.meta.headRevisionId,
    snapshot: validateActiveSnapshot(readRes.data),
  };
}

export async function mutateUserSnapshot<T>(params: {
  driveClient: DriveClient;
  deviceId?: string;
  now?: number;
  mutator: (
    snapshot: DriveActiveSnapshot,
    stamp: MutationStampContext,
  ) => { snapshot: DriveActiveSnapshot; result: T };
}): Promise<{ snapshot: DriveActiveSnapshot; result: T }> {
  const deviceId = params.deviceId ?? MCP_DEVICE_ID;
  const now = params.now ?? Date.now();

  for (let attempt = 0; attempt < MAX_DRIVE_CONFLICT_RETRIES; attempt += 1) {
    const loaded = await readUserSnapshot(params.driveClient, now, deviceId);
    const ts = nextLogicalTimestamp(getSnapshotMaxStampTs(loaded.snapshot), now);
    const mutated = params.mutator(structuredClone(loaded.snapshot), { ts, deviceId, now });
    const nextSnapshot: DriveActiveSnapshot = {
      ...mutated.snapshot,
      schemaVersion: 1,
      exportedAt: Math.max(now, ts),
      lastModifiedByDevice: deviceId,
    };

    try {
      if (loaded.fileId === null) {
        await params.driveClient.createActiveSnapshot(loaded.folderId, nextSnapshot);
      } else {
        await params.driveClient.updateActiveSnapshot(
          loaded.fileId,
          nextSnapshot,
          loaded.headRevisionId,
        );
      }
      return { snapshot: nextSnapshot, result: mutated.result };
    } catch (error) {
      const isConflict = error instanceof DriveHttpError && error.status === 412;
      if (!isConflict || attempt === MAX_DRIVE_CONFLICT_RETRIES - 1) {
        throw error;
      }
      await sleep(CONFLICT_BACKOFF_BASE_MS * 2 ** attempt);
    }
  }

  throw new Error('Unreachable Drive mutation retry termination');
}

export async function syncPushRemindersBestEffort(
  env: Env,
  email: string,
  origin: string,
  tasks: readonly TaskEntity[],
  now = Date.now(),
): Promise<void> {
  if (!env.PUSH_SCHEDULER || !email.trim()) {
    return;
  }
  try {
    const digest = await sha256Hex(email.trim().toLowerCase());
    const ownerKey = `user:${digest.slice(0, 32)}`;
    const id = env.PUSH_SCHEDULER.idFromName(ownerKey);
    const stub = env.PUSH_SCHEDULER.get(id);
    const reminders = buildUpcomingReminders(tasks, now);
    await stub.fetch('https://push-scheduler.internal/sync', {
      method: 'POST',
      headers: {
        'content-type': 'application/json; charset=utf-8',
        'x-owner-key': ownerKey,
        'x-origin': origin,
      },
      body: JSON.stringify({ reminders }),
    } as never);
  } catch {
    // Push reminder sync is best-effort and must never fail MCP task mutations.
  }
}
