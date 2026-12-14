import { clientsClaim } from 'workbox-core';
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
  type PrecacheEntry,
} from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';

interface ExtendableEvent extends Event {
  waitUntil(promise: Promise<unknown>): void;
}
interface PushEvent extends ExtendableEvent {
  readonly data: { json(): unknown; text(): string } | null;
}
interface NotificationClickEvent extends ExtendableEvent {
  readonly action: string;
  readonly notification: { readonly data: unknown; close(): void };
}
interface WindowClient {
  readonly url: string;
  focus(): Promise<WindowClient>;
  navigate(url: string): Promise<WindowClient | null>;
  postMessage(message: unknown): void;
}
interface ServiceWorkerRegistration {
  showNotification(title: string, options?: Record<string, unknown>): Promise<void>;
}
interface MinimalServiceWorkerGlobalScope {
  readonly __WB_MANIFEST: Array<PrecacheEntry | string>;
  readonly clients: {
    matchAll(opts?: { type?: 'window'; includeUncontrolled?: boolean }): Promise<WindowClient[]>;
    openWindow(url: string): Promise<WindowClient | null>;
  };
  readonly location: Location;
  readonly registration: ServiceWorkerRegistration;
  skipWaiting(): Promise<void>;
  addEventListener(type: 'install', fn: (event: ExtendableEvent) => void): void;
  addEventListener(type: 'message', fn: (event: Event & { readonly data: unknown }) => void): void;
  addEventListener(type: 'push', fn: (event: PushEvent) => void): void;
  addEventListener(type: 'notificationclick', fn: (event: NotificationClickEvent) => void): void;
}
type PushKey = 'title' | 'body' | 'url' | 'tag' | 'snoozeToken';
type PushPayload = Partial<Record<PushKey, string | undefined>>;

declare const self: MinimalServiceWorkerGlobalScope;

const DEFAULT_TITLE = '待办提醒';
const DEFAULT_URL = '/tasks/today';
const DEFAULT_ICON = '/icons/icon-192.png';
const sw = self as unknown as MinimalServiceWorkerGlobalScope;

cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    denylist: [
      /^\/api\//,
      /^\/oauth\//,
      /^\/\.well-known\//,
      /^\/mcp(?:\/|$)/,
      /^\/privacy(?:\.html)?$/,
      /^\/terms(?:\.html)?$/,
    ],
  }),
);
clientsClaim();

sw.addEventListener('install', () => void sw.skipWaiting());
sw.addEventListener('message', (event) => {
  const data = event.data as { type?: unknown } | null;
  if (data && typeof data === 'object' && data.type === 'SKIP_WAITING') void sw.skipWaiting();
});

const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);

function parsePushPayload(data: PushEvent['data']): PushPayload {
  if (!data) return { title: DEFAULT_TITLE };
  try {
    const raw = data.json();
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
      const r = raw as Record<string, unknown>;
      return {
        title: str(r.title) ?? DEFAULT_TITLE,
        body: str(r.body),
        url: str(r.url),
        tag: str(r.tag),
        snoozeToken: str(r.snoozeToken),
      };
    }
  } catch {
    const text = data.text().trim();
    if (text) return { title: DEFAULT_TITLE, body: text };
  }
  return { title: DEFAULT_TITLE };
}

async function focusOrOpenWindow(rawUrl: string | undefined): Promise<void> {
  const resolved = new URL(rawUrl || DEFAULT_URL, sw.location.origin);
  const sameOrigin = resolved.origin === sw.location.origin;
  const targetUrl = sameOrigin ? resolved.href : new URL(DEFAULT_URL, sw.location.origin).href;
  const clients = await sw.clients.matchAll({ type: 'window', includeUncontrolled: true });
  const matching = clients.find((c) => {
    try {
      return new URL(c.url).origin === sw.location.origin;
    } catch {
      return false;
    }
  });
  if (matching) {
    const relativeUrl = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    await matching.focus();
    matching.postMessage({ type: 'ENAGA_NAVIGATE', url: relativeUrl });
    return;
  }
  await sw.clients.openWindow(targetUrl);
}

sw.addEventListener('push', (event) => {
  const payload = parsePushPayload(event.data);
  const actions = payload.snoozeToken ? [{ action: 'snooze-15', title: '稍后 15 分钟' }] : [];
  event.waitUntil(
    sw.registration.showNotification(payload.title ?? DEFAULT_TITLE, {
      body: payload.body ?? '',
      icon: DEFAULT_ICON,
      badge: DEFAULT_ICON,
      tag: payload.tag || 'enaga-reminder',
      renotify: true,
      data: { url: payload.url || DEFAULT_URL, snoozeToken: payload.snoozeToken },
      actions,
    }),
  );
});

sw.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const raw = event.notification.data;
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const snoozeToken = str(record.snoozeToken);
  if (event.action === 'snooze-15' && snoozeToken) {
    event.waitUntil(
      fetch('/api/push/snooze', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ snoozeToken, minutes: 15 }),
      }).catch(() => undefined),
    );
    return;
  }
  event.waitUntil(focusOrOpenWindow(str(record.url)));
});
