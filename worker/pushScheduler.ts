import { base64UrlToBytes } from './crypto';
import { mintSnoozeToken, pushJson } from './pushAuth';
import type { Env, PushChannelConfig, PushReminderInput } from './types';
import { parseSafePublicHttpsUrl } from './urlSafety';
import { normalizeBarkUrl, sendExternalChannel, sendWebPush } from './webPush';

const MAX_SUBSCRIPTIONS = 20;
const MAX_REMINDERS = 200;
const TEST_PUSH_COOLDOWN_MS = 10_000;

type SqlRow = Record<string, SqlStorageValue>;
type ReminderRow = {
  id: string;
  task_id: string;
  title: string;
  offset_minutes: number;
  url: string;
};

const DEFAULT_CONFIG: PushChannelConfig = {
  webPushEnabled: true,
  barkEnabled: false,
  barkUrl: '',
  webhookEnabled: false,
  webhookUrl: '',
  quietEnabled: false,
  quietStart: '23:00',
  quietEnd: '08:00',
  timeZone: 'UTC',
};

const normalizeTz = (tz?: string) => {
  const c = tz?.trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: c });
    return c;
  } catch {
    return 'UTC';
  }
};

const parseHhMm = (val?: string) => {
  const m = val ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(val.trim()) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

function isInQuietHours(epochMs: number, cfg: PushChannelConfig): boolean {
  if (!cfg.quietEnabled) return false;
  const start = parseHhMm(cfg.quietStart);
  const end = parseHhMm(cfg.quietEnd);
  if (start === null || end === null || start === end) return false;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: normalizeTz(cfg.timeZone),
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(epochMs));
  const cur =
    (Number(parts.find((p) => p.type === 'hour')?.value ?? '0') % 24) * 60 +
    Number(parts.find((p) => p.type === 'minute')?.value ?? '0');
  return start < end ? cur >= start && cur < end : cur >= start || cur < end;
}

function formatBody(offset: number): string {
  if (offset <= 0) return '任务已到设定时间';
  if (offset % 1440 === 0) return `提前 ${offset / 1440} 天提醒`;
  if (offset % 60 === 0) return `提前 ${offset / 60} 小时提醒`;
  return `提前 ${offset} 分钟提醒`;
}

function mergeConfig(cur: PushChannelConfig, p: Partial<PushChannelConfig>): PushChannelConfig {
  return {
    webPushEnabled: typeof p.webPushEnabled === 'boolean' ? p.webPushEnabled : cur.webPushEnabled,
    barkEnabled: typeof p.barkEnabled === 'boolean' ? p.barkEnabled : cur.barkEnabled,
    barkUrl: typeof p.barkUrl === 'string' ? p.barkUrl.trim() : cur.barkUrl,
    webhookEnabled: typeof p.webhookEnabled === 'boolean' ? p.webhookEnabled : cur.webhookEnabled,
    webhookUrl: typeof p.webhookUrl === 'string' ? p.webhookUrl.trim() : cur.webhookUrl,
    quietEnabled: typeof p.quietEnabled === 'boolean' ? p.quietEnabled : cur.quietEnabled,
    quietStart:
      parseHhMm(p.quietStart) !== null && p.quietStart ? p.quietStart.trim() : cur.quietStart,
    quietEnd: parseHhMm(p.quietEnd) !== null && p.quietEnd ? p.quietEnd.trim() : cur.quietEnd,
    timeZone: typeof p.timeZone === 'string' ? normalizeTz(p.timeZone) : cur.timeZone,
  };
}

/**
 * Per-owner Durable Object storing push subscriptions, channel config, and alarm-backed reminders.
 */
export class UserPushScheduler implements DurableObject {
  private initialized = false;
  private readonly sql: SqlStorage;
  private readonly fetchImpl: typeof fetch;

  constructor(
    private readonly state: DurableObjectState,
    private readonly env: Env,
    fetchImpl?: typeof fetch,
  ) {
    this.sql = state.storage.sql;
    this.fetchImpl = fetchImpl
      ? (input, init) => fetchImpl(input, init)
      : (input, init) => globalThis.fetch(input, init);
  }

