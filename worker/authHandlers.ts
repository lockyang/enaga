import {
  computePkceChallenge,
  decodeBase64Flexible,
  decryptJson,
  encryptJson,
  generateRandomBase64Url,
  parseCookies,
  serializeCookie,
} from './crypto';
import { completeMcpGoogleCallback, failMcpGoogleCallback } from './mcp/oauthCallback';
import type { AuthSessionPayload, AuthUser, Env, OAuthStatePayload } from './types';

export const LEGACY_OAUTH_STATE_COOKIE = 'enaga_oauth_state';
export const LEGACY_AUTH_COOKIE = 'enaga_auth';
export const OAUTH_STATE_COOKIE = '__Secure-enaga_oauth_state';
export const AUTH_COOKIE = '__Secure-enaga_auth';
export const STATE_MAX_AGE_SECONDS = 600;
export const AUTH_MAX_AGE_SECONDS = 15_552_000;

export const GOOGLE_AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
export const GOOGLE_USERINFO_URL = 'https://openidconnect.googleapis.com/v1/userinfo';
export const GOOGLE_REVOKE_URL = 'https://oauth2.googleapis.com/revoke';
export const OAUTH_SCOPE = 'https://www.googleapis.com/auth/drive.file openid email profile';

interface GoogleTokenResponse {
  access_token?: string;
  refresh_token?: string;
  id_token?: string;
  expires_in?: number;
}

interface GoogleOAuthErrorDetails {
  upstreamStatus: number;
  googleError?: string;
  googleErrorDescription?: string;
}

export function readTrimmed(value: string | undefined): string {
  return value?.trim() ?? '';
}

async function readGoogleOAuthError(res: Response): Promise<GoogleOAuthErrorDetails> {
  const details: GoogleOAuthErrorDetails = { upstreamStatus: res.status };
  try {
    const raw: unknown = await res.json();
    if (!raw || typeof raw !== 'object') {
      return details;
    }
    const record = raw as Record<string, unknown>;
    if (typeof record.error === 'string' && record.error.trim().length > 0) {
      details.googleError = record.error.trim().slice(0, 64);
    }
    if (
      typeof record.error_description === 'string' &&
      record.error_description.trim().length > 0
    ) {
      details.googleErrorDescription = record.error_description.trim().slice(0, 200);
    }
  } catch {
    // Ignore non-JSON error responses from upstream.
  }
  return details;
}

