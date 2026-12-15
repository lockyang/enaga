import type { DriveActiveSnapshot, DriveArchiveFile } from '../core/types';
import type { BackupFileInfo, DriveClient, DriveFileMeta, DriveJsonReadResult } from './syncTypes';

const FOLDER_MIME = 'application/vnd.google-apps.folder';
const APP_FOLDER = 'Enaga';
const BACKUPS_FOLDER = 'backups';
const ACTIVE_FILE = 'state-active.json';
const FILE_FIELDS = 'id,name,headRevisionId,modifiedTime,size';

export class DriveHttpError extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'DriveHttpError';
    this.status = status;
  }
}

export interface GoogleDriveClientOptions {
  apiBaseUrl?: string | undefined;
  uploadBaseUrl?: string | undefined;
}

interface RawDriveFile {
  id: string;
  name: string;
  headRevisionId?: string | null | undefined;
  modifiedTime?: string | null | undefined;
  size?: string | number | undefined;
}

function toMeta(raw: RawDriveFile): DriveFileMeta {
  const size = raw.size !== undefined ? Number(raw.size) : undefined;
  return {
    id: raw.id,
    name: raw.name,
    headRevisionId: raw.headRevisionId ?? null,
    modifiedTime: raw.modifiedTime ?? null,
    ...(size !== undefined && Number.isFinite(size) ? { size } : {}),
  };
}

function esc(value: string): string {
  return value.replaceAll('\\', '\\\\').replaceAll("'", "\\'");
}

function mapBackups(
  files: Array<{ id: string; name: string; modifiedTime?: string | null | undefined }>,
): BackupFileInfo[] {
  const backups: BackupFileInfo[] = [];
  for (const file of files) {
    const match = /^backup-(\d{4}-\d{2}-\d{2})\.json$/.exec(file.name);
    if (match?.[1]) {
      backups.push({
        id: file.id,
        name: file.name,
        date: match[1],
        modifiedTime: file.modifiedTime ?? null,
      });
    }
  }
  return backups.sort((a, b) =>
    b.date !== a.date ? b.date.localeCompare(a.date) : b.name.localeCompare(a.name),
  );
}

async function throwHttpError(res: Response): Promise<never> {
  const text = await res.text().catch(() => '');
  throw new DriveHttpError(
    res.status,
    text.length > 0 ? `Drive API ${res.status}: ${text}` : `Drive API ${res.status}`,
  );
}

function buildMultipart(
  metadata: Record<string, unknown>,
  data: unknown,
): { contentType: string; body: string } {
  const b = `enaga_${crypto.randomUUID().replaceAll('-', '')}`;
  const hdr = 'Content-Type: application/json; charset=UTF-8';
  const body = `--${b}\r\n${hdr}\r\n\r\n${JSON.stringify(metadata)}\r\n--${b}\r\n${hdr}\r\n\r\n${JSON.stringify(data)}\r\n--${b}--\r\n`;
  return { contentType: `multipart/related; boundary=${b}`, body };
}

export class GoogleDriveClient implements DriveClient {
  private readonly getAccessToken: () => Promise<string | null>;
  private readonly fetchImpl: typeof fetch;
  private readonly apiBaseUrl: string;
  private readonly uploadBaseUrl: string;

  constructor(
    getAccessToken: () => Promise<string | null>,
    fetchImpl?: typeof fetch,
    options: GoogleDriveClientOptions = {},
  ) {
    this.getAccessToken = getAccessToken;
    this.fetchImpl = fetchImpl
      ? (input, init) => fetchImpl(input, init)
      : (input, init) => globalThis.fetch(input, init);
    this.apiBaseUrl = (options.apiBaseUrl ?? 'https://www.googleapis.com/drive/v3').replace(
      /\/+$/,
      '',
    );
    this.uploadBaseUrl = (
      options.uploadBaseUrl ?? 'https://www.googleapis.com/upload/drive/v3'
    ).replace(/\/+$/, '');
  }

  ensureAppFolder(): Promise<string> {
    return this.ensureFolder(APP_FOLDER, 'root');
  }

  async getActiveFileMeta(folderId: string): Promise<DriveFileMeta | null> {
    const file = await this.findByName(folderId, ACTIVE_FILE);
    return file ? toMeta(file) : null;
  }

  async readActiveSnapshot(fileId: string): Promise<DriveJsonReadResult<DriveActiveSnapshot>> {
    const [meta, data] = await Promise.all([
      this.getFileMeta(fileId),
      this.readJsonMedia<DriveActiveSnapshot>(fileId),
    ]);
    return { meta, data };
  }