  private ensureSchema(): void {
    if (this.initialized) return;
    this.sql.exec(
      'CREATE TABLE IF NOT EXISTS subscriptions (endpoint TEXT PRIMARY KEY, p256dh TEXT NOT NULL, auth TEXT NOT NULL, device_label TEXT NOT NULL, updated_at INTEGER NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS reminders (id TEXT PRIMARY KEY, task_id TEXT NOT NULL, title TEXT NOT NULL, fire_at INTEGER NOT NULL, offset_minutes INTEGER NOT NULL, url TEXT NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS config (id INTEGER PRIMARY KEY CHECK (id = 1), web_push_enabled INTEGER NOT NULL, bark_enabled INTEGER NOT NULL, bark_url TEXT NOT NULL, webhook_enabled INTEGER NOT NULL, webhook_url TEXT NOT NULL, quiet_enabled INTEGER NOT NULL, quiet_start TEXT NOT NULL, quiet_end TEXT NOT NULL, time_zone TEXT NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS meta (id INTEGER PRIMARY KEY CHECK (id = 1), owner_key TEXT NOT NULL, origin TEXT NOT NULL);' +
        'CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, updated_at INTEGER NOT NULL);',
    );
    this.initialized = true;
  }

  private qFirst<T extends SqlRow>(sql: string, ...args: SqlStorageValue[]): T | undefined {
    return this.sql.exec<T>(sql, ...args).toArray()[0];
  }

  private count(table: 'subscriptions' | 'reminders'): number {
    return this.qFirst<{ cnt: number }>(`SELECT COUNT(*) AS cnt FROM ${table}`)?.cnt ?? 0;
  }

  private loadConfig(): PushChannelConfig {
    const r = this.qFirst<SqlRow>('SELECT * FROM config WHERE id = 1');
    if (!r) return { ...DEFAULT_CONFIG };
    return {
      webPushEnabled: r.web_push_enabled === 1,
      barkEnabled: r.bark_enabled === 1,
      barkUrl: String(r.bark_url ?? ''),
      webhookEnabled: r.webhook_enabled === 1,
      webhookUrl: String(r.webhook_url ?? ''),
      quietEnabled: r.quiet_enabled === 1,
      quietStart: String(r.quiet_start ?? '23:00'),
      quietEnd: String(r.quiet_end ?? '08:00'),
      timeZone: String(r.time_zone ?? 'UTC'),
    };
  }

  private saveConfig(c: PushChannelConfig): void {
    const vals: SqlStorageValue[] = [
      c.webPushEnabled ? 1 : 0,
      c.barkEnabled ? 1 : 0,
      c.barkUrl,
      c.webhookEnabled ? 1 : 0,
      c.webhookUrl,
      c.quietEnabled ? 1 : 0,
      c.quietStart,
      c.quietEnd,
      c.timeZone,
    ];
    this.sql.exec(
      'INSERT OR REPLACE INTO config (id, web_push_enabled, bark_enabled, bark_url, webhook_enabled, webhook_url, quiet_enabled, quiet_start, quiet_end, time_zone) VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      ...vals,
    );
  }

  private upsertReminder(
    id: string,
    taskId: string,
    title: string,
    fireAt: number,
    offset: number,
    url: string,
  ): void {
    this.sql.exec(
      'INSERT OR REPLACE INTO reminders (id, task_id, title, fire_at, offset_minutes, url) VALUES (?, ?, ?, ?, ?, ?)',
      id,
      taskId,
      title,
      fireAt,
      offset,
      url,
    );
  }

  private async rescheduleAlarm(): Promise<void> {
    const m = this.qFirst<{ m: number | null }>('SELECT MIN(fire_at) AS m FROM reminders')?.m;
    if (typeof m === 'number' && Number.isFinite(m))
      await this.state.storage.setAlarm(Math.max(Date.now() + 1000, m));
    else await this.state.storage.deleteAlarm();
  }

