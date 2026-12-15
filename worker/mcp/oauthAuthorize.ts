import {
  GOOGLE_AUTH_URL,
  OAUTH_SCOPE,
  OAUTH_STATE_COOKIE,
  readTrimmed,
  resolveRedirectUri,
  STATE_MAX_AGE_SECONDS,
} from '../authHandlers';
import {
  computePkceChallenge,
  decryptJson,
  encryptJson,
  generateRandomBase64Url,
  parseCookies,
  serializeCookie,
} from '../crypto';
import type { Env, OAuthStatePayload } from '../types';
import { resolveOAuthClient } from './oauthClient';
import { callOAuthStore } from './oauthStore';
import {
  constantTimeEqual,
  isValidResourceUrl,
  MCP_CONSENT_COOKIE,
  MCP_FLOW_TTL_SEC,
  normalizeResourceUrl,
  normalizeScopes,
  type McpConsentCookiePayload,
  type McpPendingFlow,
} from './oauthTypes';

const CONSENT_CSP =
  "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; object-src 'none'; frame-ancestors 'none'";

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function htmlResponse(html: string, status: number, cookies: string[] = []): Response {
  const headers = new Headers({
    'content-type': 'text/html; charset=utf-8',
    'cache-control': 'no-store',
    'content-security-policy': CONSENT_CSP,
  });
  for (const cookie of cookies) {
    headers.append('set-cookie', cookie);
  }
  return new Response(html, { status, headers });
}

function redirectWithError(
  redirectUri: string,
  error: string,
  description: string,
  state: string | null,
  extraCookies: string[] = [],
): Response {
  const target = new URL(redirectUri);
  target.searchParams.set('error', error);
  target.searchParams.set('error_description', description);
  if (state !== null && state.length > 0) {
    target.searchParams.set('state', state);
  }
  const headers = new Headers({ location: target.toString(), 'cache-control': 'no-store' });
  for (const cookie of extraCookies) {
    headers.append('set-cookie', cookie);
  }
  return new Response(null, { status: 302, headers });
}

function renderErrorPage(title: string, message: string, status = 400): Response {
  return htmlResponse(
    `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(title)}</title><style>body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px}.card{max-width:440px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:24px;box-shadow:0 8px 24px rgba(15,23,42,.06)}h1{margin:0 0 8px;font-size:18px}p{margin:0;font-size:14px;line-height:1.5;color:#475569}</style></head><body><main class="card"><h1>${escapeHtml(title)}</h1><p>${escapeHtml(message)}</p></main></body></html>`,
    status,
  );
}

