import { base64UrlToBytes, bytesToBase64Url } from './crypto';
import { parseSafePublicHttpsUrl } from './urlSafety';

export interface VapidConfig {
  subject: string;
  publicKeyB64Url: string;
  privateKeyB64Url: string;
}

export interface WebPushSubscriptionRecord {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface SendWebPushResult {
  ok: boolean;
  status: number;
  gone: boolean;
  error?: string;
}

export interface ExternalChannelNotification {
  title: string;
  subtitle?: string;
  body: string;
  fullUrl: string;
  taskId?: string;
  offsetMinutes?: number;
}

const OUTBOUND_FETCH_TIMEOUT_MS = 10_000;
const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const RESERVED_BARK_ENDPOINTS = new Set(['push', 'ping', 'healthz', 'info', 'register']);
const enc = new TextEncoder();
const b64Json = (v: unknown) => bytesToBase64Url(enc.encode(JSON.stringify(v)));

async function fetchWithTimeout(
  fetchImpl: typeof fetch,
  url: string,
  init: RequestInit,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), OUTBOUND_FETCH_TIMEOUT_MS);
  try {
    const res = await fetchImpl(url, { ...init, redirect: 'manual', signal: controller.signal });
    if (res.type === 'opaqueredirect' || REDIRECT_STATUSES.has(res.status)) {
      throw new Error(`Unexpected redirect HTTP ${res.status}`);
    }
    return res;
  } finally {
    clearTimeout(timer);
  }
}

function concatBytes(...parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  let total = 0;
  for (const part of parts) total += part.byteLength;
  const combined = new Uint8Array(new ArrayBuffer(total));
  let offset = 0;
  for (const part of parts) {
    combined.set(part, offset);
    offset += part.byteLength;
  }
  return combined;
}

function assertP256PublicKey(raw: Uint8Array, label: string): void {
  if (raw.byteLength !== 65 || raw[0] !== 0x04) {
    throw new Error(`Invalid ${label}: expected 65-byte uncompressed P-256 public key`);
  }
}

async function hkdfBytes(
  ikm: Uint8Array<ArrayBuffer>,
  salt: Uint8Array<ArrayBuffer>,
  info: Uint8Array<ArrayBuffer>,
  len: number,
): Promise<Uint8Array<ArrayBuffer>> {
  const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'HKDF', hash: 'SHA-256', salt, info },
    key,
    len * 8,
  );
  return new Uint8Array(bits);
}

/**
 * Builds an RFC 8292 VAPID Authorization header using ES256 (ECDSA P-256 SHA-256).
 */
export async function buildVapidAuthHeader(
  input: VapidConfig & { endpoint: string; nowSeconds?: number },
): Promise<string> {
  const endpointUrl = new URL(input.endpoint);
  const pub = base64UrlToBytes(input.publicKeyB64Url);
  assertP256PublicKey(pub, 'VAPID public key');
  const priv = base64UrlToBytes(input.privateKeyB64Url);
  if (priv.byteLength !== 32) throw new Error('Invalid VAPID private key: expected 32 bytes');

  const jwk: JsonWebKey = {
    kty: 'EC',
    crv: 'P-256',
    x: bytesToBase64Url(pub.slice(1, 33)),
    y: bytesToBase64Url(pub.slice(33, 65)),
    d: bytesToBase64Url(priv),
    ext: true,
  };
  const key = await crypto.subtle.importKey(
    'jwk',
    jwk,
    { name: 'ECDSA', namedCurve: 'P-256' },
    false,
    ['sign'],
  );
  const nowSec = input.nowSeconds ?? Math.floor(Date.now() / 1000);
  const signingInput = `${b64Json({ typ: 'JWT', alg: 'ES256' })}.${b64Json({
    aud: endpointUrl.origin,
    exp: nowSec + 43_200,
    sub: input.subject,
  })}`;
  const sig = await crypto.subtle.sign(
    { name: 'ECDSA', hash: 'SHA-256' },
    key,
    enc.encode(signingInput),
  );
  return `vapid t=${signingInput}.${bytesToBase64Url(new Uint8Array(sig))}, k=${input.publicKeyB64Url}`;
}

