import {
  Bell,
  CalendarDays,
  CheckCircle2,
  ClipboardPaste,
  Cloud,
  Flame,
  LayoutGrid,
  Smartphone,
  Sparkles,
  Timer,
} from 'lucide-react';
import { Button } from '../../components/ui/button';
import { useI18n, type TranslationKey } from '../../i18n';
import type { SettingsTabId } from '../../state/appStore';
import {
  getDesktopShortcuts,
  getMobileGestures,
  getNlpSyntaxGroups,
  getQuickTryExamples,
} from './onboardingContent';

const V2_OVERVIEW_ITEMS: readonly {
  readonly id: string;
  readonly titleKey: TranslationKey;
  readonly descKey: TranslationKey;
  readonly icon: typeof CalendarDays;
}[] = [
  {
    id: 'calendar',
    titleKey: 'guide.quickstart.v2.calendar.title',
    descKey: 'guide.quickstart.v2.calendar.desc',
    icon: CalendarDays,
  },
  {
    id: 'eisenhower',
    titleKey: 'guide.quickstart.v2.eisenhower.title',
    descKey: 'guide.quickstart.v2.eisenhower.desc',
    icon: LayoutGrid,
  },
  {
    id: 'pomodoro',
    titleKey: 'guide.quickstart.v2.pomodoro.title',
    descKey: 'guide.quickstart.v2.pomodoro.desc',
    icon: Timer,
  },
  {
    id: 'habits',
    titleKey: 'guide.quickstart.v2.habits.title',
    descKey: 'guide.quickstart.v2.habits.desc',
    icon: Flame,
  },
];

const QUICKSTART_STEPS: readonly {
  readonly labelKey: TranslationKey;
  readonly textKey: TranslationKey;
}[] = [
  { labelKey: 'guide.quickstart.step1Label', textKey: 'guide.quickstart.step1Text' },
  { labelKey: 'guide.quickstart.step2Label', textKey: 'guide.quickstart.step2Text' },
  { labelKey: 'guide.quickstart.step3Label', textKey: 'guide.quickstart.step3Text' },
];

export function QuickstartTabContent({
  onTryExample,
}: {
  readonly onTryExample: (input: string) => void;
}) {
  const { locale, t } = useI18n();
  const examples = getQuickTryExamples(locale);

  return (
    <div className="space-y-5">
      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <h3 className="text-[13px] font-semibold text-[var(--text-primary)]">
          {t('guide.quickstart.workflowTitle')}
        </h3>
        <ol className="mt-2.5 space-y-2 text-[12px] text-[var(--text-secondary)]">
          {QUICKSTART_STEPS.map((step) => (
            <li key={step.labelKey} className="flex items-start gap-2">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent-cobalt)]" />
              <span>
                <strong className="font-medium text-[var(--text-primary)]">
                  {t(step.labelKey)}
                </strong>
                {t(step.textKey)}
              </span>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <div className="mb-2 flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" />
          <span>{t('guide.quickstart.examplesHeading')}</span>
        </div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {examples.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onTryExample(item.input)}
              className="flex flex-col items-start rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left transition-colors hover:border-[var(--accent-cobalt)] hover:bg-[var(--bg-hover)]"
            >
              <span className="text-[12px] font-medium text-[var(--text-primary)]">
                {item.label}
              </span>
              <span className="mt-0.5 text-[11px] text-[var(--text-muted)]">
                {item.description}
              </span>
              <span className="mt-1 w-full truncate font-mono text-[11px] text-[var(--accent-cobalt)]">
                {item.input}
              </span>
            </button>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-2 text-[12px] font-medium text-[var(--text-secondary)]">
          {t('guide.quickstart.v2Heading')}
        </h3>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          {V2_OVERVIEW_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.id}
                className="flex items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3"
              >
                <Icon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
                <div className="min-w-0">
                  <div className="text-[12px] font-medium text-[var(--text-primary)]">
                    {t(item.titleKey)}
                  </div>
                  <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                    {t(item.descKey)}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}

export function SmartInputTabContent({
  onTryExample,
  onOpenSettingsTab,
}: {
  readonly onTryExample: (input: string) => void;
  readonly onOpenSettingsTab: (tab: SettingsTabId) => void;
}) {
  const { locale, t } = useI18n();
  const syntaxGroups = getNlpSyntaxGroups(locale);

  return (
    <div className="space-y-4">
      {syntaxGroups.map((group) => (
        <section
          key={group.id}
          className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
        >
          <h3 className="mb-2.5 text-[12px] font-semibold text-[var(--text-primary)]">
            {group.title}
          </h3>
          <div className="divide-y divide-[var(--border-subtle)]">
            {group.items.map((item) => (
              <div
                key={item.token}
                className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
              >
                <div className="min-w-0">
                  <div className="font-mono text-[12px] font-medium text-[var(--accent-cobalt)]">
                    {item.token}
                  </div>
                  <div className="text-[11px] text-[var(--text-secondary)]">{item.hint}</div>
                </div>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => onTryExample(item.example)}
                  className="h-7 shrink-0 font-mono text-[11px]"
                >
                  {t('guide.smartInput.tryExample', { example: item.example })}
                </Button>
              </div>
            ))}
          </div>
        </section>
      ))}

      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[13px] font-medium text-[var(--text-primary)]">
              <ClipboardPaste className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
              <span>{t('guide.smartInput.clipboardTitle')}</span>
            </div>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              {t('guide.smartInput.clipboardDesc')}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenSettingsTab('appearance')}
            className="h-7 shrink-0 text-[12px]"
          >
            {t('guide.smartInput.openAppearanceSettings')}
          </Button>
        </div>
      </section>
    </div>
  );
}