  createActiveSnapshot(folderId: string, snapshot: DriveActiveSnapshot): Promise<DriveFileMeta> {
    return this.uploadJson(
      null,
      { name: ACTIVE_FILE, parents: [folderId], mimeType: 'application/json' },
      snapshot,
    );
  }

  async updateActiveSnapshot(
    fileId: string,
    snapshot: DriveActiveSnapshot,
    expectedRevisionId: string | null,
  ): Promise<DriveFileMeta> {
    if (expectedRevisionId !== null) {
      const currentMeta = await this.getFileMeta(fileId);
      if (currentMeta.headRevisionId !== expectedRevisionId) {
        throw new DriveHttpError(
          412,
          `Drive revision mismatch: expected ${expectedRevisionId}, got ${currentMeta.headRevisionId ?? 'null'}`,
        );
      }
    }
    return this.uploadJson(fileId, { mimeType: 'application/json' }, snapshot);
  }

  async readArchiveFile(
    folderId: string,
    year: number,
  ): Promise<DriveJsonReadResult<DriveArchiveFile> | null> {
    const found = await this.findByName(folderId, `archive-${year}.json`);
    if (!found) return null;
    return { meta: toMeta(found), data: await this.readJsonMedia<DriveArchiveFile>(found.id) };
  }

  writeArchiveFile(
    folderId: string,
    year: number,
    archive: DriveArchiveFile,
    existingFileId?: string | null | undefined,
  ): Promise<DriveFileMeta> {
    return this.upsertJsonInFolder(folderId, `archive-${year}.json`, archive, existingFileId);
  }

  async listBackups(folderId: string): Promise<BackupFileInfo[]> {
    const backupsFolder = await this.findByName(folderId, BACKUPS_FOLDER, FOLDER_MIME);
    if (!backupsFolder) return [];
    const files = await this.listFiles(`'${esc(backupsFolder.id)}' in parents and trashed = false`);
    return mapBackups(files);
  }

  readBackupSnapshot(fileId: string): Promise<DriveActiveSnapshot> {
    return this.readJsonMedia<DriveActiveSnapshot>(fileId);
  }

  async createBackupSnapshot(
    folderId: string,
    dateStr: string,
    snapshot: DriveActiveSnapshot,
  ): Promise<BackupFileInfo> {
    const backupsFolderId = await this.ensureFolder(BACKUPS_FOLDER, folderId);
    const meta = await this.upsertJsonInFolder(backupsFolderId, `backup-${dateStr}.json`, snapshot);
    return { id: meta.id, name: meta.name, date: dateStr, modifiedTime: meta.modifiedTime };
  }

  async deleteFile(fileId: string): Promise<void> {
    const res = await this.authorizedFetch(
      `${this.apiBaseUrl}/files/${encodeURIComponent(fileId)}`,
      { method: 'DELETE' },
    );
    if (res.status !== 404 && !res.ok) await throwHttpError(res);
  }

  private async ensureFolder(name: string, parentId: string): Promise<string> {
    const existing = await this.findByName(parentId, name, FOLDER_MIME);
    if (existing) return existing.id;
    const created = await this.requestJson<RawDriveFile>(
      `${this.apiBaseUrl}/files?fields=id,name`,
      {
        method: 'POST',
        headers: { 'content-type': 'application/json; charset=UTF-8' },
        body: JSON.stringify({ name, mimeType: FOLDER_MIME, parents: [parentId] }),
      },
    );
    return created.id;
  }

  private async upsertJsonInFolder(
    folderId: string,
    fileName: string,
    data: unknown,
    existingFileId?: string | null,
  ): Promise<DriveFileMeta> {
    const targetId = existingFileId ?? (await this.findByName(folderId, fileName))?.id ?? null;
    return targetId !== null
      ? this.uploadJson(targetId, { mimeType: 'application/json' }, data)
      : this.uploadJson(
          null,
          { name: fileName, parents: [folderId], mimeType: 'application/json' },
          data,
        );
  }

  private async findByName(
    parentId: string,
    name: string,
    mimeType?: string,
  ): Promise<RawDriveFile | null> {
    const mimeFilter = mimeType ? ` and mimeType = '${mimeType}'` : '';
    const q = `name = '${esc(name)}'${mimeFilter} and '${esc(parentId)}' in parents and trashed = false`;
    return (await this.listFiles(q, 1))[0] ?? null;
  }

