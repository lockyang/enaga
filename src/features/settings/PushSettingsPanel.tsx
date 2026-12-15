import { useLiveQuery } from 'dexie-react-hooks';
import { Bell, Clock, Info, Loader2, Send, Smartphone, Webhook } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Badge } from '../../components/ui/badge';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Separator } from '../../components/ui/separator';
import { Switch } from '../../components/ui/switch';
import {
  DEFAULT_TIMED_REMINDERS,
  REMINDER_PRESETS,
  normalizeReminders,
} from '../../core/reminders';
import { repos } from '../../db/singleton';
import { t, useI18n, type TranslationKey } from '../../i18n';
import {
  type PushChannelConfig,
  type PushSupportInfo,
  type PushTestResult,
  detectPushSupport,
  fetchPushConfig,
  getCurrentDevicePushEndpoint,
  savePushConfig,
  sendTestPush,
  subscribeCurrentDeviceWebPush,
  unsubscribeCurrentDeviceWebPush,
} from '../../pwa/pushClient';
import { triggerPushReminderSync } from '../../pwa/pushSyncBridge';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const getTz = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

type Feedback = { kind: 'test' | 'ok' | 'err'; text: string };
type ChannelDraft = Pick<
  PushChannelConfig,
  'barkEnabled' | 'barkUrl' | 'webhookEnabled' | 'webhookUrl'
