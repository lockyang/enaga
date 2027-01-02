import { t, type TranslationKey } from '../../i18n';
import type { PushChannelConfig, PushTestResult } from '../../pwa/pushClient';

export const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

export const getTz = (): string => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export type Feedback = { kind: 'test' | 'ok' | 'err'; text: string };
export type ChannelDraft = Pick<
  PushChannelConfig,
  'barkEnabled' | 'barkUrl' | 'webhookEnabled' | 'webhookUrl'
>;

export const PRESET_KEYS = new Map<number, TranslationKey>([
  [0, 'push.preset.0'],
  [5, 'push.preset.5'],
  [15, 'push.preset.15'],
  [30, 'push.preset.30'],
  [60, 'push.preset.60'],
  [1440, 'push.preset.1440'],
]);

export const FB_STYLES: Record<Feedback['kind'], { id: string; cls: string }> = {
  test: {
    id: 'push-test-result',
    cls: 'rounded-[var(--radius-sm)] bg-[var(--accent-subtle)] px-3 py-2 text-[12px] text-[var(--accent-cobalt)]',
  },
  err: {
    id: 'push-error-message',
    cls: 'rounded-[var(--radius-sm)] bg-[var(--priority-high-bg)] px-3 py-2 text-[12px] text-[var(--status-danger)]',
  },
  ok: { id: 'push-status-message', cls: 'text-[12px] text-[var(--status-success)]' },
};

export const toDraft = (cfg: PushChannelConfig): ChannelDraft => ({
  barkEnabled: cfg.barkEnabled,
  barkUrl: cfg.barkUrl,
  webhookEnabled: cfg.webhookEnabled,
  webhookUrl: cfg.webhookUrl,
});

export function isChannelDraftDirty(draft: ChannelDraft, cfg: PushChannelConfig | null): boolean {
  if (!cfg) {
    return (
      draft.barkEnabled ||
      draft.webhookEnabled ||
      draft.barkUrl.trim().length > 0 ||
      draft.webhookUrl.trim().length > 0
    );
  }
  return (
    draft.barkEnabled !== cfg.barkEnabled ||
    draft.barkUrl.trim() !== cfg.barkUrl.trim() ||
    draft.webhookEnabled !== cfg.webhookEnabled ||
    draft.webhookUrl.trim() !== cfg.webhookUrl.trim()
  );
}

export function formatTestResult(res: PushTestResult): string {
  const failedCount = res.webPushFailed ?? 0;
  let web: string;
  if (res.webPushSent > 0) {
    web = t('push.test.webSent', { count: res.webPushSent });
  } else if (failedCount > 0) {
    const base = t('push.test.webFailed', { count: failedCount });
    web = res.webPushError ? `${base} (${res.webPushError})` : base;
  } else {
    web = t('push.test.webNone');
  }
  const pruned =
    res.webPushPruned > 0 ? t('push.test.webPruned', { count: res.webPushPruned }) : '';
  const fmt = (ok: boolean | null, detail?: string) => {
    if (ok === null) return t('push.test.disabled');
    if (ok) return t('push.test.ok');
    return detail ? t('push.test.failedDetail', { detail }) : t('push.test.failed');
  };
  return t('push.test.summary', {
    web,
    pruned,
    bark: fmt(res.barkOk, res.barkError),
    webhook: fmt(res.webhookOk, res.webhookError),
  });
}
