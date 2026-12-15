import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Monitor, Moon, RefreshCw, RotateCcw, Sun } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Switch } from '../../components/ui/switch';
import { DEFAULT_PM_THRESHOLD_HOUR, type UserSettingsEntity } from '../../core/types';
import { repos } from '../../db/singleton';
import {
  checkForPwaUpdate,
  forceRefreshPwaCache,
  getAppBuildId,
} from '../../pwa/registerPwaUpdates';
import { useAppStore, type ThemePreference } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import { SPRING_TACTILE } from '../../ui/motion/presets';
import { ClipboardSettingsSection } from './ClipboardSettingsSection';
import { QuickAddSettingsSection } from './QuickAddSettingsSection';

const THEME_OPTIONS: readonly {
  readonly value: ThemePreference;
  readonly label: string;
  readonly icon: typeof Sun;
}[] = [
  { value: 'light', label: '浅色', icon: Sun },
  { value: 'dark', label: '深色', icon: Moon },
  { value: 'system', label: '跟随系统', icon: Monitor },
];

function SettingToggleRow({
  testId,
  title,
  description,
  checked,
  onToggle,
}: {
  readonly testId: string;
  readonly title: string;
  readonly description: string;
  readonly checked: boolean;
  readonly onToggle: () => void;
}) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-[var(--border-subtle)] py-3 last:border-b-0">
      <div className="min-w-0">
        <div className="text-[13px] font-medium text-[var(--text-primary)]">{title}</div>
        <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">{description}</div>
      </div>

      <Switch
        data-testid={testId}
        aria-label={title}
        checked={checked}
        onCheckedChange={() => onToggle()}
      />
    </div>
  );
}

function ThemeSelectorSection({
  currentTheme,
  onSelect,
}: {
  readonly currentTheme: ThemePreference;
  readonly onSelect: (pref: ThemePreference) => void;
}) {
  return (
    <section>
      <h3 className="mb-2 text-[12px] font-medium text-[var(--text-secondary)]">外观主题</h3>
      <div className="grid grid-cols-3 gap-2">
        {THEME_OPTIONS.map((opt) => {
          const Icon = opt.icon;
          const active = currentTheme === opt.value;
          return (
            <Button
              key={opt.value}
              type="button"
              variant={active ? 'secondary' : 'outline'}
              data-testid={`settings-theme-${opt.value}`}
              aria-pressed={active}
              onClick={() => onSelect(opt.value)}
              className={
                active
                  ? 'relative h-9 gap-1.5 overflow-hidden rounded-[var(--radius-md)] border-[var(--accent-cobalt)] bg-transparent text-[13px] text-[var(--accent-cobalt)] hover:bg-transparent'
                  : 'relative h-9 gap-1.5 rounded-[var(--radius-md)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-secondary)]'
              }
            >
              {active ? (
                <m.span
                  layoutId="settings-theme-pill"
                  transition={SPRING_TACTILE}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[var(--accent-subtle)]"
                />
              ) : null}
              <Icon className="relative z-10 h-4 w-4" aria-hidden="true" />
              <span className="relative z-10">{opt.label}</span>
            </Button>
          );
        })}
      </div>
    </section>
  );
}

function OnboardingGuideSection({
  onOpenGuide,
  onResetOnboarding,
}: {
  readonly onOpenGuide: () => void;
  readonly onResetOnboarding: () => void;
}) {
  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-medium text-[var(--text-primary)]">引导与快捷键指南</div>
          <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            随时查看智能输入语法、快捷键或重置本机引导提示
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="settings-open-guide-btn"
            onClick={onOpenGuide}
            className="h-8 gap-1.5 text-[12px]"
          >
            <BookOpen className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" aria-hidden="true" />
            <span>打开使用指南</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            data-testid="settings-reset-onboarding-btn"
            onClick={onResetOnboarding}
            className="h-8 gap-1.5 text-[12px] text-[var(--text-secondary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>重置引导提示</span>
          </Button>
        </div>
      </div>
    </section>
  );
}

function AppUpdateSection() {
  const [statusText, setStatusText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCheckUpdate = async () => {
    setBusy(true);
    setStatusText(null);
    try {
      const result = await checkForPwaUpdate();
      if (result === 'updated') {
        setStatusText('发现新版本，正在自动刷新…');
      } else if (result === 'up-to-date') {
        setStatusText('当前已是最新版本');
      } else {
        setStatusText('当前环境未启用离线缓存，可直接刷新页面');
      }
    } catch {
      setStatusText('检查更新失败，请检查网络连接');
    } finally {
      setBusy(false);
    }
  };

  const handleForceRefresh = async () => {
    setBusy(true);
    setStatusText('正在清理静态资源缓存并重新加载…');
    try {
      await forceRefreshPwaCache();
    } catch {
      setBusy(false);
      setStatusText('清理缓存失败，请重试');
    }
  };

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-medium text-[var(--text-primary)]">应用版本与更新</div>
          <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            构建版本{' '}
            <span className="tabular-readout font-medium text-[var(--text-primary)]">
              {getAppBuildId()}
            </span>
            （刷新缓存不会删除本地任务）
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy}
            data-testid="pwa-check-update-btn"
            onClick={() => void handleCheckUpdate()}
            className="h-8 gap-1.5 text-[12px]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
            <span>检查更新</span>
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={busy}
            data-testid="pwa-force-refresh-btn"
            onClick={() => void handleForceRefresh()}
            className="h-8 gap-1.5 text-[12px] text-[var(--text-secondary)]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>强制刷新缓存</span>
          </Button>
        </div>
      </div>
      {statusText ? (
        <p className="mt-2 text-[12px] text-[var(--accent-cobalt)]">{statusText}</p>
      ) : null}
    </section>
  );
}