  async fetch(request: Request): Promise<Response> {
    this.ensureSchema();
    const ownerKey = request.headers.get('x-owner-key')?.trim() ?? '';
    const origin = request.headers.get('x-origin')?.trim() ?? '';
    if (ownerKey || origin) {
      const prev = this.qFirst<SqlRow>('SELECT owner_key, origin FROM meta WHERE id = 1');
      this.sql.exec(
        'INSERT OR REPLACE INTO meta (id, owner_key, origin) VALUES (1, ?, ?)',
        ownerKey || String(prev?.owner_key ?? ''),
        origin || String(prev?.origin ?? ''),
      );
    }
    const { pathname } = new URL(request.url);
    const method = request.method.toUpperCase();
    if (pathname === '/subscribe' && method === 'POST') return this.handleSubscribe(request);
    if (pathname === '/unsubscribe' && method === 'POST') return this.handleUnsubscribe(request);
    if (pathname === '/config' && method === 'GET')
      return pushJson(
        {
          config: this.loadConfig(),
          subscriptionCount: this.count('subscriptions'),
          pendingReminderCount: this.count('reminders'),
        },
        200,
      );
    if (pathname === '/config' && method === 'PUT') return this.handlePutConfig(request);
    if (pathname === '/sync' && method === 'POST') return this.handleSync(request);
    if (pathname === '/snooze' && method === 'POST') return this.handleSnooze(request);
    if (pathname === '/test' && method === 'POST') return this.handleTestPush();
    return pushJson({ error: 'not_found' }, 404);
  }

  private async handleSubscribe(request: Request): Promise<Response> {
    const b = (await request.json().catch(() => null)) as {
      subscription?: { endpoint?: string; keys?: { p256dh?: string; auth?: string } };
      endpoint?: string;
      p256dh?: string;
      auth?: string;
      deviceLabel?: string;
    } | null;
    const endpoint = (b?.subscription?.endpoint ?? b?.endpoint ?? '').trim();
    const p256dh = (b?.subscription?.keys?.p256dh ?? b?.p256dh ?? '').trim();
    const auth = (b?.subscription?.keys?.auth ?? b?.auth ?? '').trim();
    const label = (b?.deviceLabel ?? 'Browser').trim().slice(0, 80) || 'Browser';
    try {
      if (!parseSafePublicHttpsUrl(endpoint)) throw new Error('bad url');
      const pub = base64UrlToBytes(p256dh);
      if (pub.byteLength !== 65 || pub[0] !== 0x04 || base64UrlToBytes(auth).byteLength !== 16)
        throw new Error('bad keys');
    } catch {
      return pushJson({ error: 'invalid_subscription' }, 400);
    }
    const existing = this.qFirst<SqlRow>(
      'SELECT endpoint FROM subscriptions WHERE endpoint = ?',
      endpoint,
    );
    if (!existing && this.count('subscriptions') >= MAX_SUBSCRIPTIONS) {
      return pushJson({ error: 'subscription_limit_exceeded' }, 400);
    }
    this.sql.exec(
      'INSERT OR REPLACE INTO subscriptions (endpoint, p256dh, auth, device_label, updated_at) VALUES (?, ?, ?, ?, ?)',
      endpoint,
      p256dh,
      auth,
      label,
      Date.now(),
    );
    return pushJson({ ok: true, subscriptionCount: this.count('subscriptions') }, 200);
  }

  private async handleUnsubscribe(request: Request): Promise<Response> {
    const endpoint = (
      (await request.json().catch(() => null)) as { endpoint?: string } | null
    )?.endpoint?.trim();
    if (!endpoint) return pushJson({ error: 'invalid_endpoint' }, 400);
    this.sql.exec('DELETE FROM subscriptions WHERE endpoint = ?', endpoint);
    return pushJson({ ok: true, subscriptionCount: this.count('subscriptions') }, 200);
  }

  private async handlePutConfig(request: Request): Promise<Response> {
    const body = (await request.json().catch(() => null)) as Partial<PushChannelConfig> | null;
    if (!body || typeof body !== 'object') return pushJson({ error: 'invalid_config' }, 400);
    const next = mergeConfig(this.loadConfig(), body);
    try {
      if (next.barkUrl) next.barkUrl = normalizeBarkUrl(next.barkUrl);
      else if (next.barkEnabled) return pushJson({ error: 'invalid_bark_url' }, 400);
      if (next.webhookUrl) {
        if (!parseSafePublicHttpsUrl(next.webhookUrl)) throw new Error('bad webhook url');
      } else if (next.webhookEnabled) return pushJson({ error: 'invalid_webhook_url' }, 400);
    } catch {
      return pushJson({ error: 'invalid_channel_url' }, 400);
    }
    this.saveConfig(next);
    return pushJson({ ok: true, config: next }, 200);
  }

