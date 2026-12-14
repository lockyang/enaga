import type { BrowserContext, Route } from '@playwright/test';
import type { DriveActiveSnapshot } from '../../src/core/types';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const ACTIVE_FILE_NAME = 'state-active.json';
const DRIVE_API_PATTERN = /^https:\/\/www\.googleapis\.com\/(upload\/)?drive\/v3\/files/;
const AUTH_STATUS_PATTERN = /\/api\/auth\/status(?:\?.*)?$/;
const AUTH_REFRESH_PATTERN = /\/api\/auth\/refresh(?:\?.*)?$/;
const AUTH_LOGOUT_PATTERN = /\/api\/auth\/logout(?:\?.*)?$/;

export interface MockDriveUser {
  email: string;
  name: string;
}

export interface MockDriveRawFile {
  id: string;
  name: string;
  mimeType: string;
  parents: string[];
  headRevisionId: string;
  modifiedTime: string;
  size: number;
  trashed: boolean;
  contentJson: string;
}

export type SnapshotMutator = (snapshot: DriveActiveSnapshot) => DriveActiveSnapshot | void;

interface PendingPreempt {
  mutator: SnapshotMutator;
  sawMeta: boolean;
  sawMedia: boolean;
}

interface ParsedDriveQuery {
  name?: string;
  mimeType?: string;
  parentId?: string;
  trashed?: boolean;
}

interface ParsedMultipartUpload {
  metadata: {
    name?: string;
    parents?: string[];
    mimeType?: string;
  };
  dataJson: string;
}

function unescapeDriveLiteral(raw: string): string {
  return raw.replaceAll("\\'", "'").replaceAll('\\\\', '\\');
}

function parseDriveQuery(query: string): ParsedDriveQuery {
  const parsed: ParsedDriveQuery = {};
  const nameMatch = /\bname\s*=\s*'((?:\\.|[^'\\])*)'/.exec(query);
  if (nameMatch?.[1] !== undefined) {
    parsed.name = unescapeDriveLiteral(nameMatch[1]);
  }
  const mimeMatch = /\bmimeType\s*=\s*'((?:\\.|[^'\\])*)'/.exec(query);
  if (mimeMatch?.[1] !== undefined) {
    parsed.mimeType = unescapeDriveLiteral(mimeMatch[1]);
  }
  const parentMatch = /'((?:\\.|[^'\\])*)'\s+in\s+parents/.exec(query);
  if (parentMatch?.[1] !== undefined) {
    parsed.parentId = unescapeDriveLiteral(parentMatch[1]);
  }
  const trashedMatch = /\btrashed\s*=\s*(true|false)/.exec(query);
  if (trashedMatch?.[1] !== undefined) {
    parsed.trashed = trashedMatch[1] === 'true';
  }
  return parsed;
}