function WeekStartSection({
  weekStart,
  onChange,
}: {
  readonly weekStart: 0 | 1;
  readonly onChange: (value: 0 | 1) => void;
}) {
  return (
    <section>
      <h3 className="mb-2 text-[12px] font-medium text-[var(--text-secondary)]">每周起始日</h3>
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            { value: 1, label: '周一' },
            { value: 0, label: '周日' },
          ] as const
        ).map((option) => {
          const active = weekStart === option.value;
          return (
            <Button
              key={option.value}
              type="button"
              variant={active ? 'secondary' : 'outline'}
              data-testid={`settings-weekstart-${option.value}`}
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={
                active
                  ? 'relative h-9 overflow-hidden rounded-[var(--radius-md)] border-[var(--accent-cobalt)] bg-transparent text-[13px] text-[var(--accent-cobalt)] hover:bg-transparent'
                  : 'relative h-9 rounded-[var(--radius-md)] bg-[var(--bg-canvas)] text-[13px] text-[var(--text-secondary)]'
              }
            >
              {active ? (
                <m.span
                  layoutId="settings-weekstart-pill"
                  transition={SPRING_TACTILE}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[var(--accent-subtle)]"
                />
              ) : null}
              <span className="relative z-10">{option.label}</span>
            </Button>
          );
        })}
      </div>
    </section>
  );
}

export function AppearanceSettingsPanel() {
  const storeTheme = useAppStore((state) => state.themePreference);
  const setThemePreference = useAppStore((state) => state.setThemePreference);
  const openGuide = useAppStore((state) => state.openGuide);
  const resetOnboarding = useAppStore((state) => state.resetOnboarding);
  const settings = useLiveQuery(() => repos.getSettings(), []);

  const currentTheme = settings?.theme ?? storeTheme;
  const weekStart = settings?.weekStart ?? 1;
  const showOverdueInToday = settings?.showOverdueInToday ?? true;
  const enableSwipeGestures = settings?.enableSwipeGestures ?? true;
  const showLunarCalendar = settings?.showLunarCalendar ?? true;
  const enableClipboardDetection = settings?.enableClipboardDetection ?? true;
  const pmThresholdHour = settings?.pmThresholdHour ?? DEFAULT_PM_THRESHOLD_HOUR;

  const updateSetting = (patch: Partial<UserSettingsEntity>) => {
    void repos.updateSettings(patch).then(() => {
      syncController.notifyLocalChange();
    });
  };

  const handleThemeSelect = (pref: ThemePreference) => {
    setThemePreference(pref);
    updateSetting({ theme: pref });
  };

  return (
    <div data-testid="appearance-settings-panel" className="flex flex-col gap-5">
      <ThemeSelectorSection currentTheme={currentTheme} onSelect={handleThemeSelect} />

      <WeekStartSection
        weekStart={weekStart}
        onChange={(value) => updateSetting({ weekStart: value })}
      />

      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5">
        <SettingToggleRow
          testId="settings-show-overdue"
          title="在「今天」视图显示已过期任务"
          description="将逾期未完成任务折叠置顶，便于一键顺延至今天"
          checked={showOverdueInToday}
          onToggle={() => updateSetting({ showOverdueInToday: !showOverdueInToday })}
        />
        <SettingToggleRow
          testId="settings-enable-swipe"
          title="启用移动端列表左滑手势"
          description="左滑任务行快速改期或移入垃圾桶（保留 24px 边缘防误触）"
          checked={enableSwipeGestures}
          onToggle={() => updateSetting({ enableSwipeGestures: !enableSwipeGestures })}
        />
        <SettingToggleRow
          testId="settings-show-lunar"
          title="显示农历与传统节日"
          description="在日历视图与日期选择器中显示农历日期、节气及传统节日"
          checked={showLunarCalendar}
          onToggle={() => updateSetting({ showLunarCalendar: !showLunarCalendar })}
        />
      </section>

      <QuickAddSettingsSection
        pmThresholdHour={pmThresholdHour}
        onChange={(hour) => updateSetting({ pmThresholdHour: hour })}
      />

      <ClipboardSettingsSection
        enabled={enableClipboardDetection}
        onToggle={() => updateSetting({ enableClipboardDetection: !enableClipboardDetection })}
      />

      <OnboardingGuideSection
        onOpenGuide={() => openGuide('quickstart')}
        onResetOnboarding={resetOnboarding}
      />

      <AppUpdateSection />
    </div>
  );
}