export function authJson(payload: unknown, status: number, cookies: string[] = []): Response {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  for (const cookie of cookies) {
    headers.append('set-cookie', cookie);
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

function clearAuthCookie(name: string): string {
  return serializeCookie(name, '', { maxAge: 0 });
}

function clearSessionCookies(): string[] {
  return [clearAuthCookie(AUTH_COOKIE), clearAuthCookie(LEGACY_AUTH_COOKIE)];
}

function clearStateCookies(): string[] {
  return [clearAuthCookie(OAUTH_STATE_COOKIE), clearAuthCookie(LEGACY_OAUTH_STATE_COOKIE)];
}

export function resolveRedirectUri(request: Request, env: Env): string {
  const configured = env.GOOGLE_OAUTH_REDIRECT_URI?.trim();
  if (configured) {
    return configured;
  }
  return `${new URL(request.url).origin}/api/auth/callback`;
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) {
    return false;
  }
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function isSameOriginRequest(request: Request): boolean {
  const secFetchSite = request.headers.get('sec-fetch-site');
  if (secFetchSite === 'cross-site') {
    return false;
  }

  const expectedOrigin = new URL(request.url).origin;
  const originHeader = request.headers.get('origin');
  if (originHeader !== null) {
    try {
      return new URL(originHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }

  const refererHeader = request.headers.get('referer');
  if (refererHeader !== null) {
    try {
      return new URL(refererHeader).origin === expectedOrigin;
    } catch {
      return false;
    }
  }

  return true;
}

function buildAuthUser(raw: unknown): AuthUser | null {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  const record = raw as Record<string, unknown>;
  if (typeof record.email !== 'string' || record.email.length === 0) {
    return null;
  }
  const user: AuthUser = { email: record.email };
  if (typeof record.name === 'string' && record.name.length > 0) {
    user.name = record.name;
  }
  if (typeof record.picture === 'string' && record.picture.length > 0) {
    user.picture = record.picture;
  }
  return user;
}

function decodeIdTokenUser(idToken: string | undefined): AuthUser | null {
  if (!idToken) {
    return null;
  }
  const parts = idToken.split('.');
  if (parts.length !== 3 || !parts[1]) {
    return null;
  }
  try {
    const payloadBytes = decodeBase64Flexible(parts[1]);
    const jsonText = new TextDecoder().decode(payloadBytes);
    return buildAuthUser(JSON.parse(jsonText));
  } catch {
    return null;
  }
}

async function fetchGoogleUser(
  accessToken: string | undefined,
  idToken: string | undefined,
  fetchImpl: typeof fetch,
): Promise<AuthUser | null> {
  if (accessToken) {
    try {
      const res = await fetchImpl(GOOGLE_USERINFO_URL, {
        headers: { authorization: `Bearer ${accessToken}` },
      });
      if (res.ok) {
        const user = buildAuthUser(await res.json());
        if (user) {
          return user;
        }
      }
    } catch {
      // Fall back to id_token claims if userinfo is unreachable.
    }
  }
  return decodeIdTokenUser(idToken);
}

async function readAuthSession(request: Request, env: Env): Promise<AuthSessionPayload | null> {
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  if (!cookieKey) {
    return null;
  }
  const cookies = parseCookies(request.headers.get('cookie'));
  const token = cookies[AUTH_COOKIE] ?? cookies[LEGACY_AUTH_COOKIE];
  if (!token) {
    return null;
  }
  const payload = await decryptJson<AuthSessionPayload>(token, cookieKey);
  if (
    !payload ||
    typeof payload.refreshToken !== 'string' ||
    payload.refreshToken.length === 0 ||
    !payload.user ||
    typeof payload.user.email !== 'string' ||
    payload.user.email.length === 0
  ) {
    return null;
  }
  return payload;
}

export async function handleLogin(request: Request, env: Env): Promise<Response> {
  const clientId = readTrimmed(env.GOOGLE_CLIENT_ID);
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  if (!clientId || !cookieKey) {
    return authJson({ error: 'oauth_not_configured' }, 500);
  }

  const codeVerifier = generateRandomBase64Url(32);
  const state = generateRandomBase64Url(24);
  const redirectUri = resolveRedirectUri(request, env);
  const codeChallenge = await computePkceChallenge(codeVerifier);

  const statePayload: OAuthStatePayload = { state, codeVerifier, redirectUri };
  const encryptedState = await encryptJson(statePayload, cookieKey);
  const stateCookie = serializeCookie(OAUTH_STATE_COOKIE, encryptedState, {
    maxAge: STATE_MAX_AGE_SECONDS,
  });

  const authUrl = new URL(GOOGLE_AUTH_URL);
  authUrl.searchParams.set('client_id', clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', OAUTH_SCOPE);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('prompt', 'consent');
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', codeChallenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');

  return new Response(null, {
    status: 302,
    headers: {
      location: authUrl.toString(),
      'set-cookie': stateCookie,
      'cache-control': 'no-store',
    },
  });
}

async function exchangeAuthCode(
  code: string,
  stateData: OAuthStatePayload,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const body = new URLSearchParams({
    code,
    client_id: readTrimmed(env.GOOGLE_CLIENT_ID),
    client_secret: readTrimmed(env.GOOGLE_CLIENT_SECRET),
    redirect_uri: stateData.redirectUri,
    grant_type: 'authorization_code',
    code_verifier: stateData.codeVerifier,
  });

  return fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });
}

export async function handleCallback(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<Response> {
  const clientId = readTrimmed(env.GOOGLE_CLIENT_ID);
  const clientSecret = readTrimmed(env.GOOGLE_CLIENT_SECRET);
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  if (!clientId || !clientSecret || !cookieKey) {
    return authJson({ error: 'oauth_not_configured' }, 500);
  }

  const clearStates = clearStateCookies();
  const url = new URL(request.url);
  const cookies = parseCookies(request.headers.get('cookie'));
  const rawStateCookie = cookies[OAUTH_STATE_COOKIE];
  const savedState = rawStateCookie
    ? await decryptJson<OAuthStatePayload>(rawStateCookie, cookieKey)
    : null;

  const oauthError = url.searchParams.get('error');
  if (oauthError) {
    if (savedState?.mcpFlowId) {
      const mcpRes = await failMcpGoogleCallback(savedState.mcpFlowId, 'access_denied', env);
      if (mcpRes) {
        return mcpRes;
      }
    }
    return authJson({ error: 'oauth_error', message: oauthError }, 400, clearStates);
  }

  const code = url.searchParams.get('code');
  const state = url.searchParams.get('state');
  if (!code || !state) {
    return authJson(
      { error: 'invalid_callback', message: 'Missing code or state' },
      400,
      clearStates,
    );
  }

  if (!savedState || !constantTimeEqual(savedState.state, state)) {
    return authJson(
      { error: 'invalid_state', message: 'OAuth state validation failed' },
      400,
      clearStates,
    );
  }

  const tokenRes = await exchangeAuthCode(code, savedState, env, fetchImpl);
  if (!tokenRes.ok) {
    const details = await readGoogleOAuthError(tokenRes);
    return authJson({ error: 'token_exchange_failed', ...details }, 502, clearStates);
  }

  const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
  if (!tokenData.refresh_token) {
    return authJson({ error: 'missing_refresh_token' }, 400, clearStates);
  }

  const user = await fetchGoogleUser(tokenData.access_token, tokenData.id_token, fetchImpl);
  if (!user) {
    return authJson({ error: 'user_profile_unavailable' }, 502, clearStates);
  }

  if (savedState.mcpFlowId) {
    return completeMcpGoogleCallback({
      mcpFlowId: savedState.mcpFlowId,
      refreshToken: tokenData.refresh_token,
      user,
      env,
    });
  }

  const session: AuthSessionPayload = { refreshToken: tokenData.refresh_token, user };
  const encryptedSession = await encryptJson(session, cookieKey);
  const authCookie = serializeCookie(AUTH_COOKIE, encryptedSession, {
    maxAge: AUTH_MAX_AGE_SECONDS,
  });

  const headers = new Headers({ location: '/', 'cache-control': 'no-store' });
  headers.append('set-cookie', authCookie);
  for (const cookie of clearStates) {
    headers.append('set-cookie', cookie);
  }
  return new Response(null, { status: 302, headers });
}

export async function handleRefresh(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return authJson({ error: 'forbidden_cross_origin' }, 403);
  }
  const clientId = readTrimmed(env.GOOGLE_CLIENT_ID);
  const clientSecret = readTrimmed(env.GOOGLE_CLIENT_SECRET);
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  if (!clientId || !clientSecret || !cookieKey) {
    return authJson({ error: 'oauth_not_configured' }, 500);
  }

  const session = await readAuthSession(request, env);
  if (!session) {
    return authJson({ error: 'unauthenticated' }, 401);
  }

  const tokenRes = await fetchImpl(GOOGLE_TOKEN_URL, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: session.refreshToken,
      grant_type: 'refresh_token',
    }),
  });

  if (!tokenRes.ok) {
    if (tokenRes.status === 400 || tokenRes.status === 401) {
      return authJson({ error: 'refresh_revoked' }, 401, clearSessionCookies());
    }
    return authJson({ error: 'token_refresh_failed' }, 502);
  }

  const tokenData = (await tokenRes.json()) as GoogleTokenResponse;
  if (!tokenData.access_token) {
    return authJson({ error: 'invalid_token_response' }, 502);
  }

  const cookies: string[] = [];
  if (tokenData.refresh_token) {
    const updatedSession: AuthSessionPayload = {
      refreshToken: tokenData.refresh_token,
      user: session.user,
    };
    const encrypted = await encryptJson(updatedSession, cookieKey);
    cookies.push(serializeCookie(AUTH_COOKIE, encrypted, { maxAge: AUTH_MAX_AGE_SECONDS }));
  }

  return authJson(
    {
      accessToken: tokenData.access_token,
      expiresIn: typeof tokenData.expires_in === 'number' ? tokenData.expires_in : 3600,
      user: session.user,
    },
    200,
    cookies,
  );
}

export async function handleStatus(request: Request, env: Env): Promise<Response> {
  const session = await readAuthSession(request, env);
  if (!session) {
    return authJson({ authenticated: false, user: null }, 200);
  }
  return authJson({ authenticated: true, user: session.user }, 200);
}

export async function handleLogout(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return authJson({ error: 'forbidden_cross_origin' }, 403);
  }

  const session = await readAuthSession(request, env);
  if (session) {
    try {
      await fetchImpl(GOOGLE_REVOKE_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ token: session.refreshToken }),
      });
    } catch {
      // Best-effort revocation; local cookie clearing always succeeds.
    }
  }

  const res = authJson({ ok: true }, 200, [...clearSessionCookies(), ...clearStateCookies()]);
  // Only clear cookies; never include "storage" or "cache" since tasks live in IndexedDB.
  res.headers.set('Clear-Site-Data', '"cookies"');
  return res;
}
