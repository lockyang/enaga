import type { Env } from '../types';
import { handleAuthorizeGet, handleAuthorizePost } from './oauthAuthorize';
import { handleClientRegistration } from './oauthClient';
import {
  handleAuthorizationServerMetadata,
  handleMcpOptions,
  handleProtectedResourceMetadata,
  mcpJson,
} from './oauthMetadata';
import { handleRevokeRequest, handleTokenRequest } from './oauthToken';

function methodNotAllowed(allowed: string): Response {
  return mcpJson({ error: 'invalid_request', error_description: 'Method not allowed' }, 405, {
    allow: allowed,
  });
}

export async function handleMcpOAuthRequest(
  request: Request,
  env: Env,
  fetchImpl: typeof fetch = fetch,
): Promise<Response> {
  const { pathname } = new URL(request.url);
  const method = request.method.toUpperCase();

  if (method === 'OPTIONS') {
    return handleMcpOptions();
  }

  switch (pathname) {
    case '/.well-known/oauth-protected-resource':
    case '/.well-known/oauth-protected-resource/mcp':
      return method === 'GET' ? handleProtectedResourceMetadata(request) : methodNotAllowed('GET');
    case '/.well-known/oauth-authorization-server':
    case '/.well-known/openid-configuration':
      return method === 'GET'
        ? handleAuthorizationServerMetadata(request)
        : methodNotAllowed('GET');
    case '/oauth/register':
      return method === 'POST'
        ? handleClientRegistration(request, env)
        : methodNotAllowed('POST, OPTIONS');
    case '/oauth/authorize':
      if (method === 'GET') return handleAuthorizeGet(request, env, fetchImpl);
      if (method === 'POST') return handleAuthorizePost(request, env);
      return methodNotAllowed('GET, POST');
    case '/oauth/token':
      return method === 'POST'
        ? handleTokenRequest(request, env, fetchImpl)
        : methodNotAllowed('POST, OPTIONS');
    case '/oauth/revoke':
      return method === 'POST'
        ? handleRevokeRequest(request, env)
        : methodNotAllowed('POST, OPTIONS');
    default:
      return mcpJson({ error: 'not_found' }, 404);
  }
}