function parseMultipartBody(contentType: string, bodyText: string): ParsedMultipartUpload | null {
  const boundaryMatch = /boundary=([^;\s"]+|"[^"]+")/i.exec(contentType);
  if (!boundaryMatch?.[1]) return null;
  const boundary = boundaryMatch[1].replace(/^"|"$/g, '');
  const delimiter = `--${boundary}`;
  const rawParts = bodyText.split(delimiter);
  const bodyParts: string[] = [];

  for (const rawPart of rawParts) {
    const trimmed = rawPart.trim();
    if (!trimmed || trimmed === '--') continue;
    const sepIdx = rawPart.indexOf('\r\n\r\n');
    const fallbackSepIdx = sepIdx >= 0 ? sepIdx : rawPart.indexOf('\n\n');
    const sepLen = sepIdx >= 0 ? 4 : 2;
    if (fallbackSepIdx < 0) continue;
    const payload = rawPart.slice(fallbackSepIdx + sepLen).replace(/\r?\n$/, '');
    bodyParts.push(payload);
  }

  if (bodyParts.length < 2) return null;
  const metadataRaw = bodyParts[0];
  const dataRaw = bodyParts[1];
  if (metadataRaw === undefined || dataRaw === undefined) return null;

  const metadata = JSON.parse(metadataRaw) as ParsedMultipartUpload['metadata'];
  const parsedData = JSON.parse(dataRaw) as unknown;
  return {
    metadata,
    dataJson: JSON.stringify(parsedData),
  };
}

function toWireFile(file: MockDriveRawFile): Record<string, unknown> {
  return {
    id: file.id,
    name: file.name,
    mimeType: file.mimeType,
    headRevisionId: file.headRevisionId,
    modifiedTime: file.modifiedTime,
    size: String(file.size),
  };
}

function sleep(ms: number): Promise<void> {
  return ms <= 0 ? Promise.resolve() : new Promise((resolve) => setTimeout(resolve, ms));
}

export class MockDriveStore {
  public authenticated = true;
  public user: MockDriveUser = { email: 'user@example.com', name: 'Test User' };
  public currentToken = 'mock-access-token-1';
  public refreshCalls = 0;
  public logoutCalls = 0;
  public latencyMs = 0;
  public failNextDriveRequestWith401 = false;
  public driveRequestCount = 0;
  public conflict412Count = 0;

  private readonly entries = new Map<string, MockDriveRawFile>();
  private readonly offlineDevices = new Set<string>();
  private pendingPreempt: PendingPreempt | null = null;
  private idSeq = 0;
  private revSeq = 0;
  private tokenSeq = 1;

  setDeviceOffline(tag: string, offline: boolean): void {
    if (offline) this.offlineDevices.add(tag);
    else this.offlineDevices.delete(tag);
  }

  isDeviceOffline(tag?: string): boolean {
    return tag !== undefined && this.offlineDevices.has(tag);
  }

  preemptBeforeNextPatch(mutator: SnapshotMutator): void {
    this.pendingPreempt = { mutator, sawMeta: false, sawMedia: false };
  }

  getActiveFile(): MockDriveRawFile | null {
    for (const entry of this.entries.values()) {
      if (!entry.trashed && entry.mimeType !== FOLDER_MIME && entry.name === ACTIVE_FILE_NAME) {
        return entry;
      }
    }
    return null;
  }

  getActiveSnapshot(): DriveActiveSnapshot | null {
    const file = this.getActiveFile();
    if (!file || !file.contentJson) return null;
    return JSON.parse(file.contentJson) as DriveActiveSnapshot;
  }

  consume401FaultIfArmed(): boolean {
    if (!this.failNextDriveRequestWith401) return false;
    this.failNextDriveRequestWith401 = false;
    this.tokenSeq += 1;
    this.currentToken = `mock-access-token-${this.tokenSeq}`;
    return true;
  }

  listMatching(query: string): MockDriveRawFile[] {
    const parsed = parseDriveQuery(query);
    const matches: MockDriveRawFile[] = [];
    for (const entry of this.entries.values()) {
      if (parsed.trashed !== undefined && entry.trashed !== parsed.trashed) continue;
      if (parsed.name !== undefined && entry.name !== parsed.name) continue;
      if (parsed.mimeType !== undefined && entry.mimeType !== parsed.mimeType) continue;
      if (parsed.parentId !== undefined && !entry.parents.includes(parsed.parentId)) continue;
      matches.push(entry);
    }
    return matches;
  }

  getEntry(id: string): MockDriveRawFile | null {
    const entry = this.entries.get(id);
    if (!entry || entry.trashed) return null;
    return entry;
  }

  createFolder(name: string, parentId: string): MockDriveRawFile {
    const existing = Array.from(this.entries.values()).find(
      (entry) =>
        !entry.trashed &&
        entry.mimeType === FOLDER_MIME &&
        entry.name === name &&
        entry.parents.includes(parentId),
    );
    if (existing) return existing;

    const id = `folder-${++this.idSeq}`;
    const folder: MockDriveRawFile = {
      id,
      name,
      mimeType: FOLDER_MIME,
      parents: [parentId],
      headRevisionId: `rev-${++this.revSeq}`,
      modifiedTime: new Date().toISOString(),
      size: 0,
      trashed: false,
      contentJson: '',
    };
    this.entries.set(id, folder);
    return folder;
  }

  createFile(
    name: string,
    parents: string[],
    mimeType: string,
    contentJson: string,
  ): MockDriveRawFile {
    const id = `file-${++this.idSeq}`;
    const file: MockDriveRawFile = {
      id,
      name,
      mimeType,
      parents,
      headRevisionId: `rev-${++this.revSeq}`,
      modifiedTime: new Date().toISOString(),
      size: contentJson.length,
      trashed: false,
      contentJson,
    };
    this.entries.set(id, file);
    return file;
  }

  updateFile(fileId: string, contentJson: string, mimeType?: string): MockDriveRawFile | null {
    const existing = this.getEntry(fileId);
    if (!existing) return null;
    existing.contentJson = contentJson;
    if (mimeType !== undefined) existing.mimeType = mimeType;
    existing.headRevisionId = `rev-${++this.revSeq}`;
    existing.modifiedTime = new Date().toISOString();
    existing.size = contentJson.length;
    return existing;
  }

  deleteEntry(fileId: string): boolean {
    return this.entries.delete(fileId);
  }

  handleActiveMediaRead(file: MockDriveRawFile): void {
    if (this.pendingPreempt && file.name === ACTIVE_FILE_NAME) {
      this.pendingPreempt.sawMedia = true;
    }
  }

  handleActiveMetaRead(file: MockDriveRawFile): void {
    if (!this.pendingPreempt || file.name !== ACTIVE_FILE_NAME) return;
    if (!this.pendingPreempt.sawMeta) {
      this.pendingPreempt.sawMeta = true;
      return;
    }
    if (this.pendingPreempt.sawMedia) {
      this.applyPreemptMutation(file);
    }
  }

  tryPreemptBeforePatch(file: MockDriveRawFile): boolean {
    if (!this.pendingPreempt || file.name !== ACTIVE_FILE_NAME) return false;
    this.applyPreemptMutation(file);
    return true;
  }

  private applyPreemptMutation(file: MockDriveRawFile): void {
    const hook = this.pendingPreempt;
    this.pendingPreempt = null;
    if (!hook) return;
    const currentSnapshot = JSON.parse(file.contentJson) as DriveActiveSnapshot;
    const mutated = hook.mutator(currentSnapshot) ?? currentSnapshot;
    const nextJson = JSON.stringify(mutated);
    file.contentJson = nextJson;
    file.headRevisionId = `rev-${++this.revSeq}`;
    file.modifiedTime = new Date().toISOString();
    file.size = nextJson.length;
    this.conflict412Count += 1;
  }
}

async function safeFulfill(
  route: Route,
  response: { status: number; contentType?: string; body?: string },
): Promise<void> {
  try {
    await route.fulfill(response);
  } catch {
    // Request may already be aborted by Chromium when context goes offline or page closes.
  }
}

async function safeAbort(route: Route): Promise<void> {
  try {
    await route.abort('internetdisconnected');
  } catch {
    // Ignore abort errors on already-closed requests.
  }
}

function jsonResponse(
  status: number,
  payload: unknown,
): {
  status: number;
  contentType: string;
  body: string;
} {
  return {
    status,
    contentType: 'application/json; charset=UTF-8',
    body: JSON.stringify(payload),
  };
}

async function handleDriveListOrCreate(
  route: Route,
  store: MockDriveStore,
  url: URL,
): Promise<void> {
  const req = route.request();
  const method = req.method().toUpperCase();

  if (method === 'GET') {
    const q = url.searchParams.get('q') ?? '';
    const pageSize = Number(url.searchParams.get('pageSize') ?? '100');
    const files = store.listMatching(q).slice(0, Number.isFinite(pageSize) ? pageSize : 100);
    await safeFulfill(route, jsonResponse(200, { files: files.map(toWireFile) }));
    return;
  }

  if (method === 'POST') {
    const isUpload = url.pathname.startsWith('/upload/drive/v3/');
    if (isUpload) {
      const contentType = req.headers()['content-type'] ?? '';
      const parsed = parseMultipartBody(contentType, req.postData() ?? '');
      if (!parsed) {
        await safeFulfill(
          route,
          jsonResponse(400, { error: { code: 400, message: 'Bad multipart' } }),
        );
        return;
      }
      const created = store.createFile(
        parsed.metadata.name ?? 'untitled.json',
        parsed.metadata.parents ?? ['root'],
        parsed.metadata.mimeType ?? 'application/json',
        parsed.dataJson,
      );
      await safeFulfill(route, jsonResponse(200, toWireFile(created)));
      return;
    }

    const body = JSON.parse(req.postData() ?? '{}') as {
      name?: string;
      mimeType?: string;
      parents?: string[];
    };
    const folder = store.createFolder(body.name ?? 'Enaga', body.parents?.[0] ?? 'root');
    await safeFulfill(route, jsonResponse(200, { id: folder.id, name: folder.name }));
    return;
  }

  await safeFulfill(
    route,
    jsonResponse(405, { error: { code: 405, message: 'Method Not Allowed' } }),
  );
}

async function handleDriveFileById(
  route: Route,
  store: MockDriveStore,
  url: URL,
  fileId: string,
): Promise<void> {
  const req = route.request();
  const method = req.method().toUpperCase();
  const isUpload = url.pathname.startsWith('/upload/drive/v3/');

  if (method === 'GET') {
    const file = store.getEntry(fileId);
    if (!file) {
      await safeFulfill(route, jsonResponse(404, { error: { code: 404, message: 'Not Found' } }));
      return;
    }
    if (url.searchParams.get('alt') === 'media') {
      store.handleActiveMediaRead(file);
      await safeFulfill(route, {
        status: 200,
        contentType: 'application/json; charset=UTF-8',
        body: file.contentJson,
      });
      return;
    }
    store.handleActiveMetaRead(file);
    await safeFulfill(route, jsonResponse(200, toWireFile(file)));
    return;
  }

  if (method === 'PATCH' && isUpload) {
    const file = store.getEntry(fileId);
    if (!file) {
      await safeFulfill(route, jsonResponse(404, { error: { code: 404, message: 'Not Found' } }));
      return;
    }
    if (store.tryPreemptBeforePatch(file)) {
      await safeFulfill(
        route,
        jsonResponse(412, { error: { code: 412, message: 'Precondition Failed' } }),
      );
      return;
    }
    const contentType = req.headers()['content-type'] ?? '';
    const parsed = parseMultipartBody(contentType, req.postData() ?? '');
    if (!parsed) {
      await safeFulfill(
        route,
        jsonResponse(400, { error: { code: 400, message: 'Bad multipart' } }),
      );
      return;
    }
    const updated = store.updateFile(fileId, parsed.dataJson, parsed.metadata.mimeType);
    if (!updated) {
      await safeFulfill(route, jsonResponse(404, { error: { code: 404, message: 'Not Found' } }));
      return;
    }
    await safeFulfill(route, jsonResponse(200, toWireFile(updated)));
    return;
  }

  if (method === 'DELETE') {
    const deleted = store.deleteEntry(fileId);
    await safeFulfill(
      route,
      deleted
        ? { status: 204, body: '' }
        : jsonResponse(404, { error: { code: 404, message: 'Not Found' } }),
    );
    return;
  }

  await safeFulfill(
    route,
    jsonResponse(405, { error: { code: 405, message: 'Method Not Allowed' } }),
  );
}

async function handleDriveRoute(
  route: Route,
  store: MockDriveStore,
  deviceTag?: string,
): Promise<void> {
  if (store.isDeviceOffline(deviceTag)) {
    await safeAbort(route);
    return;
  }
  await sleep(store.latencyMs);
  if (store.isDeviceOffline(deviceTag)) {
    await safeAbort(route);
    return;
  }

  store.driveRequestCount += 1;
  const req = route.request();
  const authHeader = req.headers()['authorization'] ?? '';
  if (authHeader !== `Bearer ${store.currentToken}` || store.consume401FaultIfArmed()) {
    await safeFulfill(route, jsonResponse(401, { error: { code: 401, message: 'Unauthorized' } }));
    return;
  }

  const url = new URL(req.url());
  const match = /^\/(?:upload\/)?drive\/v3\/files(?:\/([^/]+))?$/.exec(url.pathname);
  if (!match) {
    await safeFulfill(route, jsonResponse(404, { error: { code: 404, message: 'Not Found' } }));
    return;
  }

  const rawFileId = match[1];
  if (!rawFileId) {
    await handleDriveListOrCreate(route, store, url);
    return;
  }
  await handleDriveFileById(route, store, url, decodeURIComponent(rawFileId));
}

export async function attachMockDriveRoutes(
  context: BrowserContext,
  store: MockDriveStore,
  options?: { deviceTag?: string | undefined },
): Promise<void> {
  const deviceTag = options?.deviceTag;

  await context.route(AUTH_STATUS_PATTERN, async (route) => {
    if (store.isDeviceOffline(deviceTag)) {
      await safeAbort(route);
      return;
    }
    await sleep(store.latencyMs);
    if (!store.authenticated) {
      await safeFulfill(route, jsonResponse(200, { authenticated: false, user: null }));
      return;
    }
    await safeFulfill(route, jsonResponse(200, { authenticated: true, user: store.user }));
  });

  await context.route(AUTH_REFRESH_PATTERN, async (route) => {
    if (store.isDeviceOffline(deviceTag)) {
      await safeAbort(route);
      return;
    }
    await sleep(store.latencyMs);
    if (!store.authenticated) {
      await safeFulfill(route, jsonResponse(401, { error: 'unauthenticated' }));
      return;
    }
    store.refreshCalls += 1;
    await safeFulfill(
      route,
      jsonResponse(200, {
        accessToken: store.currentToken,
        expiresIn: 3600,
        user: { email: store.user.email },
      }),
    );
  });

  await context.route(AUTH_LOGOUT_PATTERN, async (route) => {
    if (store.isDeviceOffline(deviceTag)) {
      await safeAbort(route);
      return;
    }
    store.logoutCalls += 1;
    await safeFulfill(route, jsonResponse(200, { ok: true }));
  });

  await context.route(DRIVE_API_PATTERN, async (route) => {
    await handleDriveRoute(route, store, deviceTag);
  });
}