/**
 * Encrypts a UTF-8 Web Push payload according to RFC 8291 (aes128gcm content coding).
 */
export async function encryptWebPushPayload(input: {
  payload: string;
  p256dhB64Url: string;
  authB64Url: string;
}): Promise<Uint8Array<ArrayBuffer>> {
  const uaPub = base64UrlToBytes(input.p256dhB64Url);
  assertP256PublicKey(uaPub, 'p256dh');
  const authSecret = base64UrlToBytes(input.authB64Url);
  if (authSecret.byteLength !== 16) throw new Error('Invalid auth secret: expected 16 bytes');

  const uaKey = await crypto.subtle.importKey(
    'raw',
    uaPub,
    { name: 'ECDH', namedCurve: 'P-256' },
    false,
    [],
  );
  const asPair = (await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, [
    'deriveBits',
  ])) as CryptoKeyPair;
  const asPub = new Uint8Array(await crypto.subtle.exportKey('raw', asPair.publicKey));
  const shared = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'ECDH', public: uaKey }, asPair.privateKey, 256),
  );

  const salt = crypto.getRandomValues(new Uint8Array(new ArrayBuffer(16)));
  const ikm = await hkdfBytes(
    shared,
    authSecret,
    concatBytes(enc.encode('WebPush: info\0'), uaPub, asPub),
    32,
  );
  const cekBytes = await hkdfBytes(ikm, salt, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdfBytes(ikm, salt, enc.encode('Content-Encoding: nonce\0'), 12);
  const cek = await crypto.subtle.importKey('raw', cekBytes, { name: 'AES-GCM' }, false, [
    'encrypt',
  ]);
  const padded = concatBytes(enc.encode(input.payload), new Uint8Array([0x02]));
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, cek, padded),
  );

  const header = new Uint8Array(new ArrayBuffer(86));
  header.set(salt, 0);
  new DataView(header.buffer).setUint32(16, 4096, false);
  header[20] = asPub.byteLength;
  header.set(asPub, 21);
  return concatBytes(header, ciphertext);
}

/**
 * Encrypts and sends a Web Push notification to a push service endpoint.
 */
export async function sendWebPush(input: {
  subscription: WebPushSubscriptionRecord;
  payloadJson: string;
  vapid: VapidConfig;
  fetchImpl?: typeof fetch;
}): Promise<SendWebPushResult> {
  const fetchImpl = input.fetchImpl ?? fetch;
  try {
    const endpointUrl = parseSafePublicHttpsUrl(input.subscription.endpoint);
    if (!endpointUrl) {
      return {
        ok: false,
        status: 0,
        gone: false,
        error: 'Unsupported or unsafe push endpoint URL',
      };
    }
    const [authorization, body] = await Promise.all([
      buildVapidAuthHeader({ endpoint: endpointUrl.toString(), ...input.vapid }),
      encryptWebPushPayload({
        payload: input.payloadJson,
        p256dhB64Url: input.subscription.p256dh,
        authB64Url: input.subscription.auth,
      }),
    ]);
    const res = await fetchWithTimeout(fetchImpl, endpointUrl.toString(), {
      method: 'POST',
      headers: {
        authorization,
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: '86400',
        urgency: 'high',
      },
      body,
    });
    const gone = res.status === 404 || res.status === 410;
    return res.ok
      ? { ok: true, status: res.status, gone: false }
      : { ok: false, status: res.status, gone, error: `Push service HTTP ${res.status}` };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      gone: false,
      error: error instanceof Error ? error.message : 'Web push dispatch failed',
    };
  }
}

