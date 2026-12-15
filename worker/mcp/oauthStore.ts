import type { Env } from '../types';
import type {
  McpCodeRecord,
  McpGrantRecord,
  McpPendingFlow,
  McpRegisteredClient,
  TokenEndpointAuthMethod,
} from './oauthTypes';

export const MAX_REGISTERED_CLIENTS = 256;
export const STALE_CLIENT_TTL_SEC = 90 * 86_400;
export const DCR_WINDOW_MS = 60_000;
export const DCR_MAX_PER_IP = 20;
export const DCR_MAX_GLOBAL = 100;

function storeJson(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

function rowToClient(row: Record<string, SqlStorageValue>): McpRegisteredClient {
  return {
    clientId: String(row.client_id),
    clientName: String(row.client_name),
    redirectUris: JSON.parse(String(row.redirect_uris_json)) as string[],
    tokenEndpointAuthMethod: String(row.token_endpoint_auth_method) as TokenEndpointAuthMethod,
    clientSecretHash: row.client_secret_hash === null ? null : String(row.client_secret_hash),
    grantTypes: JSON.parse(String(row.grant_types_json)) as string[],
    responseTypes: JSON.parse(String(row.response_types_json)) as string[],
    createdAt: Number(row.created_at),
  };
}

function rowToFlow(row: Record<string, SqlStorageValue>): McpPendingFlow {
  return {
    flowId: String(row.flow_id),
    clientId: String(row.client_id),
    clientName: String(row.client_name),
    redirectUri: String(row.redirect_uri),
    state: row.state === null ? null : String(row.state),
    codeChallenge: String(row.code_challenge),
    scope: String(row.scope),
    resource: String(row.resource),
    expiresAt: Number(row.expires_at),
  };
}

function rowToCode(row: Record<string, SqlStorageValue>): McpCodeRecord {
  return {
    codeHash: String(row.code_hash),
    clientId: String(row.client_id),
    redirectUri: String(row.redirect_uri),
    codeChallenge: String(row.code_challenge),
    scope: String(row.scope),
    resource: String(row.resource),
    encryptedCredentials: String(row.encrypted_credentials),
    expiresAt: Number(row.expires_at),
    usedAt: row.used_at === null ? null : Number(row.used_at),
    grantId: row.grant_id === null ? null : String(row.grant_id),
  };
}

function rowToGrant(row: Record<string, SqlStorageValue>): McpGrantRecord {
  return {
    grantId: String(row.grant_id),
    clientId: String(row.client_id),
    userEmail: String(row.user_email),
    scope: String(row.scope),
    resource: String(row.resource),
    encryptedCredentials: String(row.encrypted_credentials),
    createdAt: Number(row.created_at),
    revokedAt: row.revoked_at === null ? null : Number(row.revoked_at),
  };
}

/**
 * SQLite-backed Durable Object storing MCP OAuth 2.1 clients, flows, auth codes, grants, and refresh tokens.
 */
export class McpOAuthStore implements DurableObject {
  private initialized = false;
  private readonly sql: SqlStorage;

  constructor(state: DurableObjectState) {
    this.sql = state.storage.sql;
  }

  private ensureSchema(): void {
    if (this.initialized) return;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS oauth_clients (client_id TEXT PRIMARY KEY, client_name TEXT NOT NULL, redirect_uris_json TEXT NOT NULL, token_endpoint_auth_method TEXT NOT NULL, client_secret_hash TEXT, grant_types_json TEXT NOT NULL, response_types_json TEXT NOT NULL, created_at INTEGER NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS oauth_flows (flow_id TEXT PRIMARY KEY, client_id TEXT NOT NULL, client_name TEXT NOT NULL, redirect_uri TEXT NOT NULL, state TEXT, code_challenge TEXT NOT NULL, scope TEXT NOT NULL, resource TEXT NOT NULL, expires_at INTEGER NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS oauth_codes (code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, redirect_uri TEXT NOT NULL, code_challenge TEXT NOT NULL, scope TEXT NOT NULL, resource TEXT NOT NULL, encrypted_credentials TEXT NOT NULL, expires_at INTEGER NOT NULL, used_at INTEGER, grant_id TEXT);' +
        'CREATE TABLE IF NOT EXISTS oauth_grants (grant_id TEXT PRIMARY KEY, client_id TEXT NOT NULL, user_email TEXT NOT NULL, scope TEXT NOT NULL, resource TEXT NOT NULL, encrypted_credentials TEXT NOT NULL, created_at INTEGER NOT NULL, revoked_at INTEGER);' +
        'CREATE TABLE IF NOT EXISTS oauth_refresh_tokens (token_hash TEXT PRIMARY KEY, grant_id TEXT NOT NULL, expires_at INTEGER NOT NULL, rotated_at INTEGER);' +
        'CREATE TABLE IF NOT EXISTS oauth_rate_limits (bucket TEXT PRIMARY KEY, count INTEGER NOT NULL, window_start INTEGER NOT NULL);',
    );
    this.initialized = true;
  }

  async fetch(request: Request): Promise<Response> {
    this.ensureSchema();
    const url = new URL(request.url);
    const method = request.method.toUpperCase();

    if (url.pathname === '/clients' && method === 'GET') {
      return this.handleGetClient(url);
    }
    if (url.pathname === '/clients' && method === 'POST') {
      return this.handlePutClient(await request.json());
    }
    if (url.pathname === '/flows' && method === 'POST') {
      return this.handlePutFlow(await request.json());
    }
    if (url.pathname === '/flows/consume' && method === 'POST') {
      return this.handleConsumeFlow(await request.json());
    }
    if (url.pathname === '/codes' && method === 'POST') {
      return this.handlePutCode(await request.json());
    }
    if (url.pathname === '/codes/consume' && method === 'POST') {
      return this.handleConsumeCode(await request.json());
    }
    if (url.pathname === '/grants' && method === 'POST') {
      return this.handleCreateGrant(await request.json());
    }
    if (url.pathname === '/grants/active' && method === 'GET') {
      return this.handleCheckGrantActive(url);
    }
    if (url.pathname === '/grants/lookup' && method === 'POST') {
      return this.handleLookupGrant(await request.json());
    }
    if (url.pathname === '/grants/revoke' && method === 'POST') {
      return this.handleRevokeGrant(await request.json());
    }
    if (url.pathname === '/refresh/rotate' && method === 'POST') {
      return this.handleRotateRefresh(await request.json());
    }
    return storeJson({ error: 'not_found' }, 404);
  }

  private handleGetClient(url: URL): Response {
    const clientId = url.searchParams.get('id') ?? '';
    const rows = this.sql
      .exec('SELECT * FROM oauth_clients WHERE client_id = ?', clientId)
      .toArray();
    if (rows.length === 0 || !rows[0]) {
      return storeJson({ client: null });
    }
    return storeJson({ client: rowToClient(rows[0]) });
  }

  private getRateLimitCount(bucket: string, now: number): number | null {
    const rows = this.sql
      .exec('SELECT count, window_start FROM oauth_rate_limits WHERE bucket = ?', bucket)
      .toArray();
    if (!rows[0] || now - Number(rows[0].window_start) >= DCR_WINDOW_MS) {
      return null;
    }
    return Number(rows[0].count);
  }

  private incrementRateLimit(bucket: string, now: number): void {
    if (this.getRateLimitCount(bucket, now) !== null) {
      this.sql.exec('UPDATE oauth_rate_limits SET count = count + 1 WHERE bucket = ?', bucket);
      return;
    }
    this.sql.exec(
      'INSERT OR REPLACE INTO oauth_rate_limits (bucket, count, window_start) VALUES (?, 1, ?)',
      bucket,
      now,
    );
  }

  private pruneExpiredArtifacts(now: number): void {
    this.sql.exec('DELETE FROM oauth_codes WHERE expires_at <= ? AND used_at IS NULL', now);
    this.sql.exec('DELETE FROM oauth_refresh_tokens WHERE expires_at <= ?', now);
  }

  private resolveTargetGrantId(grantId?: string, refreshTokenHash?: string): string | null {
    if (grantId) {
      return grantId;
    }
    if (refreshTokenHash) {
      const rows = this.sql
        .exec('SELECT grant_id FROM oauth_refresh_tokens WHERE token_hash = ?', refreshTokenHash)
        .toArray();
      if (rows[0]?.grant_id) {
        return String(rows[0].grant_id);
      }
    }
    return null;
  }

  private handlePutClient(raw: unknown): Response {
    const {
      clientIp,
      now: rawNow,
      ...c
    } = raw as McpRegisteredClient & {
      clientIp?: string;
      now?: number;
    };
    const now = typeof rawNow === 'number' ? rawNow : Date.now();
    const ip =
      typeof clientIp === 'string' && clientIp.trim().length > 0 ? clientIp.trim() : 'unknown';
    const ipBucket = `ip:${ip}`;

    this.sql.exec('DELETE FROM oauth_rate_limits WHERE window_start <= ?', now - DCR_WINDOW_MS);
    if (
      (this.getRateLimitCount(ipBucket, now) ?? 0) >= DCR_MAX_PER_IP ||
      (this.getRateLimitCount('global', now) ?? 0) >= DCR_MAX_GLOBAL
    ) {
      return storeJson({ ok: false, error: 'rate_limited' }, 429);
    }
    this.incrementRateLimit(ipBucket, now);
    this.incrementRateLimit('global', now);

    const existing = this.sql
      .exec('SELECT 1 FROM oauth_clients WHERE client_id = ?', c.clientId)
      .toArray();
    if (existing.length === 0) {
      const staleCutoff = Math.floor(now / 1000) - STALE_CLIENT_TTL_SEC;
      this.sql.exec(
        'DELETE FROM oauth_clients WHERE created_at < ? AND NOT EXISTS (SELECT 1 FROM oauth_grants g WHERE g.client_id = oauth_clients.client_id AND g.revoked_at IS NULL)',
        staleCutoff,
      );
      const countRows = this.sql.exec('SELECT COUNT(*) AS cnt FROM oauth_clients').toArray();
      if (Number(countRows[0]?.cnt ?? 0) >= MAX_REGISTERED_CLIENTS) {
        return storeJson({ ok: false, error: 'client_limit_reached' }, 429);
      }
    }

    this.sql.exec(
      'INSERT OR REPLACE INTO oauth_clients (client_id, client_name, redirect_uris_json, token_endpoint_auth_method, client_secret_hash, grant_types_json, response_types_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      c.clientId,
      c.clientName,
      JSON.stringify(c.redirectUris),
      c.tokenEndpointAuthMethod,
      c.clientSecretHash,
      JSON.stringify(c.grantTypes),
      JSON.stringify(c.responseTypes),
      c.createdAt,
    );
    return storeJson({ ok: true, client: c }, 201);
  }

  private handlePutFlow(raw: unknown): Response {
    const f = raw as McpPendingFlow & { now?: number };
    const now = typeof f.now === 'number' ? f.now : Date.now();
    this.sql.exec('DELETE FROM oauth_flows WHERE expires_at <= ?', now);
    this.sql.exec(
      'INSERT OR REPLACE INTO oauth_flows (flow_id, client_id, client_name, redirect_uri, state, code_challenge, scope, resource, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      f.flowId,
      f.clientId,
      f.clientName,
      f.redirectUri,
      f.state,
      f.codeChallenge,
      f.scope,
      f.resource,
      f.expiresAt,
    );
    return storeJson({ ok: true });
  }

  private handleConsumeFlow(raw: unknown): Response {
    const { flowId, now } = raw as { flowId: string; now: number };
    this.sql.exec('DELETE FROM oauth_flows WHERE expires_at <= ?', now);
    const rows = this.sql.exec('SELECT * FROM oauth_flows WHERE flow_id = ?', flowId).toArray();
    if (rows.length === 0 || !rows[0]) {
      return storeJson({ flow: null });
    }
    this.sql.exec('DELETE FROM oauth_flows WHERE flow_id = ?', flowId);
    return storeJson({ flow: rowToFlow(rows[0]) });
  }

  private handlePutCode(raw: unknown): Response {
    const c = raw as McpCodeRecord & { now?: number };
    const now = typeof c.now === 'number' ? c.now : Date.now();
    this.pruneExpiredArtifacts(now);
    this.sql.exec(
      'INSERT INTO oauth_codes (code_hash, client_id, redirect_uri, code_challenge, scope, resource, encrypted_credentials, expires_at, used_at, grant_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL)',
      c.codeHash,
      c.clientId,
      c.redirectUri,
      c.codeChallenge,
      c.scope,
      c.resource,
      c.encryptedCredentials,
      c.expiresAt,
    );
    return storeJson({ ok: true });
  }

  private handleConsumeCode(raw: unknown): Response {
    const { codeHash, now } = raw as { codeHash: string; now: number };
    const rows = this.sql.exec('SELECT * FROM oauth_codes WHERE code_hash = ?', codeHash).toArray();
    if (rows.length === 0 || !rows[0]) {
      return storeJson({ ok: false, error: 'invalid_grant' });
    }
    const code = rowToCode(rows[0]);
    if (code.usedAt !== null) {
      if (code.grantId) {
        this.sql.exec(
          'UPDATE oauth_grants SET revoked_at = COALESCE(revoked_at, ?) WHERE grant_id = ?',
          now,
          code.grantId,
        );
      }
      return storeJson({ ok: false, error: 'code_replayed' });
    }
    if (code.expiresAt <= now) {
      return storeJson({ ok: false, error: 'code_expired' });
    }
    this.sql.exec('UPDATE oauth_codes SET used_at = ? WHERE code_hash = ?', now, codeHash);
    return storeJson({ ok: true, code: { ...code, usedAt: now } });
  }

  private handleCreateGrant(raw: unknown): Response {
    const body = raw as {
      grant: McpGrantRecord;
      refreshTokenHash: string;
      refreshExpiresAt: number;
      codeHash?: string;
      now?: number;
    };
    const g = body.grant;
    const now = typeof body.now === 'number' ? body.now : Date.now();
    this.pruneExpiredArtifacts(now);
    this.sql.exec(
      'INSERT INTO oauth_grants (grant_id, client_id, user_email, scope, resource, encrypted_credentials, created_at, revoked_at) VALUES (?, ?, ?, ?, ?, ?, ?, NULL)',
      g.grantId,
      g.clientId,
      g.userEmail,
      g.scope,
      g.resource,
      g.encryptedCredentials,
      g.createdAt,
    );
    this.sql.exec(
      'INSERT INTO oauth_refresh_tokens (token_hash, grant_id, expires_at, rotated_at) VALUES (?, ?, ?, NULL)',
      body.refreshTokenHash,
      g.grantId,
      body.refreshExpiresAt,
    );
    if (body.codeHash) {
      this.sql.exec(
        'UPDATE oauth_codes SET grant_id = ? WHERE code_hash = ?',
        g.grantId,
        body.codeHash,
      );
    }
    return storeJson({ ok: true });
  }

  private handleCheckGrantActive(url: URL): Response {
    const grantId = url.searchParams.get('id') ?? '';
    const rows = this.sql
      .exec('SELECT revoked_at FROM oauth_grants WHERE grant_id = ?', grantId)
      .toArray();
    const active = rows.length > 0 && rows[0]?.revoked_at === null;
    return storeJson({ active });
  }

  private handleLookupGrant(raw: unknown): Response {
    const { grantId, refreshTokenHash } = raw as {
      grantId?: string;
      refreshTokenHash?: string;
    };
    const targetGrantId = this.resolveTargetGrantId(grantId, refreshTokenHash);
    if (!targetGrantId) {
      return storeJson({ grantId: null, clientId: null });
    }
    const rows = this.sql
      .exec('SELECT grant_id, client_id FROM oauth_grants WHERE grant_id = ?', targetGrantId)
      .toArray();
    if (rows.length === 0 || !rows[0]) {
      return storeJson({ grantId: null, clientId: null });
    }
    return storeJson({
      grantId: String(rows[0].grant_id),
      clientId: String(rows[0].client_id),
    });
  }

  private handleRevokeGrant(raw: unknown): Response {
    const { grantId, refreshTokenHash, now } = raw as {
      grantId?: string;
      refreshTokenHash?: string;
      now: number;
    };
    const targetGrantId = this.resolveTargetGrantId(grantId, refreshTokenHash);
    if (targetGrantId) {
      this.sql.exec(
        'UPDATE oauth_grants SET revoked_at = COALESCE(revoked_at, ?) WHERE grant_id = ?',
        now,
        targetGrantId,
      );
    }
    return storeJson({ ok: true });
  }

  private handleRotateRefresh(raw: unknown): Response {
    const body = raw as {
      tokenHash: string;
      clientId: string;
      newTokenHash: string;
      newExpiresAt: number;
      now: number;
    };
    const tokenRows = this.sql
      .exec('SELECT * FROM oauth_refresh_tokens WHERE token_hash = ?', body.tokenHash)
      .toArray();
    if (tokenRows.length === 0 || !tokenRows[0]) {
      return storeJson({ ok: false, error: 'invalid_grant' });
    }
    const tokenRow = tokenRows[0];
    const grantId = String(tokenRow.grant_id);
    const grantRows = this.sql
      .exec('SELECT * FROM oauth_grants WHERE grant_id = ?', grantId)
      .toArray();
    if (grantRows.length === 0 || !grantRows[0]) {
      return storeJson({ ok: false, error: 'invalid_grant' });
    }
    const grant = rowToGrant(grantRows[0]);
    if (tokenRow.rotated_at !== null || grant.revokedAt !== null) {
      this.sql.exec(
        'UPDATE oauth_grants SET revoked_at = COALESCE(revoked_at, ?) WHERE grant_id = ?',
        body.now,
        grantId,
      );
      return storeJson({ ok: false, error: 'invalid_grant' });
    }
    if (grant.clientId !== body.clientId) {
      return storeJson({ ok: false, error: 'invalid_grant' });
    }
    if (Number(tokenRow.expires_at) <= body.now) {
      return storeJson({ ok: false, error: 'refresh_expired' });
    }
    this.sql.exec(
      'UPDATE oauth_refresh_tokens SET rotated_at = ? WHERE token_hash = ?',
      body.now,
      body.tokenHash,
    );
    this.sql.exec(
      'INSERT INTO oauth_refresh_tokens (token_hash, grant_id, expires_at, rotated_at) VALUES (?, ?, ?, NULL)',
      body.newTokenHash,
      grantId,
      body.newExpiresAt,
    );
    return storeJson({ ok: true, grant });
  }
}

export async function callOAuthStoreWithStatus<T>(
  env: Env,
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<{ status: number; ok: boolean; data: T }> {
  if (!env.MCP_OAUTH_STORE) throw new Error('MCP_OAUTH_STORE binding is not configured');
  const stub = env.MCP_OAUTH_STORE.get(env.MCP_OAUTH_STORE.idFromName('global'));
  const init: RequestInit =
    body !== undefined
      ? {
          method,
          headers: { 'content-type': 'application/json; charset=utf-8' },
          body: JSON.stringify(body),
        }
      : { method };
  const res = (await stub.fetch(
    `https://mcp-oauth-store.internal${path}`,
    init as never,
  )) as unknown as Response;
  return { status: res.status, ok: res.ok, data: (await res.json()) as T };
}

export async function callOAuthStore<T>(
  env: Env,
  path: string,
  method: 'GET' | 'POST',
  body?: unknown,
): Promise<T> {
  const result = await callOAuthStoreWithStatus<T>(env, path, method, body);
  if (!result.ok) {
    throw new Error(`McpOAuthStore ${method} ${path} failed with ${result.status}`);
  }
  return result.data;
}
