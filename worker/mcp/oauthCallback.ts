import { encryptJson, generateRandomBase64Url, serializeCookie } from '../crypto';
import { sha256Hex } from '../pushAuth';
import type { AuthUser, Env } from '../types';
import { callOAuthStore } from './oauthStore';
import { MCP_CODE_TTL_SEC, type McpCodeRecord, type McpPendingFlow } from './oauthTypes';

const LEGACY_OAUTH_STATE_COOKIE = 'enaga_oauth_state';
const OAUTH_STATE_COOKIE = '__Secure-enaga_oauth_state';

function clearGoogleStateCookies(): string[] {
  return [
    serializeCookie(OAUTH_STATE_COOKIE, '', { maxAge: 0 }),
    serializeCookie(LEGACY_OAUTH_STATE_COOKIE, '', { maxAge: 0 }),
  ];
}

export async function failMcpGoogleCallback(
  mcpFlowId: string,
  errorCode: string,
  env: Env,
): Promise<Response | null> {
  if (!env.MCP_OAUTH_STORE) return null;
  const res = await callOAuthStore<{ flow: McpPendingFlow | null }>(env, '/flows/consume', 'POST', {
    flowId: mcpFlowId,
    now: Date.now(),
  });
  if (!res.flow) return null;
  const target = new URL(res.flow.redirectUri);
  target.searchParams.set('error', errorCode);
  target.searchParams.set('error_description', 'Google authorization failed or was cancelled');
  if (res.flow.state !== null && res.flow.state.length > 0) {
    target.searchParams.set('state', res.flow.state);
  }
  const headers = new Headers({ location: target.toString(), 'cache-control': 'no-store' });
  for (const cookie of clearGoogleStateCookies()) {
    headers.append('set-cookie', cookie);
  }
  return new Response(null, { status: 302, headers });
}

export async function completeMcpGoogleCallback(params: {
  mcpFlowId: string;
  refreshToken: string;
  user: AuthUser;
  env: Env;
}): Promise<Response> {
  const { mcpFlowId, refreshToken, user, env } = params;
  const cookieKey = env.COOKIE_ENCRYPTION_KEY?.trim() ?? '';
  const now = Date.now();
  const res = await callOAuthStore<{ flow: McpPendingFlow | null }>(env, '/flows/consume', 'POST', {
    flowId: mcpFlowId,
    now,
  });
  if (!res.flow) {
    return new Response(
      '<!doctype html><html><body><h1>Authorization Expired</h1><p>The MCP authorization flow expired or was already completed.</p></body></html>',
      {
        status: 400,
        headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' },
      },
    );
  }

  const rawCode = generateRandomBase64Url(32);
  const codeHash = await sha256Hex(rawCode);
  const encryptedCredentials = await encryptJson({ refreshToken, user }, cookieKey);
  const codeRecord: McpCodeRecord = {
    codeHash,
    clientId: res.flow.clientId,
    redirectUri: res.flow.redirectUri,
    codeChallenge: res.flow.codeChallenge,
    scope: res.flow.scope,
    resource: res.flow.resource,
    encryptedCredentials,
    expiresAt: now + MCP_CODE_TTL_SEC * 1000,
    usedAt: null,
    grantId: null,
  };
  await callOAuthStore(env, '/codes', 'POST', { ...codeRecord, now });

  const target = new URL(res.flow.redirectUri);
  target.searchParams.set('code', rawCode);
  if (res.flow.state !== null && res.flow.state.length > 0) {
    target.searchParams.set('state', res.flow.state);
  }
  const headers = new Headers({ location: target.toString(), 'cache-control': 'no-store' });
  for (const cookie of clearGoogleStateCookies()) {
    headers.append('set-cookie', cookie);
  }
  return new Response(null, { status: 302, headers });
}
