import { describe, expect, it, vi } from 'vitest';
import { handleAuthRequest } from '../../worker/auth';
import {
  AUTH_COOKIE,
  LEGACY_AUTH_COOKIE,
  LEGACY_OAUTH_STATE_COOKIE,
  OAUTH_STATE_COOKIE,
} from '../../worker/authHandlers';
import {
  base64UrlToBytes,
  bytesToBase64Url,
  computePkceChallenge,
  decryptJson,
  encryptJson,
  generateRandomBase64Url,
  parseCookies,
  serializeCookie,
} from '../../worker/crypto';
import type { AuthSessionPayload, Env, OAuthStatePayload } from '../../worker/types';

const TEST_KEY = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, idx) => (idx * 7 + 13) % 256)),
);
const OTHER_KEY = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, idx) => (idx * 11 + 5) % 256)),
);

function createAuthEnv(overrides: Partial<Env> = {}): Env {
  return {
    ASSETS: {
      fetch: vi.fn(async () => new Response('ok')),
      connect: vi.fn() as unknown as Fetcher['connect'],
    },
    GOOGLE_CLIENT_ID: 'test-client-id.apps.googleusercontent.com',
    GOOGLE_CLIENT_SECRET: 'test-client-secret',
    COOKIE_ENCRYPTION_KEY: TEST_KEY,
    ...overrides,
  };
}

function getSetCookies(res: Response): string[] {
  const headersWithGetSetCookie = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof headersWithGetSetCookie.getSetCookie === 'function') {
    return headersWithGetSetCookie.getSetCookie();
  }
  const single = res.headers.get('set-cookie');
  return single ? [single] : [];
}

function extractCookieValue(setCookies: string[], cookieName: string): string | undefined {
  for (const header of setCookies) {
    const firstPair = header.split(';')[0] ?? '';
    const parsed = parseCookies(firstPair);
    if (parsed[cookieName] !== undefined) {
      return parsed[cookieName];
    }
  }
  return undefined;
}

function makeFakeIdToken(payload: Record<string, unknown>): string {
  const encodePart = (obj: Record<string, unknown>) =>
    bytesToBase64Url(new TextEncoder().encode(JSON.stringify(obj)));
  return `${encodePart({ alg: 'RS256', typ: 'JWT' })}.${encodePart(payload)}.sig`;
}