>;
const PRESET_KEYS = new Map<number, TranslationKey>([
  [0, 'push.preset.0'],
  [5, 'push.preset.5'],
  [15, 'push.preset.15'],
  [30, 'push.preset.30'],
  [60, 'push.preset.60'],
  [1440, 'push.preset.1440'],
]);
const FB_STYLES: Record<Feedback['kind'], { id: string; cls: string }> = {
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

function formatTestResult(res: PushTestResult): string {
  const web =
    res.webPushSent > 0
      ? t('push.test.webSent', { count: res.webPushSent })
      : t('push.test.webNone');
  const pruned =
    res.webPushPruned > 0 ? t('push.test.webPruned', { count: res.webPushPruned }) : '';
  const fmt = (ok: boolean | null) =>
    t(ok === null ? 'push.test.disabled' : ok ? 'push.test.ok' : 'push.test.failed');
  return t('push.test.summary', {
    web,
    pruned,
    bark: fmt(res.barkOk),
    webhook: fmt(res.webhookOk),
  });
}

const toDraft = (cfg: PushChannelConfig): ChannelDraft => ({
  barkEnabled: cfg.barkEnabled,
  barkUrl: cfg.barkUrl,
  webhookEnabled: cfg.webhookEnabled,
  webhookUrl: cfg.webhookUrl,
});

function usePushRemote(auth: boolean) {
  const [cfg, setCfg] = useState<PushChannelConfig | null>(null);
  const [subCount, setSubCount] = useState(0);
  const [pendingCount, setPendingCount] = useState(0);
  const [endpoint, setEndpoint] = useState<string | null>(null);
  const [draft, setDraft] = useState<ChannelDraft>({
    barkEnabled: false,
    barkUrl: '',
    webhookEnabled: false,
    webhookUrl: '',
  });

  useEffect(() => {
    let off = false;
    void Promise.all([
      fetchPushConfig(auth).catch(() => null),
      getCurrentDevicePushEndpoint().catch(() => null),
    ]).then(([res, ep]) => {
      if (off) return;
      setEndpoint(ep);
      if (!res) return;
      setCfg(res.config);
      setSubCount(res.subscriptionCount);
      setPendingCount(res.pendingReminderCount);
      setDraft(toDraft(res.config));
    });
    return () => {
      off = true;
    };
  }, [auth]);

  return {
    cfg,
    setCfg,
    subCount,
    setSubCount,
    pendingCount,
    endpoint,
    setEndpoint,
    draft,
    setDraft,
  };
}

function usePushActions(
  auth: boolean,
  remote: ReturnType<typeof usePushRemote>,
  quiet: { quietEnabled: boolean; quietStart: string; quietEnd: string },
) {
  const [busy, setBusy] = useState<'web' | 'save' | 'test' | null>(null);
  const [feedback, setFeedback] = useState<Feedback | null>(null);

  const run = async (kind: 'web' | 'save' | 'test', fn: () => Promise<void>, errMsg: string) => {
    setBusy(kind);
    setFeedback(null);
    try {
      await fn();
    } catch (err) {
      setFeedback({ kind: 'err', text: err instanceof Error ? err.message : errMsg });
    } finally {
      setBusy(null);
    }
  };

  const toggleWeb = (next: boolean) =>
    void run(
      'web',
      async () => {
        const res = next
          ? await subscribeCurrentDeviceWebPush(auth)
          : await unsubscribeCurrentDeviceWebPush(auth);
        remote.setEndpoint(next ? await getCurrentDevicePushEndpoint() : null);
        remote.setSubCount(res.subscriptionCount);
        if (next) remote.setCfg((p) => (p ? { ...p, webPushEnabled: true } : p));
        setFeedback({ kind: 'ok', text: t(next ? 'push.web.enabled' : 'push.web.disabled') });
        triggerPushReminderSync();
      },
      t('push.web.error'),
    );

  const saveChannels = () =>
    void run(
      'save',
      async () => {
        const next = await savePushConfig(
          {
            ...remote.draft,
            barkUrl: remote.draft.barkUrl.trim(),
            webhookUrl: remote.draft.webhookUrl.trim(),
            ...quiet,
            timeZone: getTz(),
          },
          auth,
        );
        remote.setCfg(next);
        remote.setDraft(toDraft(next));
        await repos.updateSettings({
          quietHoursEnabled: quiet.quietEnabled,
          quietHoursStart: quiet.quietStart,
          quietHoursEnd: quiet.quietEnd,
        });
        syncController.notifyLocalChange();
        triggerPushReminderSync();
        setFeedback({ kind: 'ok', text: t('push.channels.saved') });
      },
      t('push.channels.saveError'),
    );

  const sendTest = () =>
    void run(
      'test',
      async () => setFeedback({ kind: 'test', text: formatTestResult(await sendTestPush(auth)) }),
      t('push.test.error'),
    );

  return { busy, feedback, setFeedback, toggleWeb, saveChannels, sendTest };
}

function usePushController(auth: boolean) {
  const settings = useLiveQuery(() => repos.getSettings(), []);
  const remote = usePushRemote(auth);
  const [qDraft, setQDraft] = useState<{ start?: string; end?: string }>({});

  const offsets =
    settings?.defaultReminderOffsets !== undefined
      ? normalizeReminders(settings.defaultReminderOffsets)
      : [...DEFAULT_TIMED_REMINDERS];
  const quietEnabled = settings?.quietHoursEnabled ?? remote.cfg?.quietEnabled ?? false;
  const quietStart = qDraft.start ?? settings?.quietHoursStart ?? remote.cfg?.quietStart ?? '23:00';
  const quietEnd = qDraft.end ?? settings?.quietHoursEnd ?? remote.cfg?.quietEnd ?? '08:00';
  const actions = usePushActions(auth, remote, { quietEnabled, quietStart, quietEnd });

  return {
    subscribed: Boolean(remote.endpoint) && (remote.cfg?.webPushEnabled ?? true),
    subCount: remote.subCount,
    pendingCount: remote.pendingCount,
    offsets,
    quietEnabled,
    quietStart,
    quietEnd,
    draft: remote.draft,
    setDraft: remote.setDraft,
    busy: actions.busy,
    feedback: actions.feedback,
    toggleWeb: actions.toggleWeb,
    saveChannels: actions.saveChannels,
    sendTest: actions.sendTest,
    toggleOffset: (m: number) => {
      const next = offsets.includes(m)
        ? offsets.filter((v) => v !== m)
        : normalizeReminders([...offsets, m]);
      void repos
        .updateSettings({ defaultReminderOffsets: next })
        .then(() => syncController.notifyLocalChange());
    },
    toggleQuiet: (enabled: boolean) => {
      actions.setFeedback(null);
      void repos.updateSettings({ quietHoursEnabled: enabled }).then(() => {
        syncController.notifyLocalChange();
        triggerPushReminderSync();
      });
      void savePushConfig({ quietEnabled: enabled, quietStart, quietEnd, timeZone: getTz() }, auth)
        .then(remote.setCfg)
        .catch(() => undefined);
    },
    changeQuietTime: (f: 'start' | 'end', val: string) => {
      setQDraft((d) => ({ ...d, [f]: val }));
      if (TIME_RE.test(val))
        void repos
          .updateSettings(f === 'start' ? { quietHoursStart: val } : { quietHoursEnd: val })
          .then(() => syncController.notifyLocalChange());
    },
  };
}

function WebPushSection({
  support,
  s,
}: {
  support: PushSupportInfo;
  s: ReturnType<typeof usePushController>;
}) {
  const { t: translate } = useI18n();
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Smartphone className="h-4 w-4 text-[var(--accent-cobalt)]" />
            <span className="text-[13px] font-medium text-[var(--text-primary)]">
              {translate('push.web.title')}
            </span>
            <Badge
              variant={s.subCount > 0 ? 'accent' : 'secondary'}
              data-testid="push-device-count-badge"
              className="tabular-readout"
            >
              {translate('push.web.devices', { count: s.subCount })}
            </Badge>
            {s.pendingCount > 0 ? (
              <Badge variant="outline" className="tabular-readout">
                {translate('push.web.pending', { count: s.pendingCount })}
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
            {translate('push.web.desc')}
          </p>
        </div>
        <Switch
          data-testid="push-web-toggle"
          aria-label={translate('push.web.toggleAria')}
          checked={s.subscribed}
          disabled={s.busy === 'web' || !support.supported}
          onCheckedChange={s.toggleWeb}
        />
      </div>
      {support.needsInstallForIos ? (
        <div
          data-testid="push-ios-install-hint"
          className="mt-3 flex items-start gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--accent-subtle)] px-3 py-2 text-[12px] text-[var(--text-primary)]"
        >
          <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-cobalt)]" />
          <span>{translate('push.web.iosInstall')}</span>
        </div>
      ) : support.permission === 'denied' ? (
        <p className="mt-2 text-[12px] text-[var(--status-warning)]">
          {translate('push.web.denied')}
        </p>
      ) : !support.supported ? (
        <p className="mt-2 text-[12px] text-[var(--text-muted)]">
          {translate('push.web.unsupported')}
        </p>
      ) : null}
    </section>
  );
}

