import type { PendingReminderItem } from '../core/reminders';
import { t } from '../i18n';

export const PUSH_TOKEN_KEY = 'enaga:push-token';
export const PUSH_ACTIVE_FLAG_KEY = 'enaga:push-configured';

export interface PushChannelConfig {
  webPushEnabled: boolean;
  barkEnabled: boolean;
  barkUrl: string;
  webhookEnabled: boolean;
  webhookUrl: string;
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  timeZone: string;
}

export interface PushConfigResponse {
  config: PushChannelConfig;
  subscriptionCount: number;
  pendingReminderCount: number;
}

export interface PushTestResult {
  webPushSent: number;
  webPushPruned: number;
  webPushFailed?: number;
  webPushError?: string;
  barkOk: boolean | null;
  barkError?: string;
  webhookOk: boolean | null;
  webhookError?: string;
}

export interface PushSupportInfo {
  supported: boolean;
  isIos: boolean;
  isStandalone: boolean;
  needsInstallForIos: boolean;
  permission: NotificationPermission | 'unsupported';
}

function storage(key: string, nextValue?: string | null): string | null {
  if (typeof window === 'undefined') return null;
  try {
    if (nextValue === undefined) return window.localStorage.getItem(key);
    if (nextValue === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, nextValue);
  } catch {
    // Ignore storage access errors in private mode.
  }
  return null;
}

export const hasActivePushSetup = (): boolean => storage(PUSH_ACTIVE_FLAG_KEY) === '1';
export const setActivePushSetup = (active: boolean): void => {
  storage(PUSH_ACTIVE_FLAG_KEY, active ? '1' : null);
};

export function detectPushSupport(): PushSupportInfo {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return {
      supported: false,
      isIos: false,
      isStandalone: false,
      needsInstallForIos: false,
      permission: 'unsupported',
    };
  }
  const ua = navigator.userAgent || '';
  const isIos =
    /iPad|iPhone|iPod/i.test(ua) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const isStandalone =
    Boolean((navigator as { standalone?: boolean }).standalone) ||
    Boolean(
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(display-mode: standalone)').matches,
    );
  const permission = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
  const supported =
    'serviceWorker' in navigator && 'PushManager' in window && typeof Notification !== 'undefined';
  return { supported, isIos, isStandalone, needsInstallForIos: isIos && !isStandalone, permission };
}

async function postPushToken(path: string): Promise<string | null> {
  try {
    const res = await fetch(path, { method: 'POST', credentials: 'same-origin' });
    if (!res.ok) return null;
    const { pushToken } = (await res.json()) as { pushToken?: unknown };
    if (typeof pushToken !== 'string' || !pushToken) return null;
    storage(PUSH_TOKEN_KEY, pushToken);
    return pushToken;
  } catch {
    return null;
  }
}

export async function ensurePushToken(authenticated: boolean): Promise<string | null> {
  const cached = storage(PUSH_TOKEN_KEY);
  if (authenticated)
    return (
      (await postPushToken('/api/auth/push-token')) ?? cached ?? postPushToken('/api/push/session')
    );
  return cached ?? postPushToken('/api/push/session');
}

async function pushFetch(path: string, init: RequestInit, auth: boolean): Promise<Response> {
  const token = await ensurePushToken(auth);
  const headers = new Headers(init.headers);
  if (token) headers.set('X-Enaga-Push-Token', token);
  if (init.body !== undefined && !headers.has('Content-Type'))
    headers.set('Content-Type', 'application/json');
  const res = await fetch(path, { ...init, headers, credentials: 'same-origin' });
  if (res.status !== 401 || !token) return res;
  storage(PUSH_TOKEN_KEY, null);
  const refreshed = await ensurePushToken(auth);
  if (!refreshed || refreshed === token) return res;
  headers.set('X-Enaga-Push-Token', refreshed);
  return fetch(path, { ...init, headers, credentials: 'same-origin' });
}

function mapPushErrorMessage(code: string): string {
  switch (code) {
    case 'rate_limited':
      return t('push.client.rateLimited');
    case 'invalid_bark_url':
    case 'invalid_webhook_url':
    case 'invalid_channel_url':
      return t('push.client.invalidChannelUrl');
    default:
      return code;
  }
}

async function pushJson<T>(
  path: string,
  method: string,
  body: unknown,
  auth: boolean,
  errMsg: string,
): Promise<T> {
  const init: RequestInit =
    body === undefined ? { method } : { method, body: JSON.stringify(body) };
  const res = await pushFetch(path, init, auth);
  if (res.ok) return (await res.json()) as T;
  const errBody = (await res.json().catch(() => null)) as {
    error?: unknown;
    message?: unknown;
  } | null;
  const msg =
    typeof errBody?.message === 'string' && errBody.message
      ? errBody.message
      : typeof errBody?.error === 'string' && errBody.error
        ? mapPushErrorMessage(errBody.error)
        : errMsg;
  throw new Error(msg);
}

