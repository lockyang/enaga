import { describe, expect, it, vi } from 'vitest';
import worker, { withSecurityHeaders } from '../../worker/index';
import type { Env } from '../../worker/types';

type WorkerRequest = Parameters<typeof worker.fetch>[0];

const EXPECTED_SECURITY_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'x-frame-options': 'DENY',
  'referrer-policy': 'strict-origin-when-cross-origin',
  'permissions-policy': 'camera=(), geolocation=(), microphone=()',
  'cross-origin-opener-policy': 'same-origin-allow-popups',
  'cross-origin-resource-policy': 'same-origin',
  'content-security-policy-report-only':
    "frame-ancestors 'none'; object-src 'none'; base-uri 'none'",
};

function expectSecurityHeaders(res: Response) {
  for (const [name, value] of Object.entries(EXPECTED_SECURITY_HEADERS)) {
    expect(res.headers.get(name)).toBe(value);
  }
}

function createEnv(assetsFetch?: Fetcher['fetch']): Env {
  const fetcher: Fetcher = {
    fetch: assetsFetch ?? vi.fn(async () => new Response('asset-ok', { status: 200 })),
    connect: vi.fn() as unknown as Fetcher['connect'],
  };
  return { ASSETS: fetcher };
}

async function callWorker(
  url: string,
  init: RequestInit = {},
  env: Env = createEnv(),
): Promise<Response> {
  const req = new Request(url, init) as unknown as WorkerRequest;
  return (await worker.fetch(req, env)) as unknown as Response;
}

describe('worker fetch handler', () => {
  it('returns 200 health JSON on GET /api/health with security and Vary headers', async () => {
    const res = await callWorker('https://enaga.example.com/api/health');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('application/json');
    expectSecurityHeaders(res);
    expect(res.headers.get('vary')).toBe('Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
    expect(await res.json()).toEqual({ ok: true, service: 'enaga' });
  });

  it('routes /api/auth/status to handleAuthRequest', async () => {
    const res = await callWorker('https://enaga.example.com/api/auth/status');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ authenticated: false, user: null });
  });

  it('returns 404 not_found for unknown /api/auth/* routes', async () => {
    const res = await callWorker('https://enaga.example.com/api/auth/unknown');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('returns 404 not_found for unknown /api/* routes', async () => {
    const res = await callWorker('https://enaga.example.com/api/foo');
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('returns 404 for non-GET /api/health', async () => {
    const res = await callWorker('https://enaga.example.com/api/health', { method: 'POST' });
    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: 'not_found' });
  });

  it('delegates non-API routes to env.ASSETS.fetch and adds security headers without API Vary', async () => {
    const assetsFetch = vi.fn(
      async () =>
        new Response('<html><body>SPA</body></html>', {
          status: 200,
          headers: { 'content-type': 'text/html' },
        }),
    ) as unknown as Fetcher['fetch'];
    const env = createEnv(assetsFetch);

    const res = await callWorker('https://enaga.example.com/inbox', {}, env);
    expect(res.status).toBe(200);
    expectSecurityHeaders(res);
    expect(res.headers.get('vary')).toBeNull();
    expect(await res.text()).toContain('SPA');
    expect(assetsFetch).toHaveBeenCalledTimes(1);
  });

  it('returns 500 JSON with security headers if ASSETS binding is missing on non-API routes', async () => {
    const res = await callWorker('https://enaga.example.com/', {}, {} as unknown as Env);
    expect(res.status).toBe(500);
    expectSecurityHeaders(res);
    expect(res.headers.get('vary')).toBeNull();
    expect(await res.json()).toEqual({
      error: 'assets_binding_missing',
      message: 'ASSETS binding is not configured',
    });
  });

  it('withSecurityHeaders preserves existing headers, multiple set-cookie entries, and deduplicates Vary', () => {
    const headers = new Headers({
      'x-frame-options': 'SAMEORIGIN',
      vary: 'Origin, sec-fetch-mode',
    });
    headers.append('set-cookie', 'a=1; Path=/; HttpOnly');
    headers.append('set-cookie', 'b=2; Path=/; HttpOnly');

    const wrapped = withSecurityHeaders(
      new Response('ok', { status: 200, headers }) as unknown as Parameters<
        typeof withSecurityHeaders
      >[0],
      true,
    ) as unknown as Response;

    expect(wrapped.headers.get('x-frame-options')).toBe('SAMEORIGIN');
    expect(wrapped.headers.get('x-content-type-options')).toBe('nosniff');
    expect(wrapped.headers.get('vary')).toBe(
      'Origin, sec-fetch-mode, Sec-Fetch-Dest, Sec-Fetch-Site',
    );
    expect(wrapped.headers.getSetCookie()).toEqual([
      'a=1; Path=/; HttpOnly',
      'b=2; Path=/; HttpOnly',
    ]);
  });

  it('preserves logout Set-Cookie headers and Clear-Site-Data through worker.fetch', async () => {
    const res = await callWorker('https://enaga.example.com/api/auth/logout', {
      method: 'POST',
      headers: { origin: 'https://enaga.example.com' },
    });
    expect(res.status).toBe(200);
    expectSecurityHeaders(res);
    expect(res.headers.get('vary')).toBe('Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
    expect(res.headers.get('clear-site-data')).toBe('"cookies"');
    const cookies = res.headers.getSetCookie();
    expect(cookies.some((c) => c.startsWith('__Secure-enaga_auth='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('enaga_auth='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('__Secure-enaga_oauth_state='))).toBe(true);
    expect(cookies.some((c) => c.startsWith('enaga_oauth_state='))).toBe(true);
  });
});
