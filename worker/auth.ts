import {
  authJson,
  handleCallback,
  handleLogin,
  handleLogout,
  handleRefresh,
  handleStatus,
} from './authHandlers';
import { handleMintAuthPushToken } from './pushAuth';
import type { Env } from './types';

function methodNotAllowed(allowed: string): Response {
  const res = authJson({ error: 'method_not_allowed' }, 405);
  res.headers.set('allow', allowed);
  return res;
}

/**
 * Handles all `/api/auth/*` OAuth proxy routes using stateless AES-256-GCM cookies.
 */
export async function handleAuthRequest(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  const method = request.method.toUpperCase();

  switch (pathname) {
    case '/api/auth/login':
      return method === 'GET' ? handleLogin(request, env) : methodNotAllowed('GET');
    case '/api/auth/callback':
      return method === 'GET' ? handleCallback(request, env, fetchImpl) : methodNotAllowed('GET');
    case '/api/auth/refresh':
      return method === 'POST' ? handleRefresh(request, env, fetchImpl) : methodNotAllowed('POST');
    case '/api/auth/status':
      return method === 'GET' ? handleStatus(request, env) : methodNotAllowed('GET');
    case '/api/auth/logout':
      return method === 'POST' ? handleLogout(request, env, fetchImpl) : methodNotAllowed('POST');
    case '/api/auth/push-token':
      return method === 'POST' ? handleMintAuthPushToken(request, env) : methodNotAllowed('POST');
    default:
      return authJson({ error: 'not_found' }, 404);
  }
}
