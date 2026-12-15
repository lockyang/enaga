import { readTrimmed } from '../authHandlers';
import { computePkceChallenge, decryptJson, encryptJson, generateRandomBase64Url } from '../crypto';
import { sha256Hex } from '../pushAuth';
import type { AuthSessionPayload, Env } from '../types';
import { authenticateTokenClient, resolveOAuthClient } from './oauthClient';
import { mcpJson, oauthErrorJson } from './oauthMetadata';
import { callOAuthStore } from './oauthStore';
import {
  constantTimeEqual,
  isValidResourceUrl,
  MCP_ACCESS_TOKEN_PREFIX,
  MCP_ACCESS_TTL_SEC,
  MCP_REFRESH_TOKEN_PREFIX,
  MCP_REFRESH_TTL_SEC,
  normalizeResourceUrl,
  normalizeScopes,
  type McpAccessTokenPayload,
  type McpAuthContext,
  type McpCodeRecord,
  type McpGrantRecord,
  type McpRegisteredClient,
} from './oauthTypes';

async function mintAccessToken(params: {
  grantId: string;
  clientId: string;
  credentials: AuthSessionPayload;
  scope: string;
  resource: string;
  cookieKey: string;
  now: number;
}): Promise<string> {
  const scopes = normalizeScopes(params.scope) ?? ['tasks:read'];
  const payload: McpAccessTokenPayload = {
    kind: 'mcp_access',
    grantId: params.grantId,
    clientId: params.clientId,
    user: params.credentials.user,
    refreshToken: params.credentials.refreshToken,
    scopes,
    resource: params.resource,
    iat: params.now,
    exp: params.now + MCP_ACCESS_TTL_SEC * 1000,
  };
  return `${MCP_ACCESS_TOKEN_PREFIX}${await encryptJson(payload, params.cookieKey)}`;
}

async function handleAuthorizationCodeGrant(
  form: URLSearchParams,
  client: McpRegisteredClient,
  origin: string,
  env: Env,
): Promise<Response> {
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  const rawCode = form.get('code')?.trim() ?? '';
  const redirectUri = form.get('redirect_uri')?.trim() ?? '';
  const codeVerifier = form.get('code_verifier')?.trim() ?? '';
  if (!rawCode || !redirectUri || !codeVerifier) {
    return oauthErrorJson('invalid_request', 'Missing code, redirect_uri, or code_verifier');
  }

  const now = Date.now();
  const codeHash = await sha256Hex(rawCode);
  const consumed = await callOAuthStore<{ ok: boolean; error?: string; code?: McpCodeRecord }>(
    env,
    '/codes/consume',
    'POST',
    { codeHash, now },
  );
  if (!consumed.ok || !consumed.code) {
    return oauthErrorJson('invalid_grant', 'Authorization code is invalid, expired, or reused');
  }

  const record = consumed.code;
  if (record.clientId !== client.clientId || record.redirectUri !== redirectUri) {
    return oauthErrorJson('invalid_grant', 'Client or redirect_uri mismatch');
  }

  const rawResource = form.get('resource')?.trim();
  if (rawResource) {
    if (!isValidResourceUrl(rawResource, origin)) {
      return oauthErrorJson('invalid_target', 'Invalid resource indicator');
    }
    const normalized = normalizeResourceUrl(rawResource);
    if (normalized !== record.resource) {
      return oauthErrorJson('invalid_grant', 'Resource indicator mismatch');
    }
  }

  const computedChallenge = await computePkceChallenge(codeVerifier);
  if (!constantTimeEqual(computedChallenge, record.codeChallenge)) {
    return oauthErrorJson('invalid_grant', 'PKCE code_verifier verification failed');
  }

  const credentials = await decryptJson<AuthSessionPayload>(record.encryptedCredentials, cookieKey);
  if (!credentials?.refreshToken || !credentials.user?.email) {
    return oauthErrorJson('server_error', 'Stored grant credentials could not be decrypted', 500);
  }

  const grantId = generateRandomBase64Url(18);
  const rawRefreshToken = `${MCP_REFRESH_TOKEN_PREFIX}${generateRandomBase64Url(32)}`;
  const refreshTokenHash = await sha256Hex(rawRefreshToken);

  const grant: McpGrantRecord = {
    grantId,
    clientId: client.clientId,
    userEmail: credentials.user.email,
    scope: record.scope,
    resource: record.resource,
    encryptedCredentials: record.encryptedCredentials,
    createdAt: now,
    revokedAt: null,
  };
  await callOAuthStore(env, '/grants', 'POST', {
    grant,
    refreshTokenHash,
    refreshExpiresAt: now + MCP_REFRESH_TTL_SEC * 1000,
    codeHash,
    now,
  });

  const accessToken = await mintAccessToken({
    grantId,
    clientId: client.clientId,
    credentials,
    scope: record.scope,
    resource: record.resource,
    cookieKey,
    now,
  });

  return mcpJson(
    {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: MCP_ACCESS_TTL_SEC,
      refresh_token: rawRefreshToken,
      scope: record.scope,
    },
    200,
    { pragma: 'no-cache' },
  );
}

