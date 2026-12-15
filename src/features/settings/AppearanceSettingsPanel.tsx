import { useLiveQuery } from 'dexie-react-hooks';
import { BookOpen, Globe, Monitor, Moon, RefreshCw, RotateCcw, Sun } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Switch } from '../../components/ui/switch';
import { DEFAULT_PM_THRESHOLD_HOUR, type UserSettingsEntity } from '../../core/types';
import { repos } from '../../db/singleton';
import { useI18n, type LanguagePreference, type TranslationKey } from '../../i18n';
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

interface SelectorOption<T extends string | number> {
  readonly value: T;
  readonly labelKey: TranslationKey;
  readonly icon?: typeof Sun;
}

const THEME_OPTIONS: readonly SelectorOption<ThemePreference>[] = [
  { value: 'light', labelKey: 'settings.theme.light', icon: Sun },
  { value: 'dark', labelKey: 'settings.theme.dark', icon: Moon },
  { value: 'system', labelKey: 'settings.theme.system', icon: Monitor },
];

const LANGUAGE_OPTIONS: readonly SelectorOption<LanguagePreference>[] = [
  { value: 'system', labelKey: 'settings.language.system', icon: Monitor },
  { value: 'en', labelKey: 'settings.language.en', icon: Globe },
  { value: 'zh-CN', labelKey: 'settings.language.zhCN', icon: Globe },
];