function ReminderQuietSection({ s }: { s: ReturnType<typeof usePushController> }) {
  const { t: translate } = useI18n();
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-[var(--accent-cobalt)]" />
        <h3 className="text-[13px] font-medium text-[var(--text-primary)]">
          {translate('push.reminder.title')}
        </h3>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {REMINDER_PRESETS.map((p) => {
          const on = s.offsets.includes(p.minutes);
          const key = PRESET_KEYS.get(p.minutes);
          return (
            <Button
              key={p.minutes}
              type="button"
              variant={on ? 'secondary' : 'outline'}
              size="sm"
              data-testid={`default-reminder-${p.minutes}`}
              aria-pressed={on}
              onClick={() => s.toggleOffset(p.minutes)}
              className={
                on
                  ? 'border-[var(--accent-cobalt)] bg-[var(--accent-subtle)] text-[var(--accent-cobalt)] hover:bg-[var(--accent-subtle)]'
                  : 'text-[var(--text-secondary)]'
              }
            >
              {key ? translate(key) : p.shortLabel}
            </Button>
          );
        })}
      </div>
      <Separator className="my-3.5" />
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
          <Clock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span>{translate('push.quiet.title')}</span>
        </div>
        <Switch
          data-testid="push-quiet-toggle"
          aria-label={translate('push.quiet.toggleAria')}
          checked={s.quietEnabled}
          onCheckedChange={s.toggleQuiet}
        />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)]">
        <span>{translate('push.quiet.start')}</span>
        <Input
          type="time"
          data-testid="push-quiet-start"
          aria-label={translate('push.quiet.startAria')}
          value={s.quietStart}
          onChange={(e) => s.changeQuietTime('start', e.target.value)}
          className="tabular-readout w-28"
        />
        <span>{translate('push.quiet.end')}</span>
        <Input
          type="time"
          data-testid="push-quiet-end"
          aria-label={translate('push.quiet.endAria')}
          value={s.quietEnd}
          onChange={(e) => s.changeQuietTime('end', e.target.value)}
          className="tabular-readout w-28"
        />
      </div>
    </section>
  );
}