export function ShortcutsGesturesTabContent() {
  const { locale, t } = useI18n();
  const shortcuts = getDesktopShortcuts(locale);
  const gestures = getMobileGestures(locale);

  return (
    <div className="space-y-5">
      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <h3 className="mb-2.5 text-[13px] font-semibold text-[var(--text-primary)]">
          {t('guide.shortcuts.desktopTitle')}
        </h3>
        <div className="divide-y divide-[var(--border-subtle)]">
          {shortcuts.map((item) => (
            <div
              key={item.action}
              className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
            >
              <div className="min-w-0">
                <div className="text-[12px] font-medium text-[var(--text-primary)]">
                  {item.action}
                </div>
                <div className="text-[11px] text-[var(--text-muted)]">{item.scope}</div>
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {item.keys.map((keyLabel) => (
                  <kbd
                    key={keyLabel}
                    className="tabular-readout rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-sidebar)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-primary)]"
                  >
                    {keyLabel}
                  </kbd>
                ))}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <h3 className="mb-2.5 text-[13px] font-semibold text-[var(--text-primary)]">
          {t('guide.shortcuts.mobileTitle')}
        </h3>
        <div className="space-y-2.5">
          {gestures.map((gesture) => (
            <div
              key={gesture.title}
              className="border-b border-[var(--border-subtle)] pb-2 last:border-b-0 last:pb-0"
            >
              <div className="text-[12px] font-medium text-[var(--text-primary)]">
                {gesture.title}
              </div>
              <div className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                {gesture.detail}
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

export function SyncPwaTabContent({
  onOpenSettingsTab,
}: {
  readonly onOpenSettingsTab: (tab: SettingsTabId) => void;
}) {
  const { t } = useI18n();

  return (
    <div className="space-y-4">
      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
              <Cloud className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
              <span>{t('guide.syncPwa.driveTitle')}</span>
            </div>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              {t('guide.syncPwa.driveDesc')}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="guide-open-sync-settings"
            onClick={() => onOpenSettingsTab('sync')}
            className="h-7 shrink-0 text-[12px]"
          >
            {t('guide.syncPwa.openSyncBtn')}
          </Button>
        </div>
      </section>

      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
              <Bell className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
              <span>{t('guide.syncPwa.pushTitle')}</span>
            </div>
            <p className="mt-1 text-[12px] text-[var(--text-secondary)]">
              {t('guide.syncPwa.pushDesc')}
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="guide-open-push-settings"
            onClick={() => onOpenSettingsTab('notifications')}
            className="h-7 shrink-0 text-[12px]"
          >
            {t('guide.syncPwa.openPushBtn')}
          </Button>
        </div>
      </section>

      <section className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5">
        <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
          <Smartphone className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
          <span>{t('guide.syncPwa.pwaTitle')}</span>
        </div>
        <div className="mt-2.5 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2.5">
            <div className="text-[12px] font-medium text-[var(--text-primary)]">
              {t('guide.syncPwa.macosTitle')}
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {t('guide.syncPwa.macosDesc')}
            </p>
          </div>
          <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-2.5">
            <div className="text-[12px] font-medium text-[var(--text-primary)]">
              {t('guide.syncPwa.iosTitle')}
            </div>
            <p className="mt-1 text-[11px] text-[var(--text-secondary)]">
              {t('guide.syncPwa.iosDesc')}
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