  private async listFiles(query: string, pageSize = 100): Promise<RawDriveFile[]> {
    const params = new URLSearchParams({
      q: query,
      spaces: 'drive',
      fields: `files(${FILE_FIELDS})`,
      pageSize: String(pageSize),
    });
    const result = await this.requestJson<{ files?: RawDriveFile[] | undefined }>(
      `${this.apiBaseUrl}/files?${params.toString()}`,
      { method: 'GET' },
    );
    return result.files ?? [];
  }

  private async getFileMeta(fileId: string): Promise<DriveFileMeta> {
    const url = `${this.apiBaseUrl}/files/${encodeURIComponent(fileId)}?fields=${encodeURIComponent(FILE_FIELDS)}`;
    return toMeta(await this.requestJson<RawDriveFile>(url, { method: 'GET' }));
  }

  private readJsonMedia<T>(fileId: string): Promise<T> {
    return this.requestJson<T>(`${this.apiBaseUrl}/files/${encodeURIComponent(fileId)}?alt=media`, {
      method: 'GET',
    });
  }

  private async uploadJson(
    fileId: string | null,
    metadata: Record<string, unknown>,
    data: unknown,
  ): Promise<DriveFileMeta> {
    const { contentType, body } = buildMultipart(metadata, data);
    const qs = `uploadType=multipart&fields=${encodeURIComponent(FILE_FIELDS)}`;
    const url =
      fileId === null
        ? `${this.uploadBaseUrl}/files?${qs}`
        : `${this.uploadBaseUrl}/files/${encodeURIComponent(fileId)}?${qs}`;
    const raw = await this.requestJson<RawDriveFile>(url, {
      method: fileId === null ? 'POST' : 'PATCH',
      headers: { 'content-type': contentType },
      body,
    });
    return toMeta(raw);
  }

  private async requestJson<T>(url: string, init: RequestInit): Promise<T> {
    const res = await this.authorizedFetch(url, init);
    if (!res.ok) await throwHttpError(res);
    return (await res.json()) as T;
  }

  private async authorizedFetch(url: string, init: RequestInit): Promise<Response> {
    const token = await this.getAccessToken();
    if (!token) throw new DriveHttpError(401, 'No Google Drive access token available');
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    return this.fetchImpl(url, { ...init, headers });
  }
}

interface StoredFile {
  id: string;
  name: string;
  parentId: string;
  headRevisionId: string;
  modifiedTime: string;
  json: string;
}

export class InMemoryDriveStore {
  public readonly folders = new Map<string, { id: string; name: string; parentId: string }>();
  public readonly files = new Map<string, StoredFile>();
  public readonly opCounts: Record<string, number> = {};
  private readonly faults: Array<{ op: string; status: number; remaining: number }> = [];
  private idSeq = 0;
  private revSeq = 0;
  private readonly nowFn: () => number;

  constructor(nowFn: () => number = () => Date.now()) {
    this.nowFn = nowFn;
  }

  injectFault(op: string, status: number, count = 1): void {
    this.faults.push({ op, status, remaining: count });
  }

  resetOpCounts(): void {
    for (const key of Object.keys(this.opCounts)) delete this.opCounts[key];
  }

  recordOp(op: string): void {
    this.opCounts[op] = (this.opCounts[op] ?? 0) + 1;
    const idx = this.faults.findIndex((f) => f.remaining > 0 && (f.op === op || f.op === '*'));
    const fault = idx >= 0 ? this.faults[idx] : undefined;
    if (!fault) return;
    if (--fault.remaining <= 0) this.faults.splice(idx, 1);
    throw new DriveHttpError(fault.status, `Injected ${fault.status} error on ${op}`);
  }

  ensureFolder(name: string, parentId: string): string {
    for (const folder of this.folders.values()) {
      if (folder.name === name && folder.parentId === parentId) return folder.id;
    }
    const id = `folder-${++this.idSeq}`;
    this.folders.set(id, { id, name, parentId });
    return id;
  }

  findFile(parentId: string, name: string): StoredFile | null {
    for (const file of this.files.values()) {
      if (file.parentId === parentId && file.name === name) return file;
    }
    return null;
  }

  requireFile(fileId: string): StoredFile {
    const file = this.files.get(fileId);
    if (!file) throw new DriveHttpError(404, `Drive file not found: ${fileId}`);
    return file;
  }

  saveFile(
    parentId: string,
    name: string,
    data: unknown,
    existing?: StoredFile | null,
  ): DriveFileMeta {
    const file: StoredFile = existing ?? {
      id: `file-${++this.idSeq}`,
      name,
      parentId,
      headRevisionId: '',
      modifiedTime: '',
      json: '',
    };
    file.headRevisionId = `rev-${++this.revSeq}`;
    file.modifiedTime = new Date(this.nowFn()).toISOString();
    file.json = JSON.stringify(data);
    this.files.set(file.id, file);
    return toMeta({ ...file, size: file.json.length });
  }
}

