import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { describe, expect, it, vi } from 'vitest';
import { AUTH_COOKIE, LEGACY_AUTH_COOKIE } from '../../worker/authHandlers';
import { base64UrlToBytes, bytesToBase64Url, encryptJson } from '../../worker/crypto';
import worker, { UserPushScheduler } from '../../worker/index';
import { PUSH_TOKEN_COOKIE, PUSH_TOKEN_HEADER, verifySnoozeToken } from '../../worker/pushAuth';
import type { Env } from '../../worker/types';
import {
  buildVapidAuthHeader,
  encryptWebPushPayload,
  normalizeBarkUrl,
  sendExternalChannel,
  sendWebPush,
} from '../../worker/webPush';

const TEST_SECRET = btoa(
  String.fromCharCode(...Array.from({ length: 32 }, (_, idx) => (idx * 13 + 7) % 256)),
);

async function generateVapidKeys(): Promise<{
  publicKeyB64Url: string;
  privateKeyB64Url: string;
  publicKey: CryptoKey;
}> {
  const keyPair = (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, [
    'sign',
    'verify',
  ])) as CryptoKeyPair;
  const rawPub = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const jwk = await crypto.subtle.exportKey('jwk', keyPair.privateKey);
  return {
    publicKeyB64Url: bytesToBase64Url(rawPub),
    privateKeyB64Url: jwk.d ?? '',
    publicKey: keyPair.publicKey,
  };
}

async function generateUaSubscriptionKeys(): Promise<{
  p256dhB64Url: string;
  authB64Url: string;
  privateKey: CryptoKey;
  uaPublic: Uint8Array<ArrayBuffer>;
  authSecret: Uint8Array<ArrayBuffer>;
}> {
  const keyPair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey('raw', keyPair.publicKey));
  const authSecret = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  return {
    p256dhB64Url: bytesToBase64Url(uaPublic),
    authB64Url: bytesToBase64Url(authSecret),
    privateKey: keyPair.privateKey,
    uaPublic,
    authSecret,
  };
}

function concatBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const total = parts.reduce((acc, part) => acc + part.byteLength, 0);
  const out = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.byteLength;
  }
  return out;
}

async function hkdfBits(
  ikmBytes: Uint8Array<ArrayBuffer>,
  saltBytes: Uint8Array<ArrayBuffer>,
  infoBytes: Uint8Array<ArrayBuffer>,
  byteLen: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikmBytes, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(
    await crypto.subtle.deriveBits(
      { name: 'HKDF', hash: 'SHA-256', salt: saltBytes, info: infoBytes },
      key,
      byteLen * 8,
    ),
  );
}

async function decryptWebPushPayload(
  encrypted: Uint8Array<ArrayBuffer>,
  uaPrivateKey: CryptoKey,
  uaPublic: Uint8Array<ArrayBuffer>,
  authSecret: Uint8Array<ArrayBuffer>,
): Promise<string> {
  const salt = encrypted.slice(0, 16);
  const rs = new DataView(encrypted.buffer, encrypted.byteOffset + 16, 4).getUint32(0, false);
  const idlen = encrypted[20];
  expect(rs).toBe(4096);
  expect(idlen).toBe(65);
  const asPublic = encrypted.slice(21, 86);
  expect(asPublic[0]).toBe(0x04);
  const ciphertext = encrypted.slice(86);

  const asKey = await crypto.subtle.importKey(
    'raw',
    asPublic,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const sharedSecret = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: asKey }, uaPrivateKey, 256),
  );

  const enc = new TextEncoder();
  const ikm = await hkdfBits(
    sharedSecret,
    authSecret,
    concatBytes(enc.encode('WebPush: info\0'), uaPublic, asPublic),
    32,
  );
  const cekBytes = await hkdfBits(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfBits(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12);
  const cekKey = await crypto.subtle.importKey('raw', cekBytes, { name: 'AES-GCM' }, false, [
    'decrypt',
  ]);
  const padded = new Uint8Array(
    await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce }, cekKey, ciphertext),
  );
  expect(padded[padded.byteLength - 1]).toBe(0x02);
  return new TextDecoder().decode(padded.slice(0, padded.byteLength - 1));
}

interface MockSchedulerHarness {
  scheduler: UserPushScheduler;
  getAlarm: () => number | null;
  db: DatabaseSync;
}

