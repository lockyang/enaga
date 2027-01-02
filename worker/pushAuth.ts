import { AUTH_COOKIE, LEGACY_AUTH_COOKIE, isSameOriginRequest } from './authHandlers';
import { decryptJson, encryptJson, parseCookies, serializeCookie } from './crypto';
import type { AuthSessionPayload, Env } from './types';

export const PUSH_TOKEN_COOKIE = 'enaga_push_token';
export const PUSH_TOKEN_HEADER = 'x-enaga-push-token';
export const PUSH_COOKIE_MAX_AGE_SECONDS = 15_552_000;

export type PushOwnerKind = 'user' | 'device';

export interface PushOwnerTokenPayload {
  ownerKey: string;
  kind: PushOwnerKind;
  iat: number;
}

export interface SnoozeTokenPayload {
  ownerKey: string;
  taskId: string;
  title: string;
  url: string;
  offsetMinutes: number;
  exp: number;
}

export function pushJson(payload: unknown, status: number, cookies: string[] = []): Response {
  const headers = new Headers({
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
  });
  for (const cookie of cookies) {
    headers.append('set-cookie', cookie);
  }
  return new Response(JSON.stringify(payload), { status, headers });
}

export function createPushSessionCookie(token: string): string {
  return serializeCookie(PUSH_TOKEN_COOKIE, token, {
    path: '/api/push',
    maxAge: PUSH_COOKIE_MAX_AGE_SECONDS,
    httpOnly: true,
    secure: true,
    sameSite: 'Lax',
  });
}

export async function sha256Hex(input: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(input));
  const bytes = new Uint8Array(digest);
  let hex = '';
  for (const byte of bytes) {
    hex += byte.toString(16).padStart(2, '0');
  }
  return hex;
}

/**
 * Encrypts a push owner token (`user:...` or `device:...`) with COOKIE_ENCRYPTION_KEY.
 */
export async function mintOwnerPushToken(
  ownerKey: string,
  kind: PushOwnerKind,
  secret: string,
): Promise<string> {
  const payload: PushOwnerTokenPayload = {
    ownerKey,
    kind,
    iat: Date.now(),
  };
  return encryptJson(payload, secret);
}

/**
 * Decrypts and validates a push owner token. Returns null if invalid or tampered.
 */
export async function verifyOwnerPushToken(
  token: string,
  secret: string,
): Promise<PushOwnerTokenPayload | null> {
  if (!token || !secret) {
    return null;
  }
  const payload = await decryptJson<PushOwnerTokenPayload>(token, secret);
  if (
    !payload ||
    typeof payload.ownerKey !== 'string' ||
    payload.ownerKey.length === 0 ||
    (payload.kind !== 'user' && payload.kind !== 'device') ||
    typeof payload.iat !== 'number' ||
    !Number.isFinite(payload.iat)
  ) {
    return null;
  }
  return payload;
}

/**
 * Encrypts a signed snooze action token embedded in Web Push notification payloads.
 */
export async function mintSnoozeToken(
  payload: SnoozeTokenPayload,
  secret: string,
): Promise<string> {
  return encryptJson(payload, secret);
}

/**
 * Decrypts and validates a snooze token, rejecting expired or malformed tokens.
 */
export async function verifySnoozeToken(
  token: string,
  secret: string,
): Promise<SnoozeTokenPayload | null> {
  if (!token || !secret) {
    return null;
  }
  const payload = await decryptJson<SnoozeTokenPayload>(token, secret);
  if (
    !payload ||
    typeof payload.ownerKey !== 'string' ||
    payload.ownerKey.length === 0 ||
    typeof payload.taskId !== 'string' ||
    payload.taskId.length === 0 ||
    typeof payload.title !== 'string' ||
    typeof payload.url !== 'string' ||
    typeof payload.offsetMinutes !== 'number' ||
    !Number.isFinite(payload.offsetMinutes) ||
    typeof payload.exp !== 'number' ||
    payload.exp <= Date.now()
  ) {
    return null;
  }
  return payload;
}

/**
 * Resolves the push scheduler owner from `X-Enaga-Push-Token` header or `enaga_push_token` cookie.
 */
export async function resolvePushOwner(
  request: Request,
  env: Env,
): Promise<PushOwnerTokenPayload | null> {
  const secret = env.COOKIE_ENCRYPTION_KEY;
  if (!secret) {
    return null;
  }
  const headerToken = request.headers.get(PUSH_TOKEN_HEADER)?.trim();
  if (headerToken) {
    const verified = await verifyOwnerPushToken(headerToken, secret);
    if (verified) {
      return verified;
    }
  }
  const cookies = parseCookies(request.headers.get('cookie'));
  const cookieToken = cookies[PUSH_TOKEN_COOKIE];
  if (!cookieToken) {
    return null;
  }
  return verifyOwnerPushToken(cookieToken, secret);
}

/**
 * Resolves a user-scoped push owner from the authenticated OAuth cookie, if present and valid.
 */
export async function resolveAuthenticatedPushOwner(
  request: Request,
  env: Env,
): Promise<PushOwnerTokenPayload | null> {
  if (!env.COOKIE_ENCRYPTION_KEY) {
    return null;
  }
  const cookies = parseCookies(request.headers.get('cookie'));
  const rawAuth = cookies[AUTH_COOKIE] ?? cookies[LEGACY_AUTH_COOKIE];
  if (!rawAuth) {
    return null;
  }
  const session = await decryptJson<AuthSessionPayload>(rawAuth, env.COOKIE_ENCRYPTION_KEY);
  const email = session?.user?.email?.trim().toLowerCase();
  if (!session?.refreshToken || !email) {
    return null;
  }
  const digest = await sha256Hex(email);
  return { ownerKey: `user:${digest.slice(0, 32)}`, kind: 'user', iat: Date.now() };
}

/**
 * Mints a user-scoped push token from an authenticated `enaga_auth` session cookie.
 */
export async function handleMintAuthPushToken(request: Request, env: Env): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return pushJson({ error: 'forbidden_cross_origin' }, 403);
  }
  if (!env.COOKIE_ENCRYPTION_KEY) {
    return pushJson({ error: 'oauth_not_configured' }, 500);
  }
  const owner = await resolveAuthenticatedPushOwner(request, env);
  if (!owner) {
    return pushJson({ error: 'unauthenticated' }, 401);
  }
  const pushToken = await mintOwnerPushToken(owner.ownerKey, owner.kind, env.COOKIE_ENCRYPTION_KEY);
  return pushJson({ ok: true, ownerType: 'user', pushToken }, 200, [
    createPushSessionCookie(pushToken),
  ]);
}