export function normalizeBarkUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim();
  if (!trimmed) throw new Error('Bark URL is empty');
  const candidate =
    !/^https?:\/\//i.test(trimmed) && /^[A-Za-z0-9_-]{8,}$/.test(trimmed)
      ? `https://api.day.app/${trimmed}`
      : trimmed;
  const parsed = parseSafePublicHttpsUrl(candidate, { requirePath: true });
  if (!parsed) {
    throw new Error('Invalid or unsafe Bark URL');
  }
  let normalizedPath = parsed.pathname.replace(/\/+$/, '');
  const segments = normalizedPath.split('/').filter(Boolean);
  const firstSegment = segments[0];
  if (!firstSegment) {
    throw new Error('Bark URL must include a device key path');
  }
  const firstLower = firstSegment.toLowerCase();
  const hasDeviceKeyQuery = Boolean(parsed.searchParams.get('device_key')?.trim());
  if (segments.length === 1 && RESERVED_BARK_ENDPOINTS.has(firstLower) && !hasDeviceKeyQuery) {
    throw new Error('Bark URL must include a device key');
  }
  if (parsed.hostname.toLowerCase() === 'api.day.app') {
    if (RESERVED_BARK_ENDPOINTS.has(firstLower) && !(firstLower === 'push' && hasDeviceKeyQuery)) {
      throw new Error('Bark URL must include a device key');
    }
    if (firstLower !== 'push' && segments.length > 1) {
      normalizedPath = `/${firstSegment}`;
    }
  }
  return `${parsed.origin}${normalizedPath}${parsed.search}`;
}

function resolveBarkIconUrl(fullUrl: string): string | undefined {
  const parsed = parseSafePublicHttpsUrl(fullUrl);
  return parsed ? `${parsed.origin}/icons/icon-192.png` : undefined;
}

/**
 * Dispatches a notification to an external Bark or generic Webhook channel.
 */
export async function sendExternalChannel(input: {
  kind: 'bark' | 'webhook';
  url: string;
  notification: ExternalChannelNotification;
  fetchImpl?: typeof fetch;
}): Promise<{ ok: boolean; status: number; error?: string }> {
  const fetchImpl = input.fetchImpl ?? fetch;
  try {
    let targetUrl: string;
    let payload: Record<string, unknown>;
    if (input.kind === 'bark') {
      targetUrl = normalizeBarkUrl(input.url);
      const icon = resolveBarkIconUrl(input.notification.fullUrl);
      payload = {
        title: input.notification.title,
        subtitle: input.notification.subtitle?.trim() || 'Enaga · 待办提醒',
        body: input.notification.body,
        group: 'Enaga',
        level: 'timeSensitive',
        isArchive: 1,
        url: input.notification.fullUrl,
        ...(icon ? { icon } : {}),
        ...(input.notification.taskId ? { id: `enaga-${input.notification.taskId}` } : {}),
      };
    } else {
      const parsed = parseSafePublicHttpsUrl(input.url);
      if (!parsed) {
        throw new Error('Invalid or unsafe webhook URL');
      }
      targetUrl = parsed.toString();
      payload = {
        event: 'task_reminder',
        title: input.notification.title,
        body: input.notification.body,
        url: input.notification.fullUrl,
        taskId: input.notification.taskId,
        offsetMinutes: input.notification.offsetMinutes,
        sentAt: Date.now(),
      };
    }
    const res = await fetchWithTimeout(fetchImpl, targetUrl, {
      method: 'POST',
      headers: { 'content-type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      return { ok: false, status: res.status, error: `Channel HTTP ${res.status}` };
    }
    if (input.kind === 'bark') {
      const text = await res.text().catch(() => '');
      try {
        const body = JSON.parse(text) as unknown;
        if (
          body &&
          typeof body === 'object' &&
          'code' in body &&
          typeof (body as { code?: unknown }).code === 'number'
        ) {
          const code = (body as { code: number }).code;
          if (code !== 200) {
            return { ok: false, status: code, error: `Bark error ${code}` };
          }
        }
      } catch {
        // Non-JSON 2xx responses (e.g. "ok") are accepted.
      }
    }
    return { ok: true, status: res.status };
  } catch (error) {
    return {
      ok: false,
      status: 0,
      error: error instanceof Error ? error.message : 'External channel dispatch failed',
    };
  }
}