export function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const pad = '='.repeat((4 - (base64String.length % 4)) % 4);
  const raw = atob((base64String + pad).replace(/-/g, '+').replace(/_/g, '/'));
  const output = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) output[i] = raw.charCodeAt(i);
  return output;
}

export async function getCurrentDevicePushEndpoint(): Promise<string | null> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const reg = await navigator.serviceWorker.getRegistration();
    const sub = reg && 'pushManager' in reg ? await reg.pushManager.getSubscription() : null;
    return sub?.endpoint ?? null;
  } catch {
    return null;
  }
}

export async function fetchPushConfig(authenticated: boolean): Promise<PushConfigResponse | null> {
  const res = await pushFetch('/api/push/config', { method: 'GET' }, authenticated);
  if (!res.ok) return null;
  const data = (await res.json()) as PushConfigResponse;
  setActivePushSetup(
    data.subscriptionCount > 0 || data.config.barkEnabled || data.config.webhookEnabled,
  );
  return data;
}

export async function savePushConfig(
  patch: Partial<PushChannelConfig>,
  authenticated: boolean,
): Promise<PushChannelConfig> {
  const { config } = await pushJson<{ config: PushChannelConfig }>(
    '/api/push/config',
    'PUT',
    patch,
    authenticated,
    t('push.client.saveConfigFailed'),
  );
  const hasEp = (await getCurrentDevicePushEndpoint()) !== null;
  setActivePushSetup(
    config.barkEnabled || config.webhookEnabled || (config.webPushEnabled && hasEp),
  );
  return config;
}

export async function subscribeCurrentDeviceWebPush(
  authenticated: boolean,
): Promise<{ subscriptionCount: number }> {
  if (!detectPushSupport().supported) throw new Error(t('push.client.unsupported'));
  const vapidRes = await fetch('/api/push/vapid-key', { credentials: 'same-origin' });
  const vapid = vapidRes.ok
    ? ((await vapidRes.json()) as { configured?: boolean; publicKey?: string | null })
    : null;
  if (!vapid?.configured || !vapid.publicKey) throw new Error(t('push.client.missingVapid'));
  const perm =
    Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
  if (perm !== 'granted') throw new Error(t('push.client.permissionDenied'));
  const reg = await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapid.publicKey),
    }));
  const deviceLabel = (navigator.platform || navigator.userAgent || 'Browser').slice(0, 80);
  const { subscriptionCount } = await pushJson<{ subscriptionCount: number }>(
    '/api/push/subscribe',
    'POST',
    { subscription: { endpoint: sub.endpoint, keys: sub.toJSON().keys }, deviceLabel },
    authenticated,
    t('push.client.subscribeFailed'),
  );
  await savePushConfig({ webPushEnabled: true }, authenticated);
  setActivePushSetup(true);
  return { subscriptionCount };
}

export async function unsubscribeCurrentDeviceWebPush(
  authenticated: boolean,
): Promise<{ subscriptionCount: number }> {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator))
    return { subscriptionCount: 0 };
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = reg && 'pushManager' in reg ? await reg.pushManager.getSubscription() : null;
  if (!sub) return { subscriptionCount: 0 };
  const { endpoint } = sub;
  await sub.unsubscribe();
  const { subscriptionCount } = await pushJson<{ subscriptionCount: number }>(
    '/api/push/unsubscribe',
    'POST',
    { endpoint },
    authenticated,
    t('push.client.unsubscribeFailed'),
  );
  await fetchPushConfig(authenticated).catch(() => null);
  return { subscriptionCount };
}

export async function sendTestPush(authenticated: boolean): Promise<PushTestResult> {
  const data = await pushJson<{ results?: PushTestResult } & Partial<PushTestResult>>(
    '/api/push/test',
    'POST',
    undefined,
    authenticated,
    t('push.client.testFailed'),
  );
  if (data.results) return data.results;
  return {
    webPushSent: data.webPushSent ?? 0,
    webPushPruned: data.webPushPruned ?? 0,
    ...(data.webPushFailed !== undefined ? { webPushFailed: data.webPushFailed } : {}),
    ...(data.webPushError !== undefined ? { webPushError: data.webPushError } : {}),
    barkOk: data.barkOk ?? null,
    ...(data.barkError !== undefined ? { barkError: data.barkError } : {}),
    webhookOk: data.webhookOk ?? null,
    ...(data.webhookError !== undefined ? { webhookError: data.webhookError } : {}),
  };
}

export async function syncUpcomingRemindersToServer(
  payload: {
    reminders: PendingReminderItem[];
    timeZone: string;
    quietHours: { enabled: boolean; start: string; end: string };
  },
  authenticated: boolean,
): Promise<void> {
  await pushJson('/api/push/sync', 'POST', payload, authenticated, t('push.client.syncFailed'));
}