describe('worker crypto & PKCE helpers', () => {
  it('encrypts and decrypts JSON payloads with AES-256-GCM and rejects tampering/wrong key', async () => {
    const payload = { refreshToken: 'rt-secret-123', user: { email: 'alice@example.com' } };
    const encrypted1 = await encryptJson(payload, TEST_KEY);
    const encrypted2 = await encryptJson(payload, TEST_KEY);

    expect(encrypted1).not.toEqual(encrypted2);
    expect(await decryptJson<typeof payload>(encrypted1, TEST_KEY)).toEqual(payload);
    expect(await decryptJson<typeof payload>(encrypted1, OTHER_KEY)).toBeNull();

    const rawBytes = base64UrlToBytes(encrypted1);
    const tamperedTag = new Uint8Array(rawBytes);
    tamperedTag[tamperedTag.length - 1] = (tamperedTag[tamperedTag.length - 1] ?? 0) ^ 0x01;
    expect(await decryptJson<typeof payload>(bytesToBase64Url(tamperedTag), TEST_KEY)).toBeNull();

    const tamperedIv = new Uint8Array(rawBytes);
    tamperedIv[0] = (tamperedIv[0] ?? 0) ^ 0x01;
    expect(await decryptJson<typeof payload>(bytesToBase64Url(tamperedIv), TEST_KEY)).toBeNull();

    expect(await decryptJson<typeof payload>('not-valid-token', TEST_KEY)).toBeNull();
  });

  it('computes RFC 7636 S256 PKCE challenge and random base64url strings', async () => {
    // RFC 7636 Appendix B test vector
    const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
    const expectedChallenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
    expect(await computePkceChallenge(verifier)).toBe(expectedChallenge);

    const random = generateRandomBase64Url(32);
    expect(random).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('serializes and parses auth cookies with strict attributes', () => {
    expect(AUTH_COOKIE).toBe('__Secure-enaga_auth');
    expect(OAUTH_STATE_COOKIE).toBe('__Secure-enaga_oauth_state');

    const cookie = serializeCookie(AUTH_COOKIE, 'abc_123', { maxAge: 600, secure: false });
    expect(cookie).toContain('__Secure-enaga_auth=abc_123');
    expect(cookie).toContain('Path=/api/auth');
    expect(cookie).toContain('Max-Age=600');
    expect(cookie).toContain('HttpOnly');
    expect(cookie).toContain('Secure');
    expect(cookie).toContain('SameSite=Lax');

    expect(parseCookies('foo=bar; __Secure-enaga_auth=abc_123; empty=')).toEqual({
      foo: 'bar',
      '__Secure-enaga_auth': 'abc_123',
      empty: '',
    });
  });
});

describe('worker OAuth proxy routes', () => {
  it('GET /api/auth/login sets encrypted state cookie and 302 redirects to Google with PKCE', async () => {
    const env = createAuthEnv();
    const res = await handleAuthRequest(new Request('https://app.enaga.test/api/auth/login'), env);

    expect(res.status).toBe(302);
    const location = res.headers.get('location');
    expect(location).toBeTruthy();
    const redirectUrl = new URL(location ?? '');
    expect(redirectUrl.origin + redirectUrl.pathname).toBe(
      'https://accounts.google.com/o/oauth2/v2/auth',
    );
    expect(redirectUrl.searchParams.get('client_id')).toBe(env.GOOGLE_CLIENT_ID);
    expect(redirectUrl.searchParams.get('redirect_uri')).toBe(
      'https://app.enaga.test/api/auth/callback',
    );
    expect(redirectUrl.searchParams.get('scope')).toBe(
      'https://www.googleapis.com/auth/drive.file openid email profile',
    );
    expect(redirectUrl.searchParams.get('access_type')).toBe('offline');
    expect(redirectUrl.searchParams.get('prompt')).toBe('consent');
    expect(redirectUrl.searchParams.get('code_challenge_method')).toBe('S256');

    const setCookies = getSetCookies(res);
    const stateHeader = setCookies.find((c) => c.startsWith(`${OAUTH_STATE_COOKIE}=`));
    expect(stateHeader).toBeTruthy();
    expect(stateHeader).toContain('HttpOnly');
    expect(stateHeader).toContain('Secure');
    expect(stateHeader).toContain('SameSite=Lax');
    expect(stateHeader).toContain('Path=/api/auth');
    expect(stateHeader).toContain('Max-Age=600');

    const encryptedState = extractCookieValue(setCookies, OAUTH_STATE_COOKIE) ?? '';
    const decrypted = await decryptJson<OAuthStatePayload>(encryptedState, TEST_KEY);
    expect(decrypted?.state).toBe(redirectUrl.searchParams.get('state'));
    expect(decrypted?.redirectUri).toBe('https://app.enaga.test/api/auth/callback');
    expect(await computePkceChallenge(decrypted?.codeVerifier ?? '')).toBe(
      redirectUrl.searchParams.get('code_challenge'),
    );
  });

  it('GET /api/auth/callback rejects missing or mismatched state with 400', async () => {
    const env = createAuthEnv();
    const noCookieRes = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/callback?code=abc&state=xyz'),
      env,
    );
    expect(noCookieRes.status).toBe(400);

    const encryptedState = await encryptJson(
      {
        state: 'expected-state',
        codeVerifier: 'verifier-123',
        redirectUri: 'https://app.enaga.test/api/auth/callback',
      },
      TEST_KEY,
    );
    const mismatchRes = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/callback?code=abc&state=wrong-state', {
        headers: { cookie: `${OAUTH_STATE_COOKIE}=${encryptedState}` },
      }),
      env,
    );
    expect(mismatchRes.status).toBe(400);
    expect(await mismatchRes.json()).toMatchObject({ error: 'invalid_state' });
  });

  it('GET /api/auth/callback exchanges code + verifier, sets encrypted enaga_auth cookie, and redirects /', async () => {
    const env = createAuthEnv();
    const encryptedState = await encryptJson(
      {
        state: 'state-ok',
        codeVerifier: 'verifier-secret',
        redirectUri: 'https://app.enaga.test/api/auth/callback',
      },
      TEST_KEY,
    );

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://oauth2.googleapis.com/token') {
        const bodyParams = new URLSearchParams(String(init?.body ?? ''));
        expect(bodyParams.get('code')).toBe('auth-code-1');
        expect(bodyParams.get('code_verifier')).toBe('verifier-secret');
        expect(bodyParams.get('grant_type')).toBe('authorization_code');
        return new Response(
          JSON.stringify({
            access_token: 'ya29.access-1',
            refresh_token: '1//refresh-1',
            expires_in: 3600,
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      if (url === 'https://openidconnect.googleapis.com/v1/userinfo') {
        return new Response(
          JSON.stringify({
            email: 'user@example.com',
            name: 'Test User',
            picture: 'https://example.com/avatar.png',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      throw new Error(`Unexpected fetch URL: ${url}`);
    });

    const res = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/callback?code=auth-code-1&state=state-ok', {
        headers: { cookie: `${OAUTH_STATE_COOKIE}=${encryptedState}` },
      }),
      env,
      fetchMock as unknown as typeof fetch,
    );

    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('/');

    const setCookies = getSetCookies(res);
    const authCookieHeader = setCookies.find((c) => c.startsWith(`${AUTH_COOKIE}=`));
    const clearedStateHeader = setCookies.find((c) => c.startsWith(`${OAUTH_STATE_COOKIE}=`));
    expect(authCookieHeader).toContain('Max-Age=15552000');
    expect(authCookieHeader).toContain('HttpOnly');
    expect(authCookieHeader).toContain('Secure');
    expect(clearedStateHeader).toContain('Max-Age=0');

    const authToken = extractCookieValue(setCookies, AUTH_COOKIE) ?? '';
    const session = await decryptJson<AuthSessionPayload>(authToken, TEST_KEY);
    expect(session).toEqual({
      refreshToken: '1//refresh-1',
      user: {
        email: 'user@example.com',
        name: 'Test User',
        picture: 'https://example.com/avatar.png',
      },
    });
  });

  it('GET /api/auth/callback falls back to id_token claims when userinfo is unavailable', async () => {
    const env = createAuthEnv();
    const encryptedState = await encryptJson(
      {
        state: 'state-id-token',
        codeVerifier: 'verifier-id-token',
        redirectUri: 'https://app.enaga.test/api/auth/callback',
      },
      TEST_KEY,
    );
    const idToken = makeFakeIdToken({ email: 'jwt@example.com', name: 'JWT User' });

    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input.toString();
      if (url === 'https://oauth2.googleapis.com/token') {
        return new Response(
          JSON.stringify({
            access_token: 'ya29.access-2',
            refresh_token: '1//refresh-2',
            id_token: idToken,
          }),
          { status: 200 },
        );
      }
      return new Response('unavailable', { status: 503 });
    });

    const res = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/callback?code=code-2&state=state-id-token', {
        headers: { cookie: `${OAUTH_STATE_COOKIE}=${encryptedState}` },
      }),
      env,
      fetchMock as unknown as typeof fetch,
    );

    expect(res.status).toBe(302);
    const authToken = extractCookieValue(getSetCookies(res), AUTH_COOKIE) ?? '';
    const session = await decryptJson<AuthSessionPayload>(authToken, TEST_KEY);
    expect(session?.user).toEqual({ email: 'jwt@example.com', name: 'JWT User' });
  });

  it('POST /api/auth/refresh rejects cross-origin requests with 403 and unauthenticated with 401', async () => {
    const env = createAuthEnv();

    const crossOriginRes = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/refresh', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
      }),
      env,
    );
    expect(crossOriginRes.status).toBe(403);

    const crossRefererRes = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/refresh', {
        method: 'POST',
        headers: { referer: 'https://evil.example/attack.html' },
      }),
      env,
    );
    expect(crossRefererRes.status).toBe(403);

    const nullOriginRes = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/refresh', {
        method: 'POST',
        headers: { origin: 'null' },
      }),
      env,
    );
    expect(nullOriginRes.status).toBe(403);

    const unauthRes = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/refresh', {
        method: 'POST',
        headers: { origin: 'https://app.enaga.test' },
      }),
      env,
    );
    expect(unauthRes.status).toBe(401);
  });

  it('POST /api/auth/refresh exchanges refresh_token, updates rotated cookie, and returns accessToken', async () => {
    const env = createAuthEnv();
    const initialCookie = await encryptJson(
      {
        refreshToken: '1//old-refresh',
        user: { email: 'user@example.com', name: 'Alice' },
      },
      TEST_KEY,
    );

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const bodyParams = new URLSearchParams(String(init?.body ?? ''));
      expect(bodyParams.get('refresh_token')).toBe('1//old-refresh');
      return new Response(
        JSON.stringify({
          access_token: 'ya29.fresh-token',
          expires_in: 3599,
          refresh_token: '1//rotated-refresh',
        }),
        { status: 200 },
      );
    });

    const res = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/refresh', {
        method: 'POST',
        headers: {
          origin: 'https://app.enaga.test',
          cookie: `${AUTH_COOKIE}=${initialCookie}`,
        },
      }),
      env,
      fetchMock as unknown as typeof fetch,
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      accessToken: 'ya29.fresh-token',
      expiresIn: 3599,
      user: { email: 'user@example.com', name: 'Alice' },
    });

    const rotatedToken = extractCookieValue(getSetCookies(res), AUTH_COOKIE) ?? '';
    expect(rotatedToken).toBeTruthy();
    const updatedSession = await decryptJson<AuthSessionPayload>(rotatedToken, TEST_KEY);
    expect(updatedSession?.refreshToken).toBe('1//rotated-refresh');
  });

  it('POST /api/auth/refresh clears cookie and returns 401 when Google revokes token', async () => {
    const env = createAuthEnv();
    const initialCookie = await encryptJson(
      { refreshToken: '1//revoked', user: { email: 'user@example.com' } },
      TEST_KEY,
    );

    const fetchMock = vi.fn(async () => new Response('invalid_grant', { status: 400 }));
    const res = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/refresh', {
        method: 'POST',
        headers: {
          origin: 'https://app.enaga.test',
          cookie: `${AUTH_COOKIE}=${initialCookie}`,
        },
      }),
      env,
      fetchMock as unknown as typeof fetch,
    );

    expect(res.status).toBe(401);
    const setCookies = getSetCookies(res);
    expect(setCookies.find((c) => c.startsWith(`${AUTH_COOKIE}=`))).toContain('Max-Age=0');
    expect(setCookies.find((c) => c.startsWith(`${LEGACY_AUTH_COOKIE}=`))).toContain('Max-Age=0');
  });

  it('supports legacy enaga_auth fallback read and prefers __Secure-enaga_auth when both exist', async () => {
    const env = createAuthEnv();
    const legacyCookie = await encryptJson(
      { refreshToken: '1//legacy-rt', user: { email: 'legacy@example.com', name: 'Legacy' } },
      TEST_KEY,
    );
    const secureCookie = await encryptJson(
      { refreshToken: '1//secure-rt', user: { email: 'secure@example.com', name: 'Secure' } },
      TEST_KEY,
    );

    const legacyStatus = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/status', {
        headers: { cookie: `${LEGACY_AUTH_COOKIE}=${legacyCookie}` },
      }),
      env,
    );
    expect(legacyStatus.status).toBe(200);
    expect(await legacyStatus.json()).toEqual({
      authenticated: true,
      user: { email: 'legacy@example.com', name: 'Legacy' },
    });

    const bothStatus = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/status', {
        headers: {
          cookie: `${LEGACY_AUTH_COOKIE}=${legacyCookie}; ${AUTH_COOKIE}=${secureCookie}`,
        },
      }),
      env,
    );
    expect(bothStatus.status).toBe(200);
    expect(await bothStatus.json()).toEqual({
      authenticated: true,
      user: { email: 'secure@example.com', name: 'Secure' },
    });

    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const bodyParams = new URLSearchParams(String(init?.body ?? ''));
      expect(bodyParams.get('refresh_token')).toBe('1//legacy-rt');
      return new Response(JSON.stringify({ access_token: 'ya29.from-legacy', expires_in: 3600 }), {
        status: 200,
      });
    });
    const legacyRefresh = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/refresh', {
        method: 'POST',
        headers: {
          origin: 'https://app.enaga.test',
          cookie: `${LEGACY_AUTH_COOKIE}=${legacyCookie}`,
        },
      }),
      env,
      fetchMock as unknown as typeof fetch,
    );
    expect(legacyRefresh.status).toBe(200);
    expect(await legacyRefresh.json()).toMatchObject({ accessToken: 'ya29.from-legacy' });
  });

  it('GET /api/auth/status decrypts session without calling Google', async () => {
    const env = createAuthEnv();
    const fetchMock = vi.fn();

    const unauth = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/status'),
      env,
      fetchMock as unknown as typeof fetch,
    );
    expect(unauth.status).toBe(200);
    expect(await unauth.json()).toEqual({ authenticated: false, user: null });

    const validCookie = await encryptJson(
      { refreshToken: '1//rt', user: { email: 'status@example.com', name: 'Bob' } },
      TEST_KEY,
    );
    const authed = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/status', {
        headers: { cookie: `${AUTH_COOKIE}=${validCookie}` },
      }),
      env,
      fetchMock as unknown as typeof fetch,
    );
    expect(authed.status).toBe(200);
    expect(await authed.json()).toEqual({
      authenticated: true,
      user: { email: 'status@example.com', name: 'Bob' },
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('POST /api/auth/logout enforces same-origin, revokes best-effort, and clears cookie', async () => {
    const env = createAuthEnv();
    const crossOrigin = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/logout', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
      }),
      env,
    );
    expect(crossOrigin.status).toBe(403);

    const validCookie = await encryptJson(
      { refreshToken: '1//rt-logout', user: { email: 'bye@example.com' } },
      TEST_KEY,
    );
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe('https://oauth2.googleapis.com/revoke');
      expect(new URLSearchParams(String(init?.body ?? '')).get('token')).toBe('1//rt-logout');
      return new Response('', { status: 200 });
    });

    const res = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/logout', {
        method: 'POST',
        headers: {
          origin: 'https://app.enaga.test',
          cookie: `${AUTH_COOKIE}=${validCookie}`,
        },
      }),
      env,
      fetchMock as unknown as typeof fetch,
    );

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const clearSiteData = res.headers.get('clear-site-data') ?? '';
    expect(clearSiteData).toBe('"cookies"');
    expect(clearSiteData).not.toContain('storage');
    expect(clearSiteData).not.toContain('cache');

    const setCookies = getSetCookies(res);
    for (const cookieName of [
      AUTH_COOKIE,
      LEGACY_AUTH_COOKIE,
      OAUTH_STATE_COOKIE,
      LEGACY_OAUTH_STATE_COOKIE,
    ]) {
      expect(setCookies.find((c) => c.startsWith(`${cookieName}=`))).toContain('Max-Age=0');
    }
  });

  it('trims whitespace around OAuth secrets in login, callback, and refresh', async () => {
    const paddedEnv = createAuthEnv({
      GOOGLE_CLIENT_ID: '  test-client-id.apps.googleusercontent.com\n',
      GOOGLE_CLIENT_SECRET: ' test-client-secret \r\n',
      COOKIE_ENCRYPTION_KEY: `  ${TEST_KEY}\n`,
    });

    const loginRes = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/login'),
      paddedEnv,
    );
    expect(loginRes.status).toBe(302);
    const loginLocation = new URL(loginRes.headers.get('location') ?? '');
    expect(loginLocation.searchParams.get('client_id')).toBe(
      'test-client-id.apps.googleusercontent.com',
    );

    const stateCookie = extractCookieValue(getSetCookies(loginRes), OAUTH_STATE_COOKIE) ?? '';
    const stateParam = loginLocation.searchParams.get('state') ?? '';

    const callbackFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) === 'https://oauth2.googleapis.com/token') {
        const params = new URLSearchParams(String(init?.body ?? ''));
        expect(params.get('client_id')).toBe('test-client-id.apps.googleusercontent.com');
        expect(params.get('client_secret')).toBe('test-client-secret');
        return new Response(
          JSON.stringify({
            access_token: 'at-1',
            refresh_token: '1//rt-1',
            id_token: makeFakeIdToken({ email: 'trim@example.com' }),
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response(JSON.stringify({ email: 'trim@example.com' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const callbackRes = await handleAuthRequest(
      new Request(`https://app.enaga.test/api/auth/callback?code=auth-code&state=${stateParam}`, {
        headers: { cookie: `${OAUTH_STATE_COOKIE}=${stateCookie}` },
      }),
      paddedEnv,
      callbackFetch as unknown as typeof fetch,
    );
    expect(callbackRes.status).toBe(302);

    const authCookie = extractCookieValue(getSetCookies(callbackRes), AUTH_COOKIE) ?? '';
    const refreshFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      const params = new URLSearchParams(String(init?.body ?? ''));
      expect(params.get('client_id')).toBe('test-client-id.apps.googleusercontent.com');
      expect(params.get('client_secret')).toBe('test-client-secret');
      return new Response(JSON.stringify({ access_token: 'at-2', expires_in: 3600 }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const refreshRes = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/refresh', {
        method: 'POST',
        headers: {
          origin: 'https://app.enaga.test',
          cookie: `${AUTH_COOKIE}=${authCookie}`,
        },
      }),
      paddedEnv,
      refreshFetch as unknown as typeof fetch,
    );
    expect(refreshRes.status).toBe(200);
  });

  it('surfaces upstream Google OAuth error details on token_exchange_failed', async () => {
    const env = createAuthEnv();
    const encryptedState = await encryptJson(
      {
        state: 'state-123',
        codeVerifier: 'verifier-123',
        redirectUri: 'https://app.enaga.test/api/auth/callback',
      },
      TEST_KEY,
    );
    const fetchMock = vi.fn(async () => {
      return new Response(
        JSON.stringify({
          error: 'invalid_client',
          error_description: 'Unauthorized',
        }),
        { status: 401, headers: { 'content-type': 'application/json' } },
      );
    });

    const res = await handleAuthRequest(
      new Request('https://app.enaga.test/api/auth/callback?code=bad-code&state=state-123', {
        headers: { cookie: `${OAUTH_STATE_COOKIE}=${encryptedState}` },
      }),
      env,
      fetchMock as unknown as typeof fetch,
    );

    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({
      error: 'token_exchange_failed',
      upstreamStatus: 401,
      googleError: 'invalid_client',
      googleErrorDescription: 'Unauthorized',
    });
    const setCookies = getSetCookies(res);
    expect(setCookies.find((c) => c.startsWith(`${OAUTH_STATE_COOKIE}=`))).toContain('Max-Age=0');
  });
});