async function handleRefreshTokenGrant(
  form: URLSearchParams,
  client: McpRegisteredClient,
  origin: string,
  env: Env,
): Promise<Response> {
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  const rawRefresh = form.get('refresh_token')?.trim() ?? '';
  if (!rawRefresh) {
    return oauthErrorJson('invalid_request', 'Missing refresh_token');
  }

  const rawResource = form.get('resource')?.trim();
  if (rawResource && !isValidResourceUrl(rawResource, origin)) {
    return oauthErrorJson('invalid_target', 'Invalid resource indicator');
  }

  const now = Date.now();
  const newRawRefresh = `${MCP_REFRESH_TOKEN_PREFIX}${generateRandomBase64Url(32)}`;
  const rotated = await callOAuthStore<{ ok: boolean; error?: string; grant?: McpGrantRecord }>(
    env,
    '/refresh/rotate',
    'POST',
    {
      tokenHash: await sha256Hex(rawRefresh),
      clientId: client.clientId,
      newTokenHash: await sha256Hex(newRawRefresh),
      newExpiresAt: now + MCP_REFRESH_TTL_SEC * 1000,
      now,
    },
  );
  if (!rotated.ok || !rotated.grant) {
    return oauthErrorJson('invalid_grant', 'Refresh token is invalid, expired, or revoked');
  }

  if (rawResource && normalizeResourceUrl(rawResource) !== rotated.grant.resource) {
    return oauthErrorJson('invalid_grant', 'Resource indicator mismatch');
  }

  let effectiveScope = rotated.grant.scope;
  const requestedScope = form.get('scope')?.trim();
  if (requestedScope) {
    const requested = normalizeScopes(requestedScope);
    const granted = normalizeScopes(rotated.grant.scope) ?? [];
    if (!requested || requested.some((s) => !granted.includes(s))) {
      return oauthErrorJson('invalid_scope', 'Requested scope exceeds original grant');
    }
    effectiveScope = requested.join(' ');
  }

  const credentials = await decryptJson<AuthSessionPayload>(
    rotated.grant.encryptedCredentials,
    cookieKey,
  );
  if (!credentials?.refreshToken || !credentials.user?.email) {
    return oauthErrorJson('server_error', 'Stored grant credentials could not be decrypted', 500);
  }

  const accessToken = await mintAccessToken({
    grantId: rotated.grant.grantId,
    clientId: client.clientId,
    credentials,
    scope: effectiveScope,
    resource: rotated.grant.resource,
    cookieKey,
    now,
  });

  return mcpJson(
    {
      access_token: accessToken,
      token_type: 'Bearer',
      expires_in: MCP_ACCESS_TTL_SEC,
      refresh_token: newRawRefresh,
      scope: effectiveScope,
    },
    200,
    { pragma: 'no-cache' },
  );
}

export async function handleTokenRequest(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  if (!readTrimmed(env.COOKIE_ENCRYPTION_KEY) || !env.MCP_OAUTH_STORE) {
    return oauthErrorJson('server_error', 'OAuth 2.1 prerequisites are missing', 500);
  }

  const form = new URLSearchParams(await request.text());
  const auth = await authenticateTokenClient(request, form, env, fetchImpl);
  if ('error' in auth) {
    return auth.error;
  }

  const grantType = form.get('grant_type')?.trim() ?? '';
  const origin = new URL(request.url).origin;
  if (grantType === 'authorization_code') {
    return handleAuthorizationCodeGrant(form, auth.client, origin, env);
  }
  if (grantType === 'refresh_token') {
    return handleRefreshTokenGrant(form, auth.client, origin, env);
  }
  return oauthErrorJson('unsupported_grant_type', 'Unsupported grant_type');
}

