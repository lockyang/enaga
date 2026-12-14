import { generateRandomBase64Url } from '../crypto';
import { sha256Hex } from '../pushAuth';
import type { Env } from '../types';
import { mcpJson, oauthErrorJson } from './oauthMetadata';
import { callOAuthStore } from './oauthStore';
import {
  constantTimeEqual,
  MCP_CLIENT_ID_PREFIX,
  type McpRegisteredClient,
  type TokenEndpointAuthMethod,
} from './oauthTypes';

const ALLOWED_AUTH_METHODS = new Set<TokenEndpointAuthMethod>([
  'none',
  'client_secret_post',
  'client_secret_basic',
]);
const DISALLOWED_SCHEMES = new Set(['javascript:', 'data:', 'vbscript:', 'file:']);
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);
const CIMD_TIMEOUT_MS = 5000;

export function isAllowedRedirectUri(rawUri: string): boolean {
  if (!rawUri || rawUri.length > 2048 || rawUri.includes('#')) {
    return false;
  }
  try {
    const parsed = new URL(rawUri);
    if (parsed.protocol === 'https:') {
      return parsed.hostname.length > 0;
    }
    if (parsed.protocol === 'http:') {
      return LOOPBACK_HOSTS.has(parsed.hostname.toLowerCase());
    }
    if (DISALLOWED_SCHEMES.has(parsed.protocol)) {
      return false;
    }
    return /^[a-z][a-z0-9+.-]*:$/.test(parsed.protocol) && rawUri.includes('://');
  } catch {
    return false;
  }
}

function isSafeRemoteMetadataUrl(rawClientId: string): URL | null {
  try {
    const url = new URL(rawClientId);
    if (url.protocol !== 'https:' || url.pathname === '/' || url.hash) {
      return null;
    }
    const host = url.hostname.toLowerCase();
    if (
      LOOPBACK_HOSTS.has(host) ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      /^\d+\.\d+\.\d+\.\d+$/.test(host) ||
      host.includes(':')
    ) {
      return null;
    }
    return url;
  } catch {
    return null;
  }
}

function normalizeClientStrings(value: unknown, fallback: string[]): string[] | null {
  if (value === undefined) return fallback;
  if (!Array.isArray(value)) return null;
  const items: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string' || item.trim().length === 0) return null;
    items.push(item.trim());
  }
  return items;
}

export async function handleClientRegistration(request: Request, env: Env): Promise<Response> {
  if (!env.MCP_OAUTH_STORE) {
    return oauthErrorJson('server_error', 'OAuth store is not configured', 503);
  }
  const raw = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return oauthErrorJson('invalid_client_metadata', 'Expected JSON object body');
  }

  const redirectUris = normalizeClientStrings(raw.redirect_uris, []);
  if (!redirectUris || redirectUris.length === 0 || !redirectUris.every(isAllowedRedirectUri)) {
    return oauthErrorJson(
      'invalid_redirect_uri',
      'redirect_uris must be a non-empty array of valid redirect URIs',
    );
  }

  const rawAuthMethod =
    typeof raw.token_endpoint_auth_method === 'string'
      ? raw.token_endpoint_auth_method.trim()
      : 'none';
  if (!ALLOWED_AUTH_METHODS.has(rawAuthMethod as TokenEndpointAuthMethod)) {
    return oauthErrorJson('invalid_client_metadata', 'Unsupported token_endpoint_auth_method');
  }
  const authMethod = rawAuthMethod as TokenEndpointAuthMethod;

  const grantTypes = normalizeClientStrings(raw.grant_types, [
    'authorization_code',
    'refresh_token',
  ]);
  const responseTypes = normalizeClientStrings(raw.response_types, ['code']);
  if (!grantTypes || !responseTypes) {
    return oauthErrorJson('invalid_client_metadata', 'Invalid grant_types or response_types');
  }

  const clientName =
    typeof raw.client_name === 'string' && raw.client_name.trim().length > 0
      ? raw.client_name.trim().slice(0, 120)
      : 'MCP Client';
  const clientId = `${MCP_CLIENT_ID_PREFIX}${generateRandomBase64Url(16)}`;
  const rawSecret = authMethod === 'none' ? null : `enaga_cs_${generateRandomBase64Url(24)}`;
  const clientSecretHash = rawSecret ? await sha256Hex(rawSecret) : null;
  const createdAt = Math.floor(Date.now() / 1000);

  const client: McpRegisteredClient = {
    clientId,
    clientName,
    redirectUris,
    tokenEndpointAuthMethod: authMethod,
    clientSecretHash,
    grantTypes,
    responseTypes,
    createdAt,
  };
  await callOAuthStore(env, '/clients', 'POST', client);

  return mcpJson(
    {
      client_id: clientId,
      client_id_issued_at: createdAt,
      ...(rawSecret ? { client_secret: rawSecret, client_secret_expires_at: 0 } : {}),
      client_name: clientName,
      redirect_uris: redirectUris,
      token_endpoint_auth_method: authMethod,
      grant_types: grantTypes,
      response_types: responseTypes,
    },
    201,
  );
}