function createSchedulerHarness(env: Env, fetchImpl: typeof fetch = fetch): MockSchedulerHarness {
  const db = new DatabaseSync(':memory:');
  let currentAlarm: number | null = null;

  const sqlMock: SqlStorage = {
    exec<T extends Record<string, SqlStorageValue>>(query: string, ...bindings: unknown[]) {
      const trimmed = query.trim();
      const sqlParams = bindings as SQLInputValue[];
      if (/^SELECT\b/i.test(trimmed)) {
        const rows = db.prepare(trimmed).all(...sqlParams) as T[];
        let idx = 0;
        const cursor = {
          toArray: () => rows,
          one: () => {
            if (rows.length === 0) throw new Error('Expected 1 row');
            return rows[0] as T;
          },
          next: () =>
            idx < rows.length
              ? { done: false as const, value: rows[idx++] as T }
              : { done: true as const },
          raw: () => [][Symbol.iterator](),
          columnNames: [],
          rowsRead: rows.length,
          rowsWritten: 0,
          [Symbol.iterator]: () => rows[Symbol.iterator](),
        };
        return cursor as unknown as SqlStorageCursor<T>;
      }
      if (sqlParams.length === 0) {
        db.exec(trimmed);
      } else {
        db.prepare(trimmed).run(...sqlParams);
      }
      const emptyCursor = {
        toArray: () => [] as T[],
        one: () => {
          throw new Error('No rows');
        },
        next: () => ({ done: true as const }),
        raw: () => [][Symbol.iterator](),
        columnNames: [],
        rowsRead: 0,
        rowsWritten: 1,
        [Symbol.iterator]: () => [][Symbol.iterator](),
      };
      return emptyCursor as unknown as SqlStorageCursor<T>;
    },
    databaseSize: 0,
    Cursor: Object as unknown as SqlStorage['Cursor'],
    Statement: Object as unknown as SqlStorage['Statement'],
  };

  const stateMock = {
    storage: {
      sql: sqlMock,
      setAlarm: vi.fn(async (time: number | Date) => {
        currentAlarm = typeof time === 'number' ? time : time.getTime();
      }),
      deleteAlarm: vi.fn(async () => {
        currentAlarm = null;
      }),
      getAlarm: vi.fn(async () => currentAlarm),
    },
  } as unknown as DurableObjectState;

  const scheduler = new UserPushScheduler(stateMock, env, fetchImpl);
  return { scheduler, getAlarm: () => currentAlarm, db };
}

function createPushNamespace(
  harnesses: Map<string, MockSchedulerHarness>,
  envFactory: () => Env,
  fetchImpl: typeof fetch,
): DurableObjectNamespace {
  return {
    idFromName: (name: string) => ({ toString: () => name, name, equals: () => false }),
    get: (id: DurableObjectId) => {
      const key = id.name ?? id.toString();
      let entry = harnesses.get(key);
      if (!entry) {
        entry = createSchedulerHarness(envFactory(), fetchImpl);
        harnesses.set(key, entry);
      }
      return {
        id,
        fetch: (input: RequestInfo | URL, init?: RequestInit) =>
          entry.scheduler.fetch(new Request(input, init)),
      } as unknown as DurableObjectStub;
    },
  } as unknown as DurableObjectNamespace;
}

function formatTimeWindowAroundNow(nowMs: number, startOffsetMin: number, endOffsetMin: number) {
  const fmt = (ms: number) => {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Shanghai',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(new Date(ms));
    const h = parts.find((p) => p.type === 'hour')?.value ?? '00';
    const m = parts.find((p) => p.type === 'minute')?.value ?? '00';
    return `${h}:${m}`;
  };
  return {
    start: fmt(nowMs + startOffsetMin * 60_000),
    end: fmt(nowMs + endOffsetMin * 60_000),
  };
}

