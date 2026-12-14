import { MCP_SUPPORTED_SCOPES } from './oauthTypes';

export const MCP_CORS_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['Access-Control-Allow-Origin', '*'],
  ['Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS'],
  [
    'Access-Control-Allow-Headers',
    'Authorization, Content-Type, Accept, MCP-Protocol-Version, Mcp-Session-Id',
  ],
  ['Access-Control-Expose-Headers', 'WWW-Authenticate, MCP-Protocol-Version'],
  ['Access-Control-Max-Age', '86400'],
  ['Cross-Origin-Resource-Policy', 'cross-origin'],
];

export function withMcpCorsHeaders(headers: Headers): Headers {
  for (const [name, value] of MCP_CORS_HEADERS) {
    if (!headers.has(name)) {
      headers.set(name, value);
    }
  }
  return headers;
}

export function mcpJson(
  payload: unknown,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  const headers = withMcpCorsHeaders(
    new Headers({
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
      ...extraHeaders,
    }),
  );
  return new Response(JSON.stringify(payload), { status, headers });
}

export function oauthErrorJson(
  error: string,
  description: string,
  status = 400,
  extraHeaders: Record<string, string> = {},
): Response {
  return mcpJson({ error, error_description: description }, status, extraHeaders);
}

export function buildWwwAuthenticateHeader(
  origin: string,
  options?: { error?: string; description?: string; scope?: string },
): string {
  const parts = [`resource_metadata="${origin}/.well-known/oauth-protected-resource"`];
  if (options?.error) {
    parts.push(`error="${options.error.replaceAll('"', '')}"`);
  }
  if (options?.description) {
    parts.push(`error_description="${options.description.replaceAll('"', '')}"`);
  }
  if (options?.scope) {
    parts.push(`scope="${options.scope.replaceAll('"', '')}"`);
  }
  return `Bearer ${parts.join(', ')}`;
}

export function handleMcpOptions(): Response {
  const headers = withMcpCorsHeaders(new Headers());
  return new Response(null, { status: 204, headers });
}

export function handleProtectedResourceMetadata(request: Request): Response {
  const origin = new URL(request.url).origin;
  return mcpJson(
    {
      resource: `${origin}/mcp`,
      authorization_servers: [origin],
      bearer_methods_supported: ['header'],
      scopes_supported: [...MCP_SUPPORTED_SCOPES],
      resource_name: 'Enaga',
      resource_documentation: `${origin}/`,
    },
    200,
    { 'cache-control': 'public, max-age=300' },
  );
}

export function handleAuthorizationServerMetadata(request: Request): Response {
  const origin = new URL(request.url).origin;
  return mcpJson(
    {
      issuer: origin,
      authorization_endpoint: `${origin}/oauth/authorize`,
      token_endpoint: `${origin}/oauth/token`,
      registration_endpoint: `${origin}/oauth/register`,
      revocation_endpoint: `${origin}/oauth/revoke`,
      response_types_supported: ['code'],
      response_modes_supported: ['query'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none', 'client_secret_post', 'client_secret_basic'],
      revocation_endpoint_auth_methods_supported: [
        'none',
        'client_secret_post',
        'client_secret_basic',
      ],
      code_challenge_methods_supported: ['S256'],
      scopes_supported: [...MCP_SUPPORTED_SCOPES],
      client_id_metadata_document_supported: true,
    },
    200,
    { 'cache-control': 'public, max-age=300' },
  );
}