  private async handleSync(request: Request): Promise<Response> {
    const b = (await request.json().catch(() => null)) as {
      reminders?: PushReminderInput[];
      timeZone?: string;
      quietHours?: { enabled?: boolean; start?: string; end?: string };
    } | null;
    if (!b || !Array.isArray(b.reminders))
      return pushJson({ error: 'invalid_reminders_payload' }, 400);
    if (b.reminders.length > MAX_REMINDERS) return pushJson({ error: 'too_many_reminders' }, 400);
    if (b.timeZone || b.quietHours) {
      this.saveConfig(
        mergeConfig(this.loadConfig(), {
          ...(b.timeZone !== undefined ? { timeZone: b.timeZone } : {}),
          ...(b.quietHours?.enabled !== undefined ? { quietEnabled: b.quietHours.enabled } : {}),
          ...(b.quietHours?.start !== undefined ? { quietStart: b.quietHours.start } : {}),
          ...(b.quietHours?.end !== undefined ? { quietEnd: b.quietHours.end } : {}),
        }),
      );
    }
    this.sql.exec("DELETE FROM reminders WHERE id NOT LIKE 'snooze:%'");
    for (const r of b.reminders) {
      const title = typeof r.title === 'string' ? r.title.trim().slice(0, 200) : '';
      const url =
        typeof r.url === 'string' && r.url.trim() ? r.url.trim().slice(0, 512) : '/tasks/today';
      if (
        !r.id ||
        !r.taskId ||
        !title ||
        typeof r.fireAt !== 'number' ||
        !Number.isFinite(r.fireAt)
      )
        continue;
      this.upsertReminder(
        r.id,
        r.taskId,
        title,
        r.fireAt,
        typeof r.offsetMinutes === 'number' && Number.isFinite(r.offsetMinutes)
          ? r.offsetMinutes
          : 0,
        url,
      );
    }
    await this.rescheduleAlarm();
    return pushJson({ ok: true, scheduledCount: this.count('reminders') }, 200);
  }

  private async handleSnooze(request: Request): Promise<Response> {
    const b = (await request.json().catch(() => null)) as
      | (PushReminderInput & { minutes?: number })
      | null;
    if (!b?.taskId || !b.title) return pushJson({ error: 'invalid_snooze_payload' }, 400);
    const minutes = Math.min(
      1440,
      Math.max(
        1,
        Math.round(typeof b.minutes === 'number' && Number.isFinite(b.minutes) ? b.minutes : 15),
      ),
    );
    const fireAt = Date.now() + minutes * 60_000;
    this.upsertReminder(
      `snooze:${b.taskId}:${fireAt}`,
      b.taskId,
      b.title,
      fireAt,
      typeof b.offsetMinutes === 'number' && Number.isFinite(b.offsetMinutes) ? b.offsetMinutes : 0,
      b.url || '/tasks/today',
    );
    await this.rescheduleAlarm();
    return pushJson({ ok: true, fireAt, minutes }, 200);
  }

