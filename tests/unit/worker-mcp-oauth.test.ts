import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { handleAuthRequest } from '../../worker/auth';
import { computePkceChallenge, parseCookies } from '../../worker/crypto';
import worker, { McpOAuthStore } from '../../worker/index';
import { handleMcpRequest } from '../../worker/mcp/handler';
import { handleMcpOAuthRequest } from '../../worker/mcp/oauthRouter';
import { MCP_CONSENT_COOKIE } from '../../worker/mcp/oauthTypes';
import type { Env } from '../../worker/types';

const TEST_SECRET = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, idx) => (idx * 9 + 5) % 256)),
);

function createOAuthStoreNamespace(): {
  namespace: DurableObjectNamespace;
  db: DatabaseSync;
} {
  const db = new DatabaseSync(':memory:');
  const sqlMock: SqlStorage = {
    exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: unknown[]) {
      const trimmed = query.trim();
      const sqlParams = bindings as SQLInputValue[];
      if (/^SELECT\b/i.test(trimmed)) {
        const rows = db.prepare(trimmed).all(...sqlParams) as T[];
        let idx = 0;
        return {
          toArray: () => rows,
          one: () => {
            if (rows.length === 0) throw new Error('Expected 1 row');
            return rows[0] as T;
          },
          next: () =>
            idx < rows.length
              ? { done: false as const, value: rows[idx++] as T }
              : { done: true as const },
          raw: () => [][Symbol.iterator](),
          columnNames: [],
          rowsRead: rows.length,
          rowsWritten: 0,
          [Symbol.iterator]: () => rows[Symbol.iterator](),
        } as unknown as SqlStorageCursor<T>;
      }
      if (sqlParams.length === 0) {
        db.exec(trimmed);
      } else {
        db.prepare(trimmed).run(...sqlParams);
      }
      return {
        toArray: () => [] as T[],
        one: () => {
          throw new Error('No rows');
        },
        next: () => ({ done: true as const }),
        raw: () => [][Symbol.iterator](),
        columnNames: [],
        rowsRead: 0,
        rowsWritten: 1,
        [Symbol.iterator]: () => [][Symbol.iterator](),
      } as unknown as SqlStorageCursor<T>;
    },
    databaseSize: 0,
    Cursor: Object as unknown as SqlStorage['Cursor'],
    Statement: Object as unknown as SqlStorage['Statement'],
  };

  const stateMock = {
    storage: { sql: sqlMock },
  } as unknown as DurableObjectState;
  const store = new McpOAuthStore(stateMock);

  const namespace = {
    idFromName: (name: string) => ({ toString: () => name, name, equals: () => false }),
    get: () =>
      ({
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          store.fetch(input instanceof Request ? input : new Request(input, init)),
      }) as unknown as DurableObjectStub,
  } as unknown as DurableObjectNamespace;

  return { namespace, db };
}

function createEnv(): Env {
  const { namespace } = createOAuthStoreNamespace();
  return {
    ASSETS: {
      fetch: vi.fn(async () => new Response('asset')),
      connect: vi.fn() as unknown as Fetcher['connect'],
    },
    GOOGLE_CLIENT_ID: 'google-client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'google-client-secret',
    COOKIE_ENCRYPTION_KEY: TEST_SECRET,
    MCP_OAUTH_STORE: namespace,
  };
}