function ExternalChannelSection({ s }: { s: ReturnType<typeof usePushController> }) {
  const { t: translate } = useI18n();
  const rows = [
    {
      key: 'bark' as const,
      label: translate('push.bark.label'),
      placeholder: translate('push.bark.placeholder'),
      enabled: s.draft.barkEnabled,
      url: s.draft.barkUrl,
    },
    {
      key: 'webhook' as const,
      label: translate('push.webhook.label'),
      placeholder: 'https://example.com/webhook',
      enabled: s.draft.webhookEnabled,
      url: s.draft.webhookUrl,
    },
  ];
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-center gap-2">
        <Webhook className="h-4 w-4 text-[var(--accent-cobalt)]" />
        <h3 className="text-[13px] font-medium text-[var(--text-primary)]">
          {translate('push.channels.title')}
        </h3>
      </div>
      <div className="mt-3 flex flex-col gap-3">
        {rows.map((r) => (
          <div key={r.key} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--text-primary)]">{r.label}</span>
              <Switch
                data-testid={`push-${r.key}-toggle`}
                aria-label={translate('push.channel.toggleAria', { label: r.label })}
                checked={r.enabled}
                onCheckedChange={(v) => s.setDraft((d) => ({ ...d, [`${r.key}Enabled`]: v }))}
              />
            </div>
            <Input
              data-testid={`push-${r.key}-url`}
              aria-label={translate('push.channel.urlAria', { label: r.label })}
              placeholder={r.placeholder}
              value={r.url}
              onChange={(e) => s.setDraft((d) => ({ ...d, [`${r.key}Url`]: e.target.value }))}
            />
          </div>
        ))}
      </div>
      <div className="mt-3.5 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          data-testid="push-save-channels-btn"
          disabled={s.busy !== null}
          onClick={s.saveChannels}
        >
          {s.busy === 'save' ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
          <span>{translate('push.channels.saveBtn')}</span>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          data-testid="push-test-btn"
          disabled={s.busy !== null}
          onClick={s.sendTest}
        >
          {s.busy === 'test' ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Send className="h-3.5 w-3.5" />
          )}
          <span>{translate('push.channels.testBtn')}</span>
        </Button>
      </div>
    </section>
  );
}

export function PushSettingsPanel() {
  const syncState = useAppStore((s) => s.syncState);
  const auth = syncState.status !== 'unauthenticated' && syncState.user !== null;
  const support = useMemo(() => detectPushSupport(), []);
  const s = usePushController(auth);
  const fbMeta = s.feedback ? FB_STYLES[s.feedback.kind] : null;

  return (
    <div data-testid="push-settings-panel" className="flex flex-col gap-4">
      <WebPushSection support={support} s={s} />
      <ReminderQuietSection s={s} />
      <ExternalChannelSection s={s} />
      {s.feedback && fbMeta ? (
        <p data-testid={fbMeta.id} className={fbMeta.cls}>
          {s.feedback.text}
        </p>
      ) : null}
    </div>
  );
}