function renderConsentPage(payload: McpConsentCookiePayload): string {
  const scopeItems = payload.scope
    .split(/\s+/)
    .map((s) =>
      s === 'tasks:write'
        ? '<li><strong>tasks:write</strong> — Create, edit, complete, and organize tasks, lists, and habits</li>'
        : '<li><strong>tasks:read</strong> — Read your tasks, lists, tags, agenda, and habits</li>',
    )
    .join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Authorize Enaga MCP</title><style>body{font-family:system-ui,-apple-system,sans-serif;background:#f8fafc;color:#0f172a;display:grid;place-items:center;min-height:100vh;margin:0;padding:16px}.card{max-width:440px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:24px;box-shadow:0 10px 30px rgba(15,23,42,.07)}h1{margin:0 0 8px;font-size:19px}p{margin:0 0 12px;font-size:14px;line-height:1.5;color:#475569}.meta{background:#f1f5f9;border-radius:10px;padding:10px 12px;font-size:12px;color:#334155;margin-bottom:14px;word-break:break-all}ul{margin:0 0 18px;padding-left:18px;font-size:13px;line-height:1.5;color:#1e293b}.actions{display:flex;gap:10px}button{flex:1;padding:10px 14px;border-radius:10px;border:1px solid #cbd5e1;font-size:14px;font-weight:600;cursor:pointer}.deny{background:#fff;color:#334155}.allow{background:#3f74b8;border-color:#3f74b8;color:#fff}</style></head><body><main class="card"><h1>Connect ${escapeHtml(payload.clientName)} to Enaga</h1><p>This AI client is requesting access to your Enaga tasks stored in Google Drive.</p><div class="meta"><div><strong>Client ID:</strong> ${escapeHtml(payload.clientId)}</div><div><strong>Redirect URI:</strong> ${escapeHtml(payload.redirectUri)}</div></div><ul>${scopeItems}</ul><form method="POST" action="/oauth/authorize" class="actions"><input type="hidden" name="csrf_token" value="${escapeHtml(payload.csrfToken)}"><button type="submit" name="decision" value="deny" class="deny">Deny</button><button type="submit" name="decision" value="approve" class="allow">Continue with Google</button></form></main></body></html>`;
}

export async function handleAuthorizeGet(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  const clientId = readTrimmed(env.GOOGLE_CLIENT_ID);
  if (!cookieKey || !clientId || !env.MCP_OAUTH_STORE) {
    return renderErrorPage('Server Not Configured', 'OAuth 2.1 prerequisites are missing.', 500);
  }

  const url = new URL(request.url);
  const reqClientId = url.searchParams.get('client_id')?.trim() ?? '';
  const redirectUri = url.searchParams.get('redirect_uri')?.trim() ?? '';
  const client = await resolveOAuthClient(reqClientId, env, fetchImpl);
  if (!client || !redirectUri || !client.redirectUris.includes(redirectUri)) {
    return renderErrorPage(
      'Invalid Client or Redirect URI',
      'The requested client_id or redirect_uri is not registered or allowed.',
    );
  }

  const state = url.searchParams.get('state');
  if (url.searchParams.get('response_type') !== 'code') {
    return redirectWithError(
      redirectUri,
      'unsupported_response_type',
      'Only response_type=code is supported',
      state,
    );
  }

  const codeChallenge = url.searchParams.get('code_challenge')?.trim() ?? '';
  const method = url.searchParams.get('code_challenge_method')?.trim() ?? '';
  if (method !== 'S256' || !/^[A-Za-z0-9_-]{43,128}$/.test(codeChallenge)) {
    return redirectWithError(
      redirectUri,
      'invalid_request',
      'PKCE with code_challenge_method=S256 is required',
      state,
    );
  }

  const scopes = normalizeScopes(url.searchParams.get('scope'));
  if (!scopes) {
    return redirectWithError(redirectUri, 'invalid_scope', 'Unsupported scope requested', state);
  }

  const rawResource = url.searchParams.get('resource')?.trim();
  const origin = url.origin;
  if (rawResource && !isValidResourceUrl(rawResource, origin)) {
    return redirectWithError(redirectUri, 'invalid_target', 'Invalid resource indicator', state);
  }
  const resource = rawResource
    ? (normalizeResourceUrl(rawResource) ?? `${origin}/mcp`)
    : `${origin}/mcp`;

  const consentPayload: McpConsentCookiePayload = {
    csrfToken: generateRandomBase64Url(24),
    clientId: client.clientId,
    clientName: client.clientName,
    redirectUri,
    state,
    codeChallenge,
    scope: scopes.join(' '),
    resource,
    expiresAt: Date.now() + MCP_FLOW_TTL_SEC * 1000,
  };
  const encrypted = await encryptJson(consentPayload, cookieKey);
  const cookie = serializeCookie(MCP_CONSENT_COOKIE, encrypted, {
    path: '/oauth',
    maxAge: MCP_FLOW_TTL_SEC,
  });
  return htmlResponse(renderConsentPage(consentPayload), 200, [cookie]);
}

export async function handleAuthorizePost(request: Request, env: Env): Promise<Response> {
  const cookieKey = readTrimmed(env.COOKIE_ENCRYPTION_KEY);
  const googleClientId = readTrimmed(env.GOOGLE_CLIENT_ID);
  if (!cookieKey || !googleClientId || !env.MCP_OAUTH_STORE) {
    return renderErrorPage('Server Not Configured', 'OAuth 2.1 prerequisites are missing.', 500);
  }

  const clearConsent = serializeCookie(MCP_CONSENT_COOKIE, '', { path: '/oauth', maxAge: 0 });
  const cookies = parseCookies(request.headers.get('cookie'));
  const rawCookie = cookies[MCP_CONSENT_COOKIE];
  const consent = rawCookie
    ? await decryptJson<McpConsentCookiePayload>(rawCookie, cookieKey)
    : null;
  if (!consent || consent.expiresAt <= Date.now()) {
    return htmlResponse(
      '<p>Authorization session expired. Please restart from your MCP client.</p>',
      400,
      [clearConsent],
    );
  }

  const bodyText = await request.text();
  const form = new URLSearchParams(bodyText);
  const csrf = form.get('csrf_token')?.trim() ?? '';
  if (!csrf || !constantTimeEqual(csrf, consent.csrfToken)) {
    return redirectWithError(
      consent.redirectUri,
      'access_denied',
      'CSRF validation failed',
      consent.state,
      [clearConsent],
    );
  }

  if (form.get('decision') !== 'approve') {
    return redirectWithError(
      consent.redirectUri,
      'access_denied',
      'The user denied the authorization request',
      consent.state,
      [clearConsent],
    );
  }

  const flowId = generateRandomBase64Url(24);
  const now = Date.now();
  const flow: McpPendingFlow = {
    flowId,
    clientId: consent.clientId,
    clientName: consent.clientName,
    redirectUri: consent.redirectUri,
    state: consent.state,
    codeChallenge: consent.codeChallenge,
    scope: consent.scope,
    resource: consent.resource,
    expiresAt: now + MCP_FLOW_TTL_SEC * 1000,
  };
  await callOAuthStore(env, '/flows', 'POST', { ...flow, now });

  const codeVerifier = generateRandomBase64Url(32);
  const googleState = generateRandomBase64Url(24);
  const googleRedirectUri = resolveRedirectUri(request, env);
  const googleChallenge = await computePkceChallenge(codeVerifier);
  const oauthState: OAuthStatePayload = {
    state: googleState,
    codeVerifier,
    redirectUri: googleRedirectUri,
    mcpFlowId: flowId,
  };
  const encryptedState = await encryptJson(oauthState, cookieKey);
  const stateCookie = serializeCookie(OAUTH_STATE_COOKIE, encryptedState, {
    maxAge: STATE_MAX_AGE_SECONDS,
  });

  const googleUrl = new URL(GOOGLE_AUTH_URL);
  googleUrl.searchParams.set('client_id', googleClientId);
  googleUrl.searchParams.set('redirect_uri', googleRedirectUri);
  googleUrl.searchParams.set('response_type', 'code');
  googleUrl.searchParams.set('scope', OAUTH_SCOPE);
  googleUrl.searchParams.set('access_type', 'offline');
  googleUrl.searchParams.set('prompt', 'consent');
  googleUrl.searchParams.set('state', googleState);
  googleUrl.searchParams.set('code_challenge', googleChallenge);
  googleUrl.searchParams.set('code_challenge_method', 'S256');

  const headers = new Headers({ location: googleUrl.toString(), 'cache-control': 'no-store' });
  headers.append('set-cookie', clearConsent);
  headers.append('set-cookie', stateCookie);
  return new Response(null, { status: 302, headers });
}
