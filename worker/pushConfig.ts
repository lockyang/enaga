import type { PushChannelConfig } from './types';

export const DEFAULT_CONFIG: PushChannelConfig = {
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

export const normalizeTz = (tz?: string): string => {
  const c = tz?.trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: c });
    return c;
  } catch {
    return 'UTC';
  }
};

export const parseHhMm = (val?: string): number | null => {
  const m = val ? /^([01]\d|2[0-3]):([0-5]\d)$/.exec(val.trim()) : null;
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export function isInQuietHours(epochMs: number, cfg: PushChannelConfig): boolean {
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

export function formatBody(offset: number): string {
  if (offset <= 0) return '任务已到设定时间';
  if (offset % 1440 === 0) return `提前 ${offset / 1440} 天提醒`;
  if (offset % 60 === 0) return `提前 ${offset / 60} 小时提醒`;
  return `提前 ${offset} 分钟提醒`;
}

export function mergeConfig(
  cur: PushChannelConfig,
  p: Partial<PushChannelConfig>,
): PushChannelConfig {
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