export class InMemoryDriveClient implements DriveClient {
  public readonly store: InMemoryDriveStore;

  constructor(store: InMemoryDriveStore = new InMemoryDriveStore()) {
    this.store = store;
  }

  injectFault(op: string, status: number, count = 1): void {
    this.store.injectFault(op, status, count);
  }

  async ensureAppFolder(): Promise<string> {
    this.store.recordOp('ensureAppFolder');
    return this.store.ensureFolder(APP_FOLDER, 'root');
  }

  async getActiveFileMeta(folderId: string): Promise<DriveFileMeta | null> {
    this.store.recordOp('getActiveFileMeta');
    const file = this.store.findFile(folderId, ACTIVE_FILE);
    return file ? toMeta(file) : null;
  }

  async readActiveSnapshot(fileId: string): Promise<DriveJsonReadResult<DriveActiveSnapshot>> {
    this.store.recordOp('readActiveSnapshot');
    const file = this.store.requireFile(fileId);
    return { meta: toMeta(file), data: JSON.parse(file.json) as DriveActiveSnapshot };
  }

  async createActiveSnapshot(
    folderId: string,
    snapshot: DriveActiveSnapshot,
  ): Promise<DriveFileMeta> {
    this.store.recordOp('createActiveSnapshot');
    return this.store.saveFile(folderId, ACTIVE_FILE, snapshot);
  }

  async updateActiveSnapshot(
    fileId: string,
    snapshot: DriveActiveSnapshot,
    expectedRevisionId: string | null,
  ): Promise<DriveFileMeta> {
    this.store.recordOp('updateActiveSnapshot');
    const file = this.store.requireFile(fileId);
    if (expectedRevisionId !== null && file.headRevisionId !== expectedRevisionId) {
      throw new DriveHttpError(
        412,
        `Revision mismatch: expected ${expectedRevisionId}, got ${file.headRevisionId}`,
      );
    }
    return this.store.saveFile(file.parentId, file.name, snapshot, file);
  }

  async readArchiveFile(
    folderId: string,
    year: number,
  ): Promise<DriveJsonReadResult<DriveArchiveFile> | null> {
    this.store.recordOp('readArchiveFile');
    const file = this.store.findFile(folderId, `archive-${year}.json`);
    return file ? { meta: toMeta(file), data: JSON.parse(file.json) as DriveArchiveFile } : null;
  }

  async writeArchiveFile(
    folderId: string,
    year: number,
    archive: DriveArchiveFile,
    existingFileId?: string | null | undefined,
  ): Promise<DriveFileMeta> {
    this.store.recordOp('writeArchiveFile');
    const fileName = `archive-${year}.json`;
    const existing =
      existingFileId != null
        ? this.store.requireFile(existingFileId)
        : this.store.findFile(folderId, fileName);
    return this.store.saveFile(folderId, fileName, archive, existing);
  }

  async listBackups(folderId: string): Promise<BackupFileInfo[]> {
    this.store.recordOp('listBackups');
    const folder = Array.from(this.store.folders.values()).find(
      (f) => f.name === BACKUPS_FOLDER && f.parentId === folderId,
    );
    if (!folder) return [];
    return mapBackups(
      Array.from(this.store.files.values()).filter((f) => f.parentId === folder.id),
    );
  }

  async readBackupSnapshot(fileId: string): Promise<DriveActiveSnapshot> {
    this.store.recordOp('readBackupSnapshot');
    return JSON.parse(this.store.requireFile(fileId).json) as DriveActiveSnapshot;
  }

  async createBackupSnapshot(
    folderId: string,
    dateStr: string,
    snapshot: DriveActiveSnapshot,
  ): Promise<BackupFileInfo> {
    this.store.recordOp('createBackupSnapshot');
    const backupsId = this.store.ensureFolder(BACKUPS_FOLDER, folderId);
    const fileName = `backup-${dateStr}.json`;
    const meta = this.store.saveFile(
      backupsId,
      fileName,
      snapshot,
      this.store.findFile(backupsId, fileName),
    );
    return { id: meta.id, name: meta.name, date: dateStr, modifiedTime: meta.modifiedTime };
  }

  async deleteFile(fileId: string): Promise<void> {
    this.store.recordOp('deleteFile');
    this.store.files.delete(fileId);
  }
}
