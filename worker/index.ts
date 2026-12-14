import { handleAuthRequest } from './auth';
import { handleMcpRequest } from './mcp/handler';
import { handleMcpOAuthRequest } from './mcp/oauthRouter';
import { handlePushRequest } from './pushRoutes';
import type { Env } from './types';

export { McpOAuthStore } from './mcp/oauthStore';
export { UserPushScheduler } from './pushScheduler';

type WorkerFetch = NonNullable<ExportedHandler<Env>['fetch']>;
type WorkerRequest = Parameters<WorkerFetch>[0];
type WorkerResponse = Awaited<ReturnType<WorkerFetch>>;

const SECURITY_HEADERS: ReadonlyArray<readonly [string, string]> = [
  ['X-Content-Type-Options', 'nosniff'],
  ['X-Frame-Options', 'DENY'],
  ['Referrer-Policy', 'strict-origin-when-cross-origin'],
  ['Permissions-Policy', 'camera=(), geolocation=(), microphone=()'],
  ['Cross-Origin-Opener-Policy', 'same-origin-allow-popups'],
  ['Cross-Origin-Resource-Policy', 'same-origin'],
  [
    'Content-Security-Policy-Report-Only',
    "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
  ],
];

const API_VARY_HEADERS = ['Sec-Fetch-Dest', 'Sec-Fetch-Mode', 'Sec-Fetch-Site'] as const;

function appendApiVaryHeaders(headers: Headers): void {
  const existingRaw = headers.get('vary');
  const tokens = existingRaw
    ? existingRaw
        .split(',')
        .map((part) => part.trim())
        .filter((part) => part.length > 0)
    : [];
  const seen = new Set(tokens.map((token) => token.toLowerCase()));
  for (const token of API_VARY_HEADERS) {
    if (!seen.has(token.toLowerCase())) {
      tokens.push(token);
      seen.add(token.toLowerCase());
    }
  }
  headers.set('Vary', tokens.join(', '));
}

export function withSecurityHeaders(response: WorkerResponse, isApi: boolean): WorkerResponse {
  const rawResponse = response as unknown as Response;
  const headers = new Headers(rawResponse.headers);

  for (const [name, value] of SECURITY_HEADERS) {
    if (!headers.has(name)) {
      headers.set(name, value);
    }
  }

  if (isApi) {
    appendApiVaryHeaders(headers);
  }

  return new Response(rawResponse.body, {
    status: rawResponse.status,
    statusText: rawResponse.statusText,
    headers,
  }) as unknown as WorkerResponse;
}

function jsonResponse(payload: unknown, status: number): WorkerResponse {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
    },
  }) as unknown as WorkerResponse;
}

async function handleApiRequest(request: WorkerRequest, env: Env): Promise<WorkerResponse> {
  const { pathname } = new URL(request.url);

  if (request.method === 'GET' && pathname === '/api/health') {
    return jsonResponse({ ok: true, service: 'enaga' }, 200);
  }

  if (pathname === '/api/auth' || pathname.startsWith('/api/auth/')) {
    const authRes = await handleAuthRequest(request as unknown as Request, env);
    return authRes as unknown as WorkerResponse;
  }

  if (pathname === '/api/push' || pathname.startsWith('/api/push/')) {
    const pushRes = await handlePushRequest(request as unknown as Request, env);
    return pushRes as unknown as WorkerResponse;
  }

  return jsonResponse({ error: 'not_found' }, 404);
}

const worker = {
  async fetch(request: WorkerRequest, env: Env): Promise<WorkerResponse> {
    const { pathname } = new URL(request.url);

    if (pathname === '/api' || pathname.startsWith('/api/')) {
      return withSecurityHeaders(await handleApiRequest(request, env), true);
    }

    if (pathname === '/mcp') {
      return withSecurityHeaders(
        (await handleMcpRequest(request as unknown as Request, env)) as unknown as WorkerResponse,
        true,
      );
    }

    if (pathname.startsWith('/.well-known/') || pathname.startsWith('/oauth/')) {
      return withSecurityHeaders(
        (await handleMcpOAuthRequest(
          request as unknown as Request,
          env,
        )) as unknown as WorkerResponse,
        true,
      );
    }

    const assets = (env as { ASSETS?: Fetcher }).ASSETS;
    if (!assets) {
      return withSecurityHeaders(
        jsonResponse(
          { error: 'assets_binding_missing', message: 'ASSETS binding is not configured' },
          500,
        ),
        false,
      );
    }

    return withSecurityHeaders(await assets.fetch(request), false);
  },
} satisfies ExportedHandler<Env>;

export default worker;