const WEEK_START_OPTIONS: readonly SelectorOption<0 | 1>[] = [
  { value: 1, labelKey: 'settings.weekStart.monday' },
  { value: 0, labelKey: 'settings.weekStart.sunday' },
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

function OptionSelectorSection<T extends string | number>({
  title,
  testIdPrefix,
  columns,
  options,
  currentValue,
  onSelect,
}: {
  readonly title: string;
  readonly testIdPrefix: string;
  readonly columns: 2 | 3;
  readonly options: readonly SelectorOption<T>[];
  readonly currentValue: T;
  readonly onSelect: (value: T) => void;
}) {
  const { t } = useI18n();
  const gridClass = columns === 3 ? 'grid grid-cols-3 gap-2' : 'grid grid-cols-2 gap-2';

  return (
    <section>
      <h3 className="mb-2 text-[12px] font-medium text-[var(--text-secondary)]">{title}</h3>
      <div className={gridClass}>
        {options.map((opt) => {
          const Icon = opt.icon;
          const active = currentValue === opt.value;
          return (
            <Button
              key={String(opt.value)}
              type="button"
              variant={active ? 'secondary' : 'outline'}
              data-testid={`${testIdPrefix}-${String(opt.value)}`}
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
                  layoutId={`${testIdPrefix}-pill`}
                  transition={SPRING_TACTILE}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 bg-[var(--accent-subtle)]"
                />
              ) : null}
              {Icon ? <Icon className="relative z-10 h-4 w-4" aria-hidden="true" /> : null}
              <span className="relative z-10">{t(opt.labelKey)}</span>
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
  const { t } = useI18n();

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            {t('settings.guide.title')}
          </div>
          <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {t('settings.guide.desc')}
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
            <span>{t('settings.guide.open')}</span>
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
            <span>{t('settings.guide.reset')}</span>
          </Button>
        </div>
      </div>
    </section>
  );
}

function AppUpdateSection() {
  const { t } = useI18n();
  const [statusText, setStatusText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleCheckUpdate = async () => {
    setBusy(true);
    setStatusText(null);
    try {
      const result = await checkForPwaUpdate();
      if (result === 'updated') {
        setStatusText(t('settings.update.found'));
      } else if (result === 'up-to-date') {
        setStatusText(t('settings.update.upToDate'));
      } else {
        setStatusText(t('settings.update.noCache'));
      }
    } catch {
      setStatusText(t('settings.update.checkError'));
    } finally {
      setBusy(false);
    }
  };

  const handleForceRefresh = async () => {
    setBusy(true);
    setStatusText(t('settings.update.clearing'));
    try {
      await forceRefreshPwaCache();
    } catch {
      setBusy(false);
      setStatusText(t('settings.update.clearError'));
    }
  };

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[13px] font-medium text-[var(--text-primary)]">
            {t('settings.update.title')}
          </div>
          <div className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
            {t('settings.update.buildPrefix')}
            <span className="tabular-readout font-medium text-[var(--text-primary)]">
              {getAppBuildId()}
            </span>
            {t('settings.update.buildSuffix')}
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
            <span>{t('settings.update.checkBtn')}</span>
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
            <span>{t('settings.update.forceBtn')}</span>
          </Button>
        </div>
      </div>
      {statusText ? (
        <p className="mt-2 text-[12px] text-[var(--accent-cobalt)]">{statusText}</p>
      ) : null}
    </section>
  );
}

function BehaviorToggleSection({
  showOverdueInToday,
  enableSwipeGestures,
  showLunarCalendar,
  onUpdate,
}: {
  readonly showOverdueInToday: boolean;
  readonly enableSwipeGestures: boolean;
  readonly showLunarCalendar: boolean;
  readonly onUpdate: (patch: Partial<UserSettingsEntity>) => void;
}) {
  const { t } = useI18n();

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3.5">
      <SettingToggleRow
        testId="settings-show-overdue"
        title={t('settings.overdue.title')}
        description={t('settings.overdue.desc')}
        checked={showOverdueInToday}
        onToggle={() => onUpdate({ showOverdueInToday: !showOverdueInToday })}
      />
      <SettingToggleRow
        testId="settings-enable-swipe"
        title={t('settings.swipe.title')}
        description={t('settings.swipe.desc')}
        checked={enableSwipeGestures}
        onToggle={() => onUpdate({ enableSwipeGestures: !enableSwipeGestures })}
      />
      <SettingToggleRow
        testId="settings-show-lunar"
        title={t('settings.lunar.title')}
        description={t('settings.lunar.desc')}
        checked={showLunarCalendar}
        onToggle={() => onUpdate({ showLunarCalendar: !showLunarCalendar })}
      />
    </section>
  );
}

export function AppearanceSettingsPanel() {
  const { preference: storeLanguage, setLanguage: setLanguagePreference, t } = useI18n();
  const storeTheme = useAppStore((state) => state.themePreference);
  const setThemePreference = useAppStore((state) => state.setThemePreference);
  const openGuide = useAppStore((state) => state.openGuide);
  const resetOnboarding = useAppStore((state) => state.resetOnboarding);
  const settings = useLiveQuery(() => repos.getSettings(), []);

  const currentTheme = settings?.theme ?? storeTheme;
  const currentLanguage = settings?.language ?? storeLanguage;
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

  return (
    <div data-testid="appearance-settings-panel" className="flex flex-col gap-5">
      <OptionSelectorSection
        title={t('settings.theme.title')}
        testIdPrefix="settings-theme"
        columns={3}
        options={THEME_OPTIONS}
        currentValue={currentTheme}
        onSelect={(pref) => {
          setThemePreference(pref);
          updateSetting({ theme: pref });
        }}
      />

      <OptionSelectorSection
        title={t('settings.language.title')}
        testIdPrefix="settings-language"
        columns={3}
        options={LANGUAGE_OPTIONS}
        currentValue={currentLanguage}
        onSelect={(pref) => {
          setLanguagePreference(pref);
          updateSetting({ language: pref });
        }}
      />

      <OptionSelectorSection
        title={t('settings.weekStart.title')}
        testIdPrefix="settings-weekstart"
        columns={2}
        options={WEEK_START_OPTIONS}
        currentValue={weekStart}
        onSelect={(value) => updateSetting({ weekStart: value })}
      />

      <BehaviorToggleSection
        showOverdueInToday={showOverdueInToday}
        enableSwipeGestures={enableSwipeGestures}
        showLunarCalendar={showLunarCalendar}
        onUpdate={updateSetting}
      />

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
