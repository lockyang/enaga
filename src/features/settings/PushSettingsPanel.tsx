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
type ChannelDraft = {
  barkEnabled: boolean;
  barkUrl: string;
  webhookEnabled: boolean;
  webhookUrl: string;
};

function formatTestResult(res: PushTestResult): string {
  const web = res.webPushSent > 0 ? `Web Push ${res.webPushSent} 台成功` : 'Web Push 未发送';
  const pruned = res.webPushPruned > 0 ? `（清理 ${res.webPushPruned} 个失效订阅）` : '';
  const fmt = (ok: boolean | null) => (ok === null ? '未启用' : ok ? '成功' : '失败');
  return `${web}${pruned} · Bark ${fmt(res.barkOk)} · Webhook ${fmt(res.webhookOk)}`;
}

function toDraft(cfg: PushChannelConfig): ChannelDraft {
  return {
    barkEnabled: cfg.barkEnabled,
    barkUrl: cfg.barkUrl,
    webhookEnabled: cfg.webhookEnabled,
    webhookUrl: cfg.webhookUrl,
  };
}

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
        setFeedback({
          kind: 'ok',
          text: next ? '当前设备已开启 Web Push 通知' : '当前设备已取消 Web Push 订阅',
        });
        triggerPushReminderSync();
      },
      '操作 Web Push 订阅失败',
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
        setFeedback({ kind: 'ok', text: '推送通道与免打扰设置已保存' });
      },
      '保存推送设置失败',
    );

  const sendTest = () =>
    void run(
      'test',
      async () => setFeedback({ kind: 'test', text: formatTestResult(await sendTestPush(auth)) }),
      '发送测试推送失败',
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
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Smartphone className="h-4 w-4 text-[var(--accent-cobalt)]" />
            <span className="text-[13px] font-medium text-[var(--text-primary)]">
              Web Push 通知
            </span>
            <Badge
              variant={s.subCount > 0 ? 'accent' : 'secondary'}
              data-testid="push-device-count-badge"
              className="tabular-readout"
            >
              已订阅 {s.subCount} 台设备
            </Badge>
            {s.pendingCount > 0 ? (
              <Badge variant="outline" className="tabular-readout">
                待发 {s.pendingCount} 条
              </Badge>
            ) : null}
          </div>
          <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
            浏览器或 PWA 后台准时推送提醒，支持直接在通知上延后。
          </p>
        </div>
        <Switch
          data-testid="push-web-toggle"
          aria-label="开启本设备 Web Push 推送"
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
          <span>
            iOS 需先点击 Safari 底部「分享 → 添加到主屏幕」安装后才支持 Web Push；下方 Bark
            在浏览器即可直接使用。
          </span>
        </div>
      ) : support.permission === 'denied' ? (
        <p className="mt-2 text-[12px] text-[var(--status-warning)]">
          浏览器已拒绝通知权限，请在网站设置中重新允许通知。
        </p>
      ) : !support.supported ? (
        <p className="mt-2 text-[12px] text-[var(--text-muted)]">
          当前浏览器不支持 Web Push，可使用下方 Bark 或 Webhook 通道。
        </p>
      ) : null}
    </section>
  );
}

function ReminderQuietSection({ s }: { s: ReturnType<typeof usePushController> }) {
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-center gap-2">
        <Bell className="h-4 w-4 text-[var(--accent-cobalt)]" />
        <h3 className="text-[13px] font-medium text-[var(--text-primary)]">默认提前提醒</h3>
      </div>
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {REMINDER_PRESETS.map((p) => {
          const on = s.offsets.includes(p.minutes);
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
              {p.shortLabel}
            </Button>
          );
        })}
      </div>
      <Separator className="my-3.5" />
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
          <Clock className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span>免打扰时段</span>
        </div>
        <Switch
          data-testid="push-quiet-toggle"
          aria-label="开启免打扰时段"
          checked={s.quietEnabled}
          onCheckedChange={s.toggleQuiet}
        />
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[12px] text-[var(--text-secondary)]">
        <span>开始</span>
        <Input
          type="time"
          data-testid="push-quiet-start"
          aria-label="免打扰开始时间"
          value={s.quietStart}
          onChange={(e) => s.changeQuietTime('start', e.target.value)}
          className="tabular-readout w-28"
        />
        <span>结束</span>
        <Input
          type="time"
          data-testid="push-quiet-end"
          aria-label="免打扰结束时间"
          value={s.quietEnd}
          onChange={(e) => s.changeQuietTime('end', e.target.value)}
          className="tabular-readout w-28"
        />
      </div>
    </section>
  );
}

function ExternalChannelSection({ s }: { s: ReturnType<typeof usePushController> }) {
  const rows = [
    {
      key: 'bark' as const,
      label: 'Bark 推送',
      placeholder: 'https://api.day.app/你的Key',
      enabled: s.draft.barkEnabled,
      url: s.draft.barkUrl,
    },
    {
      key: 'webhook' as const,
      label: 'Webhook 通知',
      placeholder: 'https://example.com/webhook',
      enabled: s.draft.webhookEnabled,
      url: s.draft.webhookUrl,
    },
  ];
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex items-center gap-2">
        <Webhook className="h-4 w-4 text-[var(--accent-cobalt)]" />
        <h3 className="text-[13px] font-medium text-[var(--text-primary)]">Bark / Webhook 通道</h3>
      </div>
      <div className="mt-3 flex flex-col gap-3">
        {rows.map((r) => (
          <div key={r.key} className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] font-medium text-[var(--text-primary)]">{r.label}</span>
              <Switch
                data-testid={`push-${r.key}-toggle`}
                aria-label={`开启 ${r.label}`}
                checked={r.enabled}
                onCheckedChange={(v) => s.setDraft((d) => ({ ...d, [`${r.key}Enabled`]: v }))}
              />
            </div>
            <Input
              data-testid={`push-${r.key}-url`}
              aria-label={`${r.label}地址`}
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
          <span>保存推送设置</span>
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
          <span>发送测试推送</span>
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
  const fbClass =
    s.feedback?.kind === 'test'
      ? 'rounded-[var(--radius-sm)] bg-[var(--accent-subtle)] px-3 py-2 text-[12px] text-[var(--accent-cobalt)]'
      : s.feedback?.kind === 'err'
        ? 'rounded-[var(--radius-sm)] bg-[var(--priority-high-bg)] px-3 py-2 text-[12px] text-[var(--status-danger)]'
        : 'text-[12px] text-[var(--status-success)]';
  const fbTestId =
    s.feedback?.kind === 'test'
      ? 'push-test-result'
      : s.feedback?.kind === 'err'
        ? 'push-error-message'
        : 'push-status-message';

  return (
    <div data-testid="push-settings-panel" className="flex flex-col gap-4">
      <WebPushSection support={support} s={s} />
      <ReminderQuietSection s={s} />
      <ExternalChannelSection s={s} />
      {s.feedback ? (
        <p data-testid={fbTestId} className={fbClass}>
          {s.feedback.text}
        </p>
      ) : null}
    </div>
  );
}