describe('worker web push cryptography', () => {
  it('encrypts and decrypts RFC 8291 aes128gcm payloads round-trip', async () => {
    const ua = await generateUaSubscriptionKeys();
    const original = JSON.stringify({
      title: '准备周报',
      body: '提前 30 分钟提醒',
      url: '/tasks/today?task=t-1',
      snoozeToken: 'tok-abc',
    });

    const encrypted = await encryptWebPushPayload({
      payload: original,
      p256dhB64Url: ua.p256dhB64Url,
      authB64Url: ua.authB64Url,
    });

    const decrypted = await decryptWebPushPayload(
      encrypted,
      ua.privateKey,
      ua.uaPublic,
      ua.authSecret,
    );
    expect(decrypted).toBe(original);
  });

  it('signs valid RFC 8292 VAPID ES256 JWTs verifiable with P-256 public key', async () => {
    const vapid = await generateVapidKeys();
    const authHeader = await buildVapidAuthHeader({
      endpoint: 'https://fcm.googleapis.com/fcm/send/device-123',
      subject: 'mailto:push@enaga.example',
      publicKeyB64Url: vapid.publicKeyB64Url,
      privateKeyB64Url: vapid.privateKeyB64Url,
      nowSeconds: 1_700_000_000,
    });

    expect(authHeader).toMatch(/^vapid t=[^,]+, k=/);
    const match = /^vapid t=([^,]+), k=(.+)$/.exec(authHeader);
    expect(match?.[2]).toBe(vapid.publicKeyB64Url);
    const jwtParts = (match?.[1] ?? '').split('.');
    expect(jwtParts).toHaveLength(3);

    const header = JSON.parse(new TextDecoder().decode(base64UrlToBytes(jwtParts[0] ?? '')));
    const claims = JSON.parse(new TextDecoder().decode(base64UrlToBytes(jwtParts[1] ?? '')));
    expect(header).toEqual({ typ: 'JWT', alg: 'ES256' });
    expect(claims).toEqual({
      aud: 'https://fcm.googleapis.com',
      exp: 1_700_043_200,
      sub: 'mailto:push@enaga.example',
    });

    const sigBytes = base64UrlToBytes(jwtParts[2] ?? '');
    const signingInput = new TextEncoder().encode(`${jwtParts[0]}.${jwtParts[1]}`);
    const valid = await crypto.subtle.verify(
      { name: 'ECDSA', hash: 'SHA-256' },
      vapid.publicKey,
      sigBytes,
      signingInput,
    );
    expect(valid).toBe(true);
  });

  it('normalizes Bark URLs and dispatches Bark and Webhook payloads', async () => {
    expect(normalizeBarkUrl('https://api.day.app/my-key///')).toBe('https://api.day.app/my-key');
    expect(normalizeBarkUrl('https://bark.example.com/custom/key/')).toBe(
      'https://bark.example.com/custom/key',
    );

    const calls: Array<{ url: string; body: Record<string, unknown> }> = [];
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({
        url: String(input),
        body: JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>,
      });
      return new Response('ok', { status: 200 });
    });

    const barkRes = await sendExternalChannel({
      kind: 'bark',
      url: 'https://api.day.app/deviceKey123/',
      notification: {
        title: '买牛奶',
        body: '准时提醒',
        fullUrl: 'https://enaga.example.com/tasks/today?task=1',
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(barkRes).toEqual({ ok: true, status: 200 });
    expect(calls[0]).toEqual({
      url: 'https://api.day.app/deviceKey123',
      body: {
        title: '买牛奶',
        subtitle: 'Enaga · 待办提醒',
        body: '准时提醒',
        group: 'Enaga',
        level: 'timeSensitive',
        isArchive: 1,
        icon: 'https://enaga.example.com/icons/icon-192.png',
        url: 'https://enaga.example.com/tasks/today?task=1',
      },
    });

    const webhookRes = await sendExternalChannel({
      kind: 'webhook',
      url: 'https://hooks.example.com/enaga',
      notification: {
        title: '买牛奶',
        body: '提前 15 分钟提醒',
        fullUrl: 'https://enaga.example.com/tasks/today?task=1',
        taskId: '1',
        offsetMinutes: 15,
      },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(webhookRes).toEqual({ ok: true, status: 200 });
    expect(calls[1]?.url).toBe('https://hooks.example.com/enaga');
    expect(calls[1]?.body).toMatchObject({
      event: 'task_reminder',
      title: '买牛奶',
      body: '提前 15 分钟提醒',
      url: 'https://enaga.example.com/tasks/today?task=1',
      taskId: '1',
      offsetMinutes: 15,
    });
  });

  it('rejects unsafe URLs in normalizeBarkUrl/sendExternalChannel and passes redirect:error', async () => {
    const unsafeUrls = [
      'http://api.day.app/device-key',
      'https://localhost/device-key',
      'https://127.0.0.1/device-key',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.1/device-key',
      'https://foo.internal/device-key',
      'https://user:pass@example.com/device-key',
    ];
    for (const badUrl of unsafeUrls) {
      expect(() => normalizeBarkUrl(badUrl)).toThrow();
      const barkRes = await sendExternalChannel({
        kind: 'bark',
        url: badUrl,
        notification: { title: 't', body: 'b', fullUrl: 'https://enaga.example.com' },
      });
      expect(barkRes.ok).toBe(false);
      const webhookRes = await sendExternalChannel({
        kind: 'webhook',
        url: badUrl,
        notification: { title: 't', body: 'b', fullUrl: 'https://enaga.example.com' },
      });
      expect(webhookRes.ok).toBe(false);
    }

    let capturedInit: RequestInit | undefined;
    const fetchMock = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      capturedInit = init;
      return new Response('ok', { status: 200 });
    });
    const okRes = await sendExternalChannel({
      kind: 'webhook',
      url: 'https://hooks.example.com/redirect-check',
      notification: { title: 't', body: 'b', fullUrl: 'https://enaga.example.com' },
      fetchImpl: fetchMock as unknown as typeof fetch,
    });
    expect(okRes).toEqual({ ok: true, status: 200 });
    expect(capturedInit?.redirect).toBe('manual');
    expect(capturedInit?.signal).toBeInstanceOf(AbortSignal);
  });

  it('works when fetch rejects redirect:"error", rejects redirects, normalizes Bark URLs, and checks Bark JSON code', async () => {
    const vapid = await generateVapidKeys();
    const ua = await generateUaSubscriptionKeys();
    const workerdFetch = vi.fn(async (_input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.redirect === 'error') {
        throw new TypeError('Invalid redirect value: error');
      }
      const url = String(_input);
      if (url.includes('/sub-ok')) return new Response('', { status: 201 });
      if (url.includes('/bark-json-err')) {
        return new Response(JSON.stringify({ code: 400, message: 'bad device key' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('ok', { status: 200 });
    });

    const wpOk = await sendWebPush({
      subscription: {
        endpoint: 'https://push.example.com/sub-ok',
        p256dh: ua.p256dhB64Url,
        auth: ua.authB64Url,
      },
      payloadJson: '{"title":"hi"}',
      vapid: {
        publicKeyB64Url: vapid.publicKeyB64Url,
        privateKeyB64Url: vapid.privateKeyB64Url,
        subject: 'mailto:push@enaga.example',
      },
      fetchImpl: workerdFetch as unknown as typeof fetch,
    });
    expect(wpOk).toEqual({ ok: true, status: 201, gone: false });

    const barkOk = await sendExternalChannel({
      kind: 'bark',
      url: 'https://api.day.app/my-key-123/示例标题/示例内容',
      notification: {
        title: '标题',
        body: '内容',
        fullUrl: 'https://enaga.example.com/tasks/today',
      },
      fetchImpl: workerdFetch as unknown as typeof fetch,
    });
    expect(barkOk).toEqual({ ok: true, status: 200 });

    const webhookOk = await sendExternalChannel({
      kind: 'webhook',
      url: 'https://hooks.example.com/hook',
      notification: {
        title: '标题',
        body: '内容',
        fullUrl: 'https://enaga.example.com/tasks/today',
      },
      fetchImpl: workerdFetch as unknown as typeof fetch,
    });
    expect(webhookOk).toEqual({ ok: true, status: 200 });

    for (const status of [301, 302, 307, 308]) {
      const redirectFetch = vi.fn(
        async () =>
          new Response(null, { status, headers: { location: 'https://169.254.169.254/meta' } }),
      );
      const res = await sendExternalChannel({
        kind: 'webhook',
        url: 'https://hooks.example.com/redir',
        notification: { title: 't', body: 'b', fullUrl: 'https://enaga.example.com' },
        fetchImpl: redirectFetch as unknown as typeof fetch,
      });
      expect(res.ok).toBe(false);
      expect(res.error).toContain(`Unexpected redirect HTTP ${status}`);
      expect(redirectFetch).toHaveBeenCalledTimes(1);
    }

    expect(normalizeBarkUrl('https://api.day.app/my-key/示例标题/示例内容')).toBe(
      'https://api.day.app/my-key',
    );
    expect(normalizeBarkUrl('https://api.day.app/my-key/这里改成你自己的推送内容?sound=bell')).toBe(
      'https://api.day.app/my-key?sound=bell',
    );
    expect(() => normalizeBarkUrl('https://api.day.app/push')).toThrow();
    expect(() => normalizeBarkUrl('https://api.day.app/ping')).toThrow();
    expect(normalizeBarkUrl('https://api.day.app/push?device_key=abc123')).toBe(
      'https://api.day.app/push?device_key=abc123',
    );
    expect(normalizeBarkUrl('https://bark.example.com/custom/key/')).toBe(
      'https://bark.example.com/custom/key',
    );

    const barkJsonErr = await sendExternalChannel({
      kind: 'bark',
      url: 'https://api.day.app/bark-json-err',
      notification: { title: 't', body: 'b', fullUrl: 'https://enaga.example.com' },
      fetchImpl: workerdFetch as unknown as typeof fetch,
    });
    expect(barkJsonErr).toEqual({ ok: false, status: 400, error: 'Bark error 400' });
  });
});

describe('worker push routes & UserPushScheduler', () => {
  it('handles VAPID key, device & auth push tokens, alarm dispatch, 410 pruning, Bark, snooze, and quiet hours', async () => {
    const vapid = await generateVapidKeys();
    const uaHealthy = await generateUaSubscriptionKeys();
    const uaGone = await generateUaSubscriptionKeys();
    const harnesses = new Map<string, MockSchedulerHarness>();
    const dispatchedRequests: Array<{
      url: string;
      headers: Record<string, string>;
      bodyBytes?: Uint8Array<ArrayBuffer>;
      bodyJson?: Record<string, unknown>;
    }> = [];

    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      const headers = Object.fromEntries(new Headers(init?.headers).entries());
      if (url === 'https://push.example.com/sub-gone') {
        dispatchedRequests.push({ url, headers });
        return new Response('Gone', { status: 410 });
      }
      if (url === 'https://push.example.com/sub-healthy') {
        const raw = init?.body as Uint8Array<ArrayBuffer>;
        dispatchedRequests.push({ url, headers, bodyBytes: new Uint8Array(raw) });
        return new Response('', { status: 201 });
      }
      if (url === 'https://api.day.app/bark-key-1') {
        const bodyJson = JSON.parse(String(init?.body ?? '{}')) as Record<string, unknown>;
        dispatchedRequests.push({ url, headers, bodyJson });
        return new Response('{"code":200}', { status: 200 });
      }
      throw new Error(`Unexpected external fetch: ${url}`);
    });

    let envRef!: Env;
    const namespace = createPushNamespace(
      harnesses,
      () => envRef,
      fetchMock as unknown as typeof fetch,
    );
    envRef = {
      ASSETS: {
        fetch: vi.fn(async () => new Response('ok')),
        connect: vi.fn() as unknown as Fetcher['connect'],
      },
      COOKIE_ENCRYPTION_KEY: TEST_SECRET,
      VAPID_PUBLIC_KEY: vapid.publicKeyB64Url,
      VAPID_PRIVATE_KEY: vapid.privateKeyB64Url,
      VAPID_SUBJECT: 'mailto:push@enaga.example',
      PUSH_SCHEDULER: namespace,
    };

    const callApi = (path: string, init: RequestInit = {}) =>
      worker.fetch(
        new Request(`https://app.enaga.test${path}`, init) as unknown as Parameters<
          typeof worker.fetch
        >[0],
        envRef,
      ) as unknown as Promise<Response>;

    // 1. GET /api/push/vapid-key
    const vapidRes = await callApi('/api/push/vapid-key');
    expect(vapidRes.status).toBe(200);
    expect(vapidRes.headers.get('x-content-type-options')).toBe('nosniff');
    expect(vapidRes.headers.get('vary')).toBe('Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
    expect(await vapidRes.json()).toEqual({
      configured: true,
      publicKey: vapid.publicKeyB64Url,
    });

    // 2. Unauthenticated protected route fails with 401; cross-origin fails with 403
    expect((await callApi('/api/push/config')).status).toBe(401);
    expect(
      (
        await callApi('/api/push/session', {
          method: 'POST',
          headers: { origin: 'https://evil.example' },
        })
      ).status,
    ).toBe(403);

    // 3. POST /api/push/session mints device token cookie scoped to /api/push
    const deviceSessionRes = await callApi('/api/push/session', {
      method: 'POST',
      headers: { origin: 'https://app.enaga.test' },
    });
    expect(deviceSessionRes.status).toBe(200);
    const deviceSetCookie = deviceSessionRes.headers.get('set-cookie') ?? '';
    expect(deviceSetCookie).toContain(`${PUSH_TOKEN_COOKIE}=`);
    expect(deviceSetCookie).toContain('Path=/api/push');
    expect(deviceSetCookie).toContain('HttpOnly');
    const deviceJson = (await deviceSessionRes.json()) as { ownerType: string; pushToken: string };
    expect(deviceJson.ownerType).toBe('device');

    // 4. POST /api/auth/push-token mints user-scoped token from __Secure-enaga_auth cookie
    expect(AUTH_COOKIE).toBe('__Secure-enaga_auth');
    const authCookie = await encryptJson(
      { refreshToken: '1//rt', user: { email: 'Alice@Example.com' } },
      TEST_SECRET,
    );
    const authPushRes = await callApi('/api/auth/push-token', {
      method: 'POST',
      headers: {
        origin: 'https://app.enaga.test',
        cookie: `${AUTH_COOKIE}=${authCookie}`,
      },
    });
    expect(authPushRes.status).toBe(200);
    expect(authPushRes.headers.get('x-frame-options')).toBe('DENY');
    expect(authPushRes.headers.get('vary')).toBe('Sec-Fetch-Dest, Sec-Fetch-Mode, Sec-Fetch-Site');
    const authPushJson = (await authPushRes.json()) as {
      ok: boolean;
      ownerType: string;
      pushToken: string;
    };
    expect(authPushJson).toMatchObject({ ok: true, ownerType: 'user' });
    expect(authPushRes.headers.get('set-cookie')).toContain('Path=/api/push');

    const authHeaders = {
      origin: 'https://app.enaga.test',
      'content-type': 'application/json',
      [PUSH_TOKEN_HEADER]: authPushJson.pushToken,
    };

    // 5. Subscribe two endpoints and configure Bark
    await callApi('/api/push/subscribe', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        subscription: {
          endpoint: 'https://push.example.com/sub-healthy',
          keys: { p256dh: uaHealthy.p256dhB64Url, auth: uaHealthy.authB64Url },
        },
        deviceLabel: 'Desktop Chrome',
      }),
    });
    const sub2Res = await callApi('/api/push/subscribe', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        subscription: {
          endpoint: 'https://push.example.com/sub-gone',
          keys: { p256dh: uaGone.p256dhB64Url, auth: uaGone.authB64Url },
        },
        deviceLabel: 'Old Phone',
      }),
    });
    expect(await sub2Res.json()).toEqual({ ok: true, subscriptionCount: 2 });

    const putCfgRes = await callApi('/api/push/config', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        webPushEnabled: true,
        barkEnabled: true,
        barkUrl: 'https://api.day.app/bark-key-1/',
        quietEnabled: false,
        timeZone: 'Asia/Shanghai',
      }),
    });
    expect(putCfgRes.status).toBe(200);

    // 6. Sync one due reminder + one future reminder
    const now = Date.now();
    const dueFireAt = now + 2_000;
    const futureFireAt = now + 3_600_000;
    const syncRes = await callApi('/api/push/sync', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        reminders: [
          {
            id: 'task-1:due',
            taskId: 'task-1',
            title: '提交周报',
            fireAt: dueFireAt,
            offsetMinutes: 30,
            url: '/tasks/today?task=task-1',
          },
          {
            id: 'task-2:future',
            taskId: 'task-2',
            title: '晚间复盘',
            fireAt: futureFireAt,
            offsetMinutes: 0,
            url: '/tasks/today?task=task-2',
          },
        ],
      }),
    });
    expect(await syncRes.json()).toEqual({ ok: true, scheduledCount: 2 });

    const harness = [...harnesses.values()][0];
    expect(harness).toBeDefined();
    expect(harness?.getAlarm()).toBe(dueFireAt);

    // 7. Trigger alarm() -> sends Web Push + Bark, prunes 410 subscription, reschedules to futureFireAt
    await harness?.scheduler.alarm();
    expect(harness?.getAlarm()).toBe(futureFireAt);

    const healthyReq = dispatchedRequests.find(
      (r) => r.url === 'https://push.example.com/sub-healthy',
    );
    expect(healthyReq?.headers.authorization).toMatch(/^vapid t=/);
    expect(healthyReq?.headers['content-encoding']).toBe('aes128gcm');

    const decryptedPush = JSON.parse(
      await decryptWebPushPayload(
        healthyReq?.bodyBytes as Uint8Array<ArrayBuffer>,
        uaHealthy.privateKey,
        uaHealthy.uaPublic,
        uaHealthy.authSecret,
      ),
    ) as { title: string; body: string; url: string; tag: string; snoozeToken: string };

    expect(decryptedPush).toMatchObject({
      title: '提交周报',
      body: '提前 30 分钟提醒',
      url: '/tasks/today?task=task-1',
      tag: 'enaga-task-1',
    });
    expect(typeof decryptedPush.snoozeToken).toBe('string');
    const verifiedSnooze = await verifySnoozeToken(decryptedPush.snoozeToken, TEST_SECRET);
    expect(verifiedSnooze?.taskId).toBe('task-1');

    const barkReq = dispatchedRequests.find((r) => r.url === 'https://api.day.app/bark-key-1');
    expect(barkReq?.bodyJson).toEqual({
      title: '提交周报',
      subtitle: 'Enaga · 待办提醒',
      body: '提前 30 分钟提醒',
      group: 'Enaga',
      level: 'timeSensitive',
      isArchive: 1,
      icon: 'https://app.enaga.test/icons/icon-192.png',
      id: 'enaga-task-1',
      url: 'https://app.enaga.test/tasks/today?task=task-1',
    });

    const cfgAfterPrune = (await (
      await callApi('/api/push/config', { headers: authHeaders })
    ).json()) as { subscriptionCount: number; pendingReminderCount: number };
    expect(cfgAfterPrune.subscriptionCount).toBe(1);
    expect(cfgAfterPrune.pendingReminderCount).toBe(1);

    // 8. Snooze via /api/push/snooze
    const badSnoozeRes = await callApi('/api/push/snooze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ snoozeToken: 'tampered', minutes: 15 }),
    });
    expect(badSnoozeRes.status).toBe(401);

    const snoozeRes = await callApi('/api/push/snooze', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ snoozeToken: decryptedPush.snoozeToken, minutes: 15 }),
    });
    expect(snoozeRes.status).toBe(200);
    const snoozeData = (await snoozeRes.json()) as { ok: boolean; fireAt: number; minutes: number };
    expect(snoozeData.ok).toBe(true);
    expect(snoozeData.minutes).toBe(15);
    expect(harness?.getAlarm()).toBe(snoozeData.fireAt);

    // 9. Quiet hours skips dispatching due reminders
    dispatchedRequests.length = 0;
    const quietWindow = formatTimeWindowAroundNow(Date.now(), -10, 10);
    await callApi('/api/push/config', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        quietEnabled: true,
        quietStart: quietWindow.start,
        quietEnd: quietWindow.end,
        timeZone: 'Asia/Shanghai',
      }),
    });
    await callApi('/api/push/sync', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        reminders: [
          {
            id: 'task-quiet:due',
            taskId: 'task-quiet',
            title: '免打扰测试',
            fireAt: Date.now() + 1_000,
            offsetMinutes: 0,
            url: '/tasks/today',
          },
        ],
      }),
    });
    await harness?.scheduler.alarm();
    expect(dispatchedRequests).toHaveLength(0);
  });

  it('enforces same-origin browser signals, SSRF url checks, subscription/reminder limits, and test push cooldown', async () => {
    const ua = await generateUaSubscriptionKeys();
    const harnesses = new Map<string, MockSchedulerHarness>();
    const fetchMock = vi.fn(async () => new Response('ok', { status: 200 }));
    let envRef!: Env;
    const namespace = createPushNamespace(
      harnesses,
      () => envRef,
      fetchMock as unknown as typeof fetch,
    );
    envRef = {
      ASSETS: {
        fetch: vi.fn(async () => new Response('ok')),
        connect: vi.fn() as unknown as Fetcher['connect'],
      },
      COOKIE_ENCRYPTION_KEY: TEST_SECRET,
      PUSH_SCHEDULER: namespace,
    };

    const callApi = (path: string, init: RequestInit = {}) =>
      worker.fetch(
        new Request(`https://app.enaga.test${path}`, init) as unknown as Parameters<
          typeof worker.fetch
        >[0],
        envRef,
      ) as unknown as Promise<Response>;

    // Headerless POST /api/push/session returns 403
    const headerlessSessionRes = await callApi('/api/push/session', { method: 'POST' });
    expect(headerlessSessionRes.status).toBe(403);
    expect(await headerlessSessionRes.json()).toEqual({ error: 'forbidden_cross_origin' });

    // GET /api/push/config without origin still returns 401
    expect((await callApi('/api/push/config')).status).toBe(401);

    // Valid same-origin session works and returns pushToken
    const sessionRes = await callApi('/api/push/session', {
      method: 'POST',
      headers: { 'sec-fetch-site': 'same-origin' },
    });
    expect(sessionRes.status).toBe(200);
    const { pushToken } = (await sessionRes.json()) as { pushToken: string };
    const authHeaders = {
      origin: 'https://app.enaga.test',
      'content-type': 'application/json',
      [PUSH_TOKEN_HEADER]: pushToken,
    };

    // PUT /api/push/config and POST /api/push/subscribe reject unsafe URLs
    const unsafeUrls = [
      'http://hooks.example.com/hook',
      'https://localhost/hook',
      'https://127.0.0.1/hook',
      'https://169.254.169.254/latest/meta-data',
      'https://10.0.0.1/hook',
      'https://foo.internal/hook',
      'https://user:pass@example.com/hook',
    ];
    for (const badUrl of unsafeUrls) {
      const cfgBarkRes = await callApi('/api/push/config', {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ barkEnabled: true, barkUrl: badUrl }),
      });
      expect(cfgBarkRes.status).toBe(400);

      const cfgWebhookRes = await callApi('/api/push/config', {
        method: 'PUT',
        headers: authHeaders,
        body: JSON.stringify({ webhookEnabled: true, webhookUrl: badUrl }),
      });
      expect(cfgWebhookRes.status).toBe(400);

      const subBadRes = await callApi('/api/push/subscribe', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          subscription: {
            endpoint: badUrl,
            keys: { p256dh: ua.p256dhB64Url, auth: ua.authB64Url },
          },
        }),
      });
      expect(subBadRes.status).toBe(400);
    }

    // POST /api/push/sync with > 200 reminders returns 400 (too_many_reminders)
    const tooMany = Array.from({ length: 201 }, (_, i) => ({
      id: `r-${i}`,
      taskId: `t-${i}`,
      title: `Task ${i}`,
      fireAt: Date.now() + 60_000,
      offsetMinutes: 0,
      url: '/tasks/today',
    }));
    const syncOverflowRes = await callApi('/api/push/sync', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({ reminders: tooMany }),
    });
    expect(syncOverflowRes.status).toBe(400);
    expect(await syncOverflowRes.json()).toEqual({ error: 'too_many_reminders' });

    // POST /api/push/subscribe caps at 20 distinct subscriptions and rejects the 21st
    for (let i = 1; i <= 20; i += 1) {
      const res = await callApi('/api/push/subscribe', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify({
          subscription: {
            endpoint: `https://push.example.com/sub-${i}`,
            keys: { p256dh: ua.p256dhB64Url, auth: ua.authB64Url },
          },
        }),
      });
      expect(res.status).toBe(200);
    }
    const sub21Res = await callApi('/api/push/subscribe', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        subscription: {
          endpoint: 'https://push.example.com/sub-21',
          keys: { p256dh: ua.p256dhB64Url, auth: ua.authB64Url },
        },
      }),
    });
    expect(sub21Res.status).toBe(400);
    expect(await sub21Res.json()).toEqual({ error: 'subscription_limit_exceeded' });

    // Rapid back-to-back POST /api/push/test returns 200 then 429 (rate_limited)
    const test1 = await callApi('/api/push/test', { method: 'POST', headers: authHeaders });
    expect(test1.status).toBe(200);
    const test2 = await callApi('/api/push/test', { method: 'POST', headers: authHeaders });
    expect(test2.status).toBe(429);
    expect(await test2.json()).toEqual({ error: 'rate_limited' });
  });

  it('surfaces failure diagnostics on /api/push/test and upgrades /api/push/session with auth cookies', async () => {
    const vapid = await generateVapidKeys();
    const ua = await generateUaSubscriptionKeys();
    const harnesses = new Map<string, MockSchedulerHarness>();
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('/sub-fail')) return new Response('Bad Gateway', { status: 502 });
      if (url.includes('/bark-secret-key')) {
        return new Response(JSON.stringify({ code: 400, message: 'bad key' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response('ok', { status: 200 });
    });

    let envRef!: Env;
    const namespace = createPushNamespace(
      harnesses,
      () => envRef,
      fetchMock as unknown as typeof fetch,
    );
    envRef = {
      ASSETS: {
        fetch: vi.fn(async () => new Response('ok')),
        connect: vi.fn() as unknown as Fetcher['connect'],
      },
      COOKIE_ENCRYPTION_KEY: TEST_SECRET,
      VAPID_PUBLIC_KEY: vapid.publicKeyB64Url,
      VAPID_PRIVATE_KEY: vapid.privateKeyB64Url,
      VAPID_SUBJECT: 'mailto:push@enaga.example',
      PUSH_SCHEDULER: namespace,
    };

    const callApi = (path: string, init: RequestInit = {}) =>
      worker.fetch(
        new Request(`https://app.enaga.test${path}`, init) as unknown as Parameters<
          typeof worker.fetch
        >[0],
        envRef,
      ) as unknown as Promise<Response>;

    const authCookie = await encryptJson(
      { refreshToken: '1//rt', user: { email: 'owner@example.com' } },
      TEST_SECRET,
    );
    const secureSession = await callApi('/api/push/session', {
      method: 'POST',
      headers: {
        origin: 'https://app.enaga.test',
        cookie: `${AUTH_COOKIE}=${authCookie}`,
      },
    });
    expect(secureSession.status).toBe(200);
    const secureJson = (await secureSession.json()) as { ownerType: string; pushToken: string };
    expect(secureJson.ownerType).toBe('user');

    const legacySession = await callApi('/api/push/session', {
      method: 'POST',
      headers: {
        origin: 'https://app.enaga.test',
        cookie: `${LEGACY_AUTH_COOKIE}=${authCookie}`,
      },
    });
    expect(legacySession.status).toBe(200);
    const legacyJson = (await legacySession.json()) as { ownerType: string; pushToken: string };
    expect(legacyJson.ownerType).toBe('user');

    const authHeaders = {
      origin: 'https://app.enaga.test',
      'content-type': 'application/json',
      [PUSH_TOKEN_HEADER]: secureJson.pushToken,
    };
    await callApi('/api/push/subscribe', {
      method: 'POST',
      headers: authHeaders,
      body: JSON.stringify({
        subscription: {
          endpoint: 'https://push.example.com/sub-fail',
          keys: { p256dh: ua.p256dhB64Url, auth: ua.authB64Url },
        },
      }),
    });
    await callApi('/api/push/config', {
      method: 'PUT',
      headers: authHeaders,
      body: JSON.stringify({
        webPushEnabled: true,
        barkEnabled: true,
        barkUrl: 'https://api.day.app/bark-secret-key',
      }),
    });

    const errSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const testRes = await callApi('/api/push/test', { method: 'POST', headers: authHeaders });
      expect(testRes.status).toBe(200);
      expect(await testRes.json()).toEqual({
        ok: true,
        results: {
          webPushSent: 0,
          webPushPruned: 0,
          webPushFailed: 1,
          webPushError: 'Push service HTTP 502',
          barkOk: false,
          barkError: 'Bark error 400',
          webhookOk: null,
        },
      });
      const logged = errSpy.mock.calls.map((args) => String(args[0])).join('\n');
      expect(logged).toContain('push_dispatch_failed');
      expect(logged).not.toContain('bark-secret-key');
      expect(logged).not.toContain('sub-fail');
    } finally {
      errSpy.mockRestore();
    }
  });
});