  private async dispatchWebPush(
    row: ReminderRow,
    body: string,
    origin: string,
    ownerKey: string,
  ): Promise<{ sent: number; pruned: number }> {
    if (!this.env.VAPID_PUBLIC_KEY || !this.env.VAPID_PRIVATE_KEY) return { sent: 0, pruned: 0 };
    const subs = this.sql
      .exec<SqlRow>('SELECT endpoint, p256dh, auth FROM subscriptions')
      .toArray();
    if (subs.length === 0) return { sent: 0, pruned: 0 };
    const snoozeToken =
      this.env.COOKIE_ENCRYPTION_KEY && ownerKey
        ? await mintSnoozeToken(
            {
              ownerKey,
              taskId: row.task_id,
              title: row.title,
              url: row.url,
              offsetMinutes: row.offset_minutes,
              exp: Date.now() + 86_400_000,
            },
            this.env.COOKIE_ENCRYPTION_KEY,
          )
        : undefined;
    const payloadJson = JSON.stringify({
      title: row.title,
      body,
      url: row.url,
      tag: `enaga-${row.task_id}`,
      ...(snoozeToken ? { snoozeToken } : {}),
    });
    const vapid = {
      publicKeyB64Url: this.env.VAPID_PUBLIC_KEY,
      privateKeyB64Url: this.env.VAPID_PRIVATE_KEY,
      subject: this.env.VAPID_SUBJECT?.trim() || origin || 'mailto:push@enaga.example',
    };
    let sent = 0;
    let pruned = 0;
    for (const s of subs) {
      const endpoint = String(s.endpoint);
      const res = await sendWebPush({
        subscription: { endpoint, p256dh: String(s.p256dh), auth: String(s.auth) },
        payloadJson,
        vapid,
        fetchImpl: this.fetchImpl,
      });
      if (res.ok) sent += 1;
      else if (res.gone) {
        this.sql.exec('DELETE FROM subscriptions WHERE endpoint = ?', endpoint);
        pruned += 1;
      }
    }
    return { sent, pruned };
  }

  private async dispatchReminder(row: ReminderRow) {
    const cfg = this.loadConfig();
    const meta = this.qFirst<SqlRow>('SELECT owner_key, origin FROM meta WHERE id = 1');
    const origin = String(meta?.origin ?? '');
    const isTest = row.task_id === 'test-reminder';
    const body = isTest ? '推送通道工作正常，点击打开今日任务' : formatBody(row.offset_minutes);
    const fullUrl = /^https?:\/\//i.test(row.url)
      ? row.url
      : `${origin}${row.url.startsWith('/') ? row.url : `/${row.url}`}`;
    const wp = cfg.webPushEnabled
      ? await this.dispatchWebPush(row, body, origin, String(meta?.owner_key ?? ''))
      : { sent: 0, pruned: 0 };
    const notification = {
      title: row.title,
      subtitle: isTest ? '推送测试' : 'Enaga · 待办提醒',
      body,
      fullUrl,
      taskId: row.task_id,
      offsetMinutes: row.offset_minutes,
    };
    const sendExt = async (kind: 'bark' | 'webhook', enabled: boolean, url: string) =>
      enabled && url
        ? (await sendExternalChannel({ kind, url, notification, fetchImpl: this.fetchImpl })).ok
        : null;
    return {
      webPushSent: wp.sent,
      webPushPruned: wp.pruned,
      barkOk: await sendExt('bark', cfg.barkEnabled, cfg.barkUrl),
      webhookOk: await sendExt('webhook', cfg.webhookEnabled, cfg.webhookUrl),
    };
  }

  private async handleTestPush(): Promise<Response> {
    const now = Date.now();
    const prev = this.qFirst<{ updated_at: number }>(
      'SELECT updated_at FROM rate_limits WHERE key = ?',
      'test_push',
    )?.updated_at;
    if (typeof prev === 'number' && now - prev < TEST_PUSH_COOLDOWN_MS) {
      return pushJson({ error: 'rate_limited' }, 429);
    }
    this.sql.exec(
      'INSERT OR REPLACE INTO rate_limits (key, updated_at) VALUES (?, ?)',
      'test_push',
      now,
    );
    return pushJson(
      {
        ok: true,
        results: await this.dispatchReminder({
          id: `test:${now}`,
          task_id: 'test-reminder',
          title: 'Enaga 测试提醒',
          offset_minutes: 0,
          url: '/tasks/today',
        }),
      },
      200,
    );
  }

  async alarm(): Promise<void> {
    this.ensureSchema();
    const now = Date.now();
    const cutoff = now + 15_000;
    const due = this.sql
      .exec<ReminderRow>(
        'SELECT id, task_id, title, offset_minutes, url FROM reminders WHERE fire_at <= ? ORDER BY fire_at ASC',
        cutoff,
      )
      .toArray();
    if (due.length === 0) return this.rescheduleAlarm();
    this.sql.exec('DELETE FROM reminders WHERE fire_at <= ?', cutoff);
    await this.rescheduleAlarm();
    if (isInQuietHours(now, this.loadConfig())) return;
    for (const row of due) await this.dispatchReminder(row);
  }
}