function extractCookieHeader(res: Response): string {
  const getSetCookie = (res.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie;
  const list = typeof getSetCookie === 'function' ? getSetCookie.call(res.headers) : [];
  return list.map((c) => c.split(';')[0] ?? '').join('; ');
}

function extractInputValue(html: string, name: string): string {
  const regex = new RegExp(`name="${name}" value="([^"]+)"`);
  const match = regex.exec(html);
  if (!match?.[1]) throw new Error(`Missing form input ${name}`);
  return match[1];
}

async function completeFullAuthFlow(
  env: Env,
  options: {
    scope?: string;
    authMethod?: 'none' | 'client_secret_post';
  } = {},
) {
  const redirectUri = 'http://127.0.0.1:4321/callback';
  const regRes = await handleMcpOAuthRequest(
    new Request('https://enaga.example.com/oauth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Test Agent',
        redirect_uris: [redirectUri],
        token_endpoint_auth_method: options.authMethod ?? 'none',
      }),
    }),
    env,
  );
  expect(regRes.status).toBe(201);
  const client = (await regRes.json()) as { client_id: string; client_secret?: string };

  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = await computePkceChallenge(verifier);
  const authUrl = new URL('https://enaga.example.com/oauth/authorize');
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', client.client_id);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  authUrl.searchParams.set('state', 'client-state-123');
  authUrl.searchParams.set('resource', 'https://enaga.example.com/mcp');
  if (options.scope) authUrl.searchParams.set('scope', options.scope);

  const getAuth = await handleMcpOAuthRequest(new Request(authUrl.toString()), env);
  expect(getAuth.status).toBe(200);
  const consentCsp = getAuth.headers.get('content-security-policy') ?? '';
  expect(consentCsp).toContain("default-src 'none'");
  expect(consentCsp).toContain("frame-ancestors 'none'");
  expect(consentCsp).not.toContain("form-action 'self'");
  const html = await getAuth.text();
  const csrf = extractInputValue(html, 'csrf_token');
  const consentCookie = extractCookieHeader(getAuth);
  expect(consentCookie).toContain(`${MCP_CONSENT_COOKIE}=`);

  const postAuth = await handleMcpOAuthRequest(
    new Request('https://enaga.example.com/oauth/authorize', {
      method: 'POST',
      headers: {
        'content-type': 'application/x-www-form-urlencoded',
        cookie: consentCookie,
      },
      body: new URLSearchParams({ csrf_token: csrf, decision: 'approve' }),
    }),
    env,
  );
  expect(postAuth.status).toBe(302);
  const googleRedirect = new URL(postAuth.headers.get('location')!);
  expect(googleRedirect.origin).toBe('https://accounts.google.com');
  const googleState = googleRedirect.searchParams.get('state')!;
  const stateCookie = extractCookieHeader(postAuth);

  const fakeGoogleFetch = vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes('oauth2.googleapis.com/token')) {
      return new Response(
        JSON.stringify({
          access_token: 'google-at',
          refresh_token: 'google-rt-secret',
          expires_in: 3600,
        }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );
    }
    return new Response(JSON.stringify({ email: 'alice@example.com', name: 'Alice' }), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as unknown as typeof fetch;

  const cbRes = await handleAuthRequest(
    new Request(
      `https://enaga.example.com/api/auth/callback?code=google-code&state=${encodeURIComponent(googleState)}`,
      { headers: { cookie: stateCookie } },
    ),
    env,
    fakeGoogleFetch,
  );
  expect(cbRes.status).toBe(302);
  const clientCb = new URL(cbRes.headers.get('location')!);
  expect(clientCb.origin + clientCb.pathname).toBe(redirectUri);
  expect(clientCb.searchParams.get('state')).toBe('client-state-123');
  const mcpCode = clientCb.searchParams.get('code')!;
  expect(mcpCode.length).toBeGreaterThan(10);

  const tokenForm = new URLSearchParams({
    grant_type: 'authorization_code',
    code: mcpCode,
    redirect_uri: redirectUri,
    client_id: client.client_id,
    code_verifier: verifier,
    resource: 'https://enaga.example.com/mcp',
  });
  if (client.client_secret) {
    tokenForm.set('client_secret', client.client_secret);
  }
  const tokenRes = await handleMcpOAuthRequest(
    new Request('https://enaga.example.com/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: tokenForm,
    }),
    env,
  );
  expect(tokenRes.status).toBe(200);
  const tokens = (await tokenRes.json()) as {
    access_token: string;
    refresh_token: string;
    scope: string;
    token_type: string;
  };
  return { client, redirectUri, verifier, mcpCode, tokens };
}