async function fetchCimdClient(
  clientUrl: URL,
  fetchImpl: typeof fetch,
): Promise<McpRegisteredClient | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), CIMD_TIMEOUT_MS);
  try {
    const res = await fetchImpl(clientUrl.toString(), {
      method: 'GET',
      headers: { accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const doc = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    if (!doc || doc.client_id !== clientUrl.toString()) return null;
    const redirectUris = normalizeClientStrings(doc.redirect_uris, []);
    if (!redirectUris || redirectUris.length === 0 || !redirectUris.every(isAllowedRedirectUri)) {
      return null;
    }
    return {
      clientId: clientUrl.toString(),
      clientName:
        typeof doc.client_name === 'string' && doc.client_name.trim().length > 0
          ? doc.client_name.trim().slice(0, 120)
          : clientUrl.hostname,
      redirectUris,
      tokenEndpointAuthMethod: 'none',
      clientSecretHash: null,
      grantTypes: ['authorization_code', 'refresh_token'],
      responseTypes: ['code'],
      createdAt: Math.floor(Date.now() / 1000),
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveOAuthClient(
  clientId: string,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<McpRegisteredClient | null> {
  if (!clientId) return null;
  const stored = await callOAuthStore<{ client: McpRegisteredClient | null }>(
    env,
    `/clients?id=${encodeURIComponent(clientId)}`,
    'GET',
  );
  if (stored.client) {
    return stored.client;
  }
  const cimdUrl = isSafeRemoteMetadataUrl(clientId);
  return cimdUrl ? fetchCimdClient(cimdUrl, fetchImpl) : null;
}

export async function authenticateTokenClient(
  request: Request,
  form: URLSearchParams,
  env: Env,
  fetchImpl: typeof fetch,
): Promise<{ client: McpRegisteredClient } | { error: Response }> {
  let clientId = form.get('client_id')?.trim() ?? '';
  let clientSecret = form.get('client_secret')?.trim() ?? '';

  const authHeader = request.headers.get('authorization')?.trim() ?? '';
  if (authHeader.toLowerCase().startsWith('basic ')) {
    try {
      const decoded = atob(authHeader.slice(6).trim());
      const colonIdx = decoded.indexOf(':');
      if (colonIdx <= 0) {
        return { error: oauthErrorJson('invalid_client', 'Malformed Basic credentials', 401) };
      }
      clientId = decodeURIComponent(decoded.slice(0, colonIdx));
      clientSecret = decodeURIComponent(decoded.slice(colonIdx + 1));
    } catch {
      return { error: oauthErrorJson('invalid_client', 'Invalid Basic authorization header', 401) };
    }
  }

  if (!clientId) {
    return { error: oauthErrorJson('invalid_client', 'Missing client_id', 401) };
  }
  const client = await resolveOAuthClient(clientId, env, fetchImpl);
  if (!client) {
    return { error: oauthErrorJson('invalid_client', 'Unknown client_id', 401) };
  }
  if (client.tokenEndpointAuthMethod !== 'none') {
    if (!clientSecret || !client.clientSecretHash) {
      return { error: oauthErrorJson('invalid_client', 'Missing client_secret', 401) };
    }
    const presentedHash = await sha256Hex(clientSecret);
    if (!constantTimeEqual(presentedHash, client.clientSecretHash)) {
      return { error: oauthErrorJson('invalid_client', 'Invalid client_secret', 401) };
    }
  }
  return { client };
}