async function resolveRevokeTarget(
  token: string,
  cookieKey: string,
): Promise<{ grantId?: string; refreshTokenHash?: string } | null> {
  if (token.startsWith(MCP_ACCESS_TOKEN_PREFIX) && cookieKey) {
    const decrypted = await decryptJson<McpAccessTokenPayload>(
      token.slice(MCP_ACCESS_TOKEN_PREFIX.length),
      cookieKey,
    );
    if (decrypted?.kind === 'mcp_access' && decrypted.grantId) {
      return { grantId: decrypted.grantId };
    }
    return null;
  }
  return { refreshTokenHash: await sha256Hex(token) };
}

export async function handleRevokeRequest(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  if (!env.MCP_OAUTH_STORE) {
    return mcpJson({ ok: true }, 200);
  }

  const form = new URLSearchParams(await request.text());
  const authHeader = request.headers.get('authorization')?.trim() ?? '';
  const hasCredentials =
    authHeader.toLowerCase().startsWith('basic ') ||
    form.has('client_id') ||
    form.has('client_secret');

  let callerClient: McpRegisteredClient | null = null;
  if (hasCredentials) {
    const auth = await authenticateTokenClient(request, form, env, fetchImpl);
    if ('error' in auth) {
      return auth.error;
    }
    callerClient = auth.client;
  }

  const token = form.get('token')?.trim() ?? '';
  if (!token) {
    return oauthErrorJson('invalid_request', 'Missing token');
  }

  const lookupPayload = await resolveRevokeTarget(token, cookieKey);
  if (!lookupPayload) {
    return mcpJson({ ok: true }, 200);
  }

  const grant = await callOAuthStore<{ grantId: string | null; clientId: string | null }>(
    env,
    '/grants/lookup',
    'POST',
    lookupPayload,
  );
  if (!grant.grantId || !grant.clientId) {
    return mcpJson({ ok: true }, 200);
  }

  const registeredClient = await resolveOAuthClient(grant.clientId, env, fetchImpl);
  if (!registeredClient || registeredClient.tokenEndpointAuthMethod !== 'none') {
    if (!callerClient || callerClient.clientId !== grant.clientId) {
      return oauthErrorJson(
        'invalid_client',
        'Client authentication required to revoke token',
        401,
      );
    }
  } else if (callerClient && callerClient.clientId !== grant.clientId) {
    return mcpJson({ ok: true }, 200);
  }

  await callOAuthStore(env, '/grants/revoke', 'POST', {
    grantId: grant.grantId,
    now: Date.now(),
  });
  return mcpJson({ ok: true }, 200);
}

export async function verifyMcpBearerToken(
  request: Request,
  env: Env,
): Promise<{ ok: true; auth: McpAuthContext } | { ok: false; reason: 'missing' | 'invalid' }> {
  const header = request.headers.get('authorization')?.trim() ?? '';
  if (!header) {
    return { ok: false, reason: 'missing' };
  }
  if (!header.toLowerCase().startsWith('bearer ')) {
    return { ok: false, reason: 'invalid' };
  }

  const rawToken = header.slice(7).trim();
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  if (!rawToken.startsWith(MCP_ACCESS_TOKEN_PREFIX) || !cookieKey || !env.MCP_OAUTH_STORE) {
    return { ok: false, reason: 'invalid' };
  }

  const payload = await decryptJson<McpAccessTokenPayload>(
    rawToken.slice(MCP_ACCESS_TOKEN_PREFIX.length),
    cookieKey,
  );
  if (
    !payload ||
    payload.kind !== 'mcp_access' ||
    typeof payload.grantId !== 'string' ||
    typeof payload.exp !== 'number' ||
    payload.exp <= Date.now() ||
    !payload.refreshToken ||
    !payload.user?.email
  ) {
    return { ok: false, reason: 'invalid' };
  }

  const origin = new URL(request.url).origin;
  if (!isValidResourceUrl(payload.resource, origin)) {
    return { ok: false, reason: 'invalid' };
  }

  const grantStatus = await callOAuthStore<{ active: boolean }>(
    env,
    `/grants/active?id=${encodeURIComponent(payload.grantId)}`,
    'GET',
  );
  if (!grantStatus.active) {
    return { ok: false, reason: 'invalid' };
  }

  return {
    ok: true,
    auth: {
      grantId: payload.grantId,
      clientId: payload.clientId,
      user: payload.user,
      refreshToken: payload.refreshToken,
      scopes: payload.scopes,
      resource: payload.resource,
    },
  };
}