describe('worker MCP OAuth 2.1', () => {
  it('serves RFC 9728 and RFC 8414 discovery metadata with CORS headers', async () => {
    const env = createEnv();
    const prm = (await worker.fetch(
      new Request('https://enaga.example.com/.well-known/oauth-protected-resource') as never,
      env,
    )) as unknown as Response;
    expect(prm.status).toBe(200);
    expect(prm.headers.get('cross-origin-resource-policy')).toBe('cross-origin');
    expect(prm.headers.get('access-control-allow-origin')).toBe('*');
    expect(await prm.json()).toMatchObject({
      resource: 'https://enaga.example.com/mcp',
      authorization_servers: ['https://enaga.example.com'],
      scopes_supported: ['tasks:read', 'tasks:write'],
    });

    const asMeta = (await worker.fetch(
      new Request('https://enaga.example.com/.well-known/oauth-authorization-server') as never,
      env,
    )) as unknown as Response;
    expect(asMeta.status).toBe(200);
    expect(await asMeta.json()).toMatchObject({
      issuer: 'https://enaga.example.com',
      authorization_endpoint: 'https://enaga.example.com/oauth/authorize',
      token_endpoint: 'https://enaga.example.com/oauth/token',
      registration_endpoint: 'https://enaga.example.com/oauth/register',
      revocation_endpoint: 'https://enaga.example.com/oauth/revoke',
      code_challenge_methods_supported: ['S256'],
      client_id_metadata_document_supported: true,
    });
  });

  it('validates dynamic client registration redirect_uris and supports CIMD', async () => {
    const env = createEnv();
    const bad = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ redirect_uris: ['http://evil.example.com/cb'] }),
      }),
      env,
    );
    expect(bad.status).toBe(400);

    const goodCustomScheme = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Cursor',
          redirect_uris: ['cursor://anysphere.cursor-retrieval/oauth/callback'],
        }),
      }),
      env,
    );
    expect(goodCustomScheme.status).toBe(201);

    const cimdFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            client_id: 'https://agent.example.com/oauth/client.json',
            client_name: 'Remote Agent',
            redirect_uris: ['https://agent.example.com/callback'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    ) as unknown as typeof fetch;

    const cimdAuth = await handleMcpOAuthRequest(
      new Request(
        'https://enaga.example.com/oauth/authorize?response_type=code&client_id=https://agent.example.com/oauth/client.json&redirect_uri=https://agent.example.com/callback&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256',
      ),
      env,
      cimdFetch,
    );
    expect(cimdAuth.status).toBe(200);
    expect(await cimdAuth.text()).toContain('Remote Agent');
  });

  it('handles consent denial and Google OAuth cancellation gracefully', async () => {
    const env = createEnv();
    const reg = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ redirect_uris: ['http://127.0.0.1:4321/cb'] }),
      }),
      env,
    );
    const { client_id } = (await reg.json()) as { client_id: string };
    const getRes = await handleMcpOAuthRequest(
      new Request(
        `https://enaga.example.com/oauth/authorize?response_type=code&client_id=${client_id}&redirect_uri=${encodeURIComponent('http://127.0.0.1:4321/cb')}&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256&state=s1`,
      ),
      env,
    );
    const csrf = extractInputValue(await getRes.text(), 'csrf_token');
    const denyRes = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/authorize', {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          cookie: extractCookieHeader(getRes),
        },
        body: new URLSearchParams({ csrf_token: csrf, decision: 'deny' }),
      }),
      env,
    );
    expect(denyRes.status).toBe(302);
    expect(denyRes.headers.get('location')).toContain('error=access_denied');
    expect(denyRes.headers.get('location')).toContain('state=s1');
  });

  it('completes OAuth 2.1 PKCE flow, detects code replay, rotates refresh tokens, and revokes grants', async () => {
    const env = createEnv();
    const { client, redirectUri, verifier, mcpCode, tokens } = await completeFullAuthFlow(env, {
      authMethod: 'client_secret_post',
    });
    expect(tokens.token_type).toBe('Bearer');
    expect(tokens.access_token.startsWith('enaga_at_')).toBe(true);
    expect(tokens.refresh_token.startsWith('enaga_rt_')).toBe(true);

    // Ping /mcp succeeds with issued access token
    const pingRes = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${tokens.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
      }),
      env,
    );
    expect(pingRes.status).toBe(200);

    // Refresh token rotation issues a new pair
    const refreshRes = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: tokens.refresh_token,
          client_id: client.client_id,
          client_secret: client.client_secret!,
        }),
      }),
      env,
    );
    expect(refreshRes.status).toBe(200);
    const rotated = (await refreshRes.json()) as { access_token: string; refresh_token: string };
    expect(rotated.refresh_token).not.toBe(tokens.refresh_token);

    // Reusing old refresh token fails and revokes the entire grant family
    const reuseRes = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: tokens.refresh_token,
          client_id: client.client_id,
          client_secret: client.client_secret!,
        }),
      }),
      env,
    );
    expect(reuseRes.status).toBe(400);

    const revokedPing = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${rotated.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
      }),
      env,
    );
    expect(revokedPing.status).toBe(401);

    // Code replay also revokes a freshly minted grant
    const second = await completeFullAuthFlow(env);
    const replayCodeRes = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/token', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code: second.mcpCode,
          redirect_uri: second.redirectUri,
          client_id: second.client.client_id,
          code_verifier: second.verifier,
        }),
      }),
      env,
    );
    expect(replayCodeRes.status).toBe(400);

    const afterCodeReplay = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${second.tokens.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' }),
      }),
      env,
    );
    expect(afterCodeReplay.status).toBe(401);

    // Explicit revocation invalidates active grant
    const third = await completeFullAuthFlow(env);
    const revokeRes = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: third.tokens.access_token }),
      }),
      env,
    );
    expect(revokeRes.status).toBe(200);
    const afterRevoke = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${third.tokens.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'ping' }),
      }),
      env,
    );
    expect(afterRevoke.status).toBe(401);
    expect(afterRevoke.headers.get('www-authenticate')).toContain('error="invalid_token"');
    expect(
      parseCookies(
        `a=${encodeURIComponent(mcpCode)}; b=${encodeURIComponent(redirectUri)}; c=${encodeURIComponent(verifier)}`,
      ).a,
    ).toBe(mcpCode);
  });

  it('enforces 401 WWW-Authenticate and 403 insufficient_scope on /mcp', async () => {
    const env = createEnv();
    const unauth = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
      }),
      env,
    );
    expect(unauth.status).toBe(401);
    expect(unauth.headers.get('www-authenticate')).toBe(
      'Bearer resource_metadata="https://enaga.example.com/.well-known/oauth-protected-resource"',
    );

    const { tokens } = await completeFullAuthFlow(env, { scope: 'tasks:read' });
    const writeDenied = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${tokens.access_token}`,
        },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: 2,
          method: 'tools/call',
          params: { name: 'create_task', arguments: { title: 'Blocked' } },
        }),
      }),
      env,
    );
    expect(writeDenied.status).toBe(403);
    expect(writeDenied.headers.get('www-authenticate')).toContain('error="insufficient_scope"');
    expect(writeDenied.headers.get('www-authenticate')).toContain('scope="tasks:write"');
  });

  it('hardens CIMD fetch against redirects, oversized payloads, and unsafe URLs', async () => {
    const env = createEnv();

    const okFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            client_id: 'https://agent.example.com/oauth/client.json',
            client_name: 'Safe Agent',
            redirect_uris: ['https://agent.example.com/callback'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    ) as unknown as typeof fetch;

    const okAuth = await handleMcpOAuthRequest(
      new Request(
        'https://enaga.example.com/oauth/authorize?response_type=code&client_id=https://agent.example.com/oauth/client.json&redirect_uri=https://agent.example.com/callback&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256',
      ),
      env,
      okFetch,
    );
    expect(okAuth.status).toBe(200);
    expect(okFetch).toHaveBeenCalledWith(
      'https://agent.example.com/oauth/client.json',
      expect.objectContaining({ redirect: 'error' }),
    );

    const oversizedFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            client_id: 'https://big.example.com/oauth/client.json',
            client_name: 'x'.repeat(33_000),
            redirect_uris: ['https://big.example.com/callback'],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    ) as unknown as typeof fetch;

    const oversizedRes = await handleMcpOAuthRequest(
      new Request(
        'https://enaga.example.com/oauth/authorize?response_type=code&client_id=https://big.example.com/oauth/client.json&redirect_uri=https://big.example.com/callback&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256',
      ),
      env,
      oversizedFetch,
    );
    expect(oversizedRes.status).toBe(400);

    const tooManyRedirectsFetch = vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            client_id: 'https://many.example.com/oauth/client.json',
            redirect_uris: Array.from({ length: 11 }, (_, i) => `https://many.example.com/cb/${i}`),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        ),
    ) as unknown as typeof fetch;

    const tooManyRes = await handleMcpOAuthRequest(
      new Request(
        'https://enaga.example.com/oauth/authorize?response_type=code&client_id=https://many.example.com/oauth/client.json&redirect_uri=https://many.example.com/cb/0&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256',
      ),
      env,
      tooManyRedirectsFetch,
    );
    expect(tooManyRes.status).toBe(400);

    const blockedFetch = vi.fn();
    for (const unsafeClientId of [
      'https://127.0.0.1/client.json',
      'https://10.0.0.1/client.json',
      'https://user:pass@agent.example.com/client.json',
      'https://service.internal/client.json',
      'https://localhost/client.json',
    ]) {
      const res = await handleMcpOAuthRequest(
        new Request(
          `https://enaga.example.com/oauth/authorize?response_type=code&client_id=${encodeURIComponent(unsafeClientId)}&redirect_uri=https://agent.example.com/callback&code_challenge=E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM&code_challenge_method=S256`,
        ),
        env,
        blockedFetch as unknown as typeof fetch,
      );
      expect(res.status).toBe(400);
    }
    expect(blockedFetch).not.toHaveBeenCalled();
  });

  it('enforces DCR size limits, redirect_uris cap, per-IP rate limits, and MAX_REGISTERED_CLIENTS', async () => {
    const { namespace, db } = createOAuthStoreNamespace();
    const env: Env = {
      ...createEnv(),
      MCP_OAUTH_STORE: namespace,
    };

    const tooManyUris = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          redirect_uris: Array.from({ length: 11 }, (_, i) => `http://127.0.0.1:4321/cb/${i}`),
        }),
      }),
      env,
    );
    expect(tooManyUris.status).toBe(400);
    expect((await tooManyUris.json()) as { error: string }).toMatchObject({
      error: 'invalid_redirect_uri',
    });

    const tooLargeBody = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_name: 'a'.repeat(17_000),
          redirect_uris: ['http://127.0.0.1:4321/cb'],
        }),
      }),
      env,
    );
    expect(tooLargeBody.status).toBe(400);
    expect((await tooLargeBody.json()) as { error: string }).toMatchObject({
      error: 'invalid_client_metadata',
    });

    for (let i = 0; i < 20; i += 1) {
      const ok = await handleMcpOAuthRequest(
        new Request('https://enaga.example.com/oauth/register', {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'cf-connecting-ip': '203.0.113.10',
          },
          body: JSON.stringify({ redirect_uris: ['http://127.0.0.1:4321/cb'] }),
        }),
        env,
      );
      expect(ok.status).toBe(201);
    }

    const ipLimited = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/register', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': '203.0.113.10',
        },
        body: JSON.stringify({ redirect_uris: ['http://127.0.0.1:4321/cb'] }),
      }),
      env,
    );
    expect(ipLimited.status).toBe(429);
    expect((await ipLimited.json()) as { error: string }).toMatchObject({
      error: 'temporarily_unavailable',
    });

    const otherIpOk = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/register', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': '203.0.113.11',
        },
        body: JSON.stringify({ redirect_uris: ['http://127.0.0.1:4321/cb'] }),
      }),
      env,
    );
    expect(otherIpOk.status).toBe(201);

    // Fill remaining slots up to MAX_REGISTERED_CLIENTS (256) with active (non-stale) clients
    const nowSec = Math.floor(Date.now() / 1000);
    const existingCount = Number(
      (db.prepare('SELECT COUNT(*) AS cnt FROM oauth_clients').get() as { cnt: number }).cnt,
    );
    const insertStmt = db.prepare(
      'INSERT INTO oauth_clients (client_id, client_name, redirect_uris_json, token_endpoint_auth_method, client_secret_hash, grant_types_json, response_types_json, created_at) VALUES (?, ?, ?, ?, NULL, ?, ?, ?)',
    );
    for (let i = existingCount; i < 256; i += 1) {
      insertStmt.run(
        `enaga_fill_${i}`,
        'Filler',
        '["http://127.0.0.1:4321/cb"]',
        'none',
        '["authorization_code"]',
        '["code"]',
        nowSec,
      );
    }

    const clientCapReached = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/register', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'cf-connecting-ip': '203.0.113.12',
        },
        body: JSON.stringify({ redirect_uris: ['http://127.0.0.1:4321/cb'] }),
      }),
      env,
    );
    expect(clientCapReached.status).toBe(429);
    expect((await clientCapReached.json()) as { error: string }).toMatchObject({
      error: 'temporarily_unavailable',
    });
  });

  it('requires client authentication to revoke confidential client tokens per RFC 7009', async () => {
    const env = createEnv();
    const confidential = await completeFullAuthFlow(env, { authMethod: 'client_secret_post' });

    const otherReg = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/register', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          client_name: 'Other Confidential Client',
          redirect_uris: ['http://127.0.0.1:4321/cb'],
          token_endpoint_auth_method: 'client_secret_post',
        }),
      }),
      env,
    );
    expect(otherReg.status).toBe(201);
    const otherClient = (await otherReg.json()) as { client_id: string; client_secret: string };

    // Unauthenticated revocation of confidential client token -> 401
    const unauthRevoke = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: confidential.tokens.access_token }),
      }),
      env,
    );
    expect(unauthRevoke.status).toBe(401);

    // Wrong client credentials -> 401
    const wrongClientRevoke = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          token: confidential.tokens.refresh_token,
          client_id: otherClient.client_id,
          client_secret: otherClient.client_secret,
        }),
      }),
      env,
    );
    expect(wrongClientRevoke.status).toBe(401);

    // Wrong client secret -> 401
    const wrongSecretRevoke = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          token: confidential.tokens.access_token,
          client_id: confidential.client.client_id,
          client_secret: 'wrong-secret',
        }),
      }),
      env,
    );
    expect(wrongSecretRevoke.status).toBe(401);

    // Token is still active
    const stillActive = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${confidential.tokens.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }),
      }),
      env,
    );
    expect(stillActive.status).toBe(200);

    // Valid confidential client credentials -> 200 and revokes grant
    const validRevoke = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          token: confidential.tokens.access_token,
          client_id: confidential.client.client_id,
          client_secret: confidential.client.client_secret!,
        }),
      }),
      env,
    );
    expect(validRevoke.status).toBe(200);

    const afterRevoke = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${confidential.tokens.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 2, method: 'ping' }),
      }),
      env,
    );
    expect(afterRevoke.status).toBe(401);

    // Public client cross-client revocation returns 200 without revoking, while own unauth succeeds
    const pub = await completeFullAuthFlow(env, { authMethod: 'none' });
    const crossClientPublicRevoke = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          token: pub.tokens.access_token,
          client_id: otherClient.client_id,
          client_secret: otherClient.client_secret,
        }),
      }),
      env,
    );
    expect(crossClientPublicRevoke.status).toBe(200);

    const pubStillActive = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${pub.tokens.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 3, method: 'ping' }),
      }),
      env,
    );
    expect(pubStillActive.status).toBe(200);

    const pubOwnRevoke = await handleMcpOAuthRequest(
      new Request('https://enaga.example.com/oauth/revoke', {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: pub.tokens.access_token }),
      }),
      env,
    );
    expect(pubOwnRevoke.status).toBe(200);

    const pubAfterRevoke = await handleMcpRequest(
      new Request('https://enaga.example.com/mcp', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${pub.tokens.access_token}`,
        },
        body: JSON.stringify({ jsonrpc: '2.0', id: 4, method: 'ping' }),
      }),
      env,
    );
    expect(pubAfterRevoke.status).toBe(401);
  });
});
