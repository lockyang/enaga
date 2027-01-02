import { isSameOriginRequest } from './authHandlers';
import {
  createPushSessionCookie,
  mintOwnerPushToken,
  pushJson,
  resolveAuthenticatedPushOwner,
  resolvePushOwner,
  verifySnoozeToken,
} from './pushAuth';
import type { Env } from './types';

function methodNotAllowed(allowed: string): Response {
  const res = pushJson({ error: 'method_not_allowed' }, 405);
  res.headers.set('allow', allowed);
  return res;
}

async function forwardToScheduler(
  env: Env,
  ownerKey: string,
  origin: string,
  targetPath: string,
  method: string,
  bodyText?: string,
): Promise<Response> {
  if (!env.PUSH_SCHEDULER) {
    return pushJson({ error: 'push_scheduler_unavailable' }, 503);
  }
  const id = env.PUSH_SCHEDULER.idFromName(ownerKey);
  const stub = env.PUSH_SCHEDULER.get(id);
  const headers = new Headers({
    'x-owner-key': ownerKey,
    'x-origin': origin,
  });
  if (bodyText !== undefined) {
    headers.set('content-type', 'application/json; charset=utf-8');
  }
  const init: RequestInit =
    bodyText !== undefined ? { method, headers, body: bodyText } : { method, headers };
  const res = await stub.fetch(`https://push-scheduler.internal${targetPath}`, init as never);
  return res as unknown as Response;
}

function hasSameOriginBrowserSignal(request: Request): boolean {
  if (!isSameOriginRequest(request)) {
    return false;
  }
  return Boolean(
    request.headers.get('origin')?.trim() ||
    request.headers.get('referer')?.trim() ||
    request.headers.get('sec-fetch-site') === 'same-origin',
  );
}

async function handlePushSession(request: Request, env: Env): Promise<Response> {
  if (!hasSameOriginBrowserSignal(request)) {
    return pushJson({ error: 'forbidden_cross_origin' }, 403);
  }
  if (!env.COOKIE_ENCRYPTION_KEY) {
    return pushJson({ error: 'push_not_configured' }, 500);
  }
  const existing =
    (await resolveAuthenticatedPushOwner(request, env)) ?? (await resolvePushOwner(request, env));
  const ownerKey = existing ? existing.ownerKey : `device:${crypto.randomUUID()}`;
  const kind = existing ? existing.kind : 'device';
  const pushToken = await mintOwnerPushToken(ownerKey, kind, env.COOKIE_ENCRYPTION_KEY);
  return pushJson({ ok: true, ownerType: kind, pushToken }, 200, [
    createPushSessionCookie(pushToken),
  ]);
}

async function handlePushSnooze(request: Request, env: Env): Promise<Response> {
  if (!env.COOKIE_ENCRYPTION_KEY) {
    return pushJson({ error: 'push_not_configured' }, 500);
  }
  const body = (await request.json().catch(() => null)) as {
    snoozeToken?: string;
    minutes?: number;
  } | null;
  const snoozeToken = typeof body?.snoozeToken === 'string' ? body.snoozeToken.trim() : '';
  const verified = await verifySnoozeToken(snoozeToken, env.COOKIE_ENCRYPTION_KEY);
  if (!verified) {
    return pushJson({ error: 'invalid_snooze_token' }, 401);
  }
  const origin = new URL(request.url).origin;
  return forwardToScheduler(
    env,
    verified.ownerKey,
    origin,
    '/snooze',
    'POST',
    JSON.stringify({
      taskId: verified.taskId,
      title: verified.title,
      url: verified.url,
      offsetMinutes: verified.offsetMinutes,
      minutes: body?.minutes,
    }),
  );
}

async function handleProtectedPushRoute(
  request: Request,
  env: Env,
  targetPath: string,
): Promise<Response> {
  if (!isSameOriginRequest(request)) {
    return pushJson({ error: 'forbidden_cross_origin' }, 403);
  }
  const owner = await resolvePushOwner(request, env);
  if (!owner) {
    return pushJson({ error: 'push_session_required' }, 401);
  }
  const origin = new URL(request.url).origin;
  const method = request.method.toUpperCase();
  const bodyText = method === 'GET' ? undefined : await request.text();
  return forwardToScheduler(env, owner.ownerKey, origin, targetPath, method, bodyText);
}

/**
 * Handles all `/api/push/*` routes for VAPID discovery, push sessions, scheduling, and snooze.
 */
export async function handlePushRequest(request: Request, env: Env): Promise<Response> {
  const { pathname } = new URL(request.url);
  const method = request.method.toUpperCase();

  switch (pathname) {
    case '/api/push/vapid-key':
      return method === 'GET'
        ? pushJson(
            { configured: Boolean(env.VAPID_PUBLIC_KEY), publicKey: env.VAPID_PUBLIC_KEY ?? null },
            200,
          )
        : methodNotAllowed('GET');
    case '/api/push/session':
      return method === 'POST' ? handlePushSession(request, env) : methodNotAllowed('POST');
    case '/api/push/snooze':
      return method === 'POST' ? handlePushSnooze(request, env) : methodNotAllowed('POST');
    case '/api/push/subscribe':
      return method === 'POST'
        ? handleProtectedPushRoute(request, env, '/subscribe')
        : methodNotAllowed('POST');
    case '/api/push/unsubscribe':
      return method === 'POST'
        ? handleProtectedPushRoute(request, env, '/unsubscribe')
        : methodNotAllowed('POST');
    case '/api/push/config':
      if (method === 'GET' || method === 'PUT') {
        return handleProtectedPushRoute(request, env, '/config');
      }
      return methodNotAllowed('GET, PUT');
    case '/api/push/sync':
      return method === 'POST'
        ? handleProtectedPushRoute(request, env, '/sync')
        : methodNotAllowed('POST');
    case '/api/push/test':
      return method === 'POST'
        ? handleProtectedPushRoute(request, env, '/test')
        : methodNotAllowed('POST');
    default:
      return pushJson({ error: 'not_found' }, 404);
  }
}
