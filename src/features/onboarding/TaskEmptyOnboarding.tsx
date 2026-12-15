import { BookOpen, Cloud, Sparkles, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { Button } from '../../components/ui/button';
import type { SmartViewType } from '../../db/repositories';
import { useI18n, type TranslationKey } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { SPRING_GENTLE } from '../../ui/motion/presets';
import { getQuickTryExamples } from './onboardingContent';

interface TaskEmptyOnboardingProps {
  readonly effectiveView: SmartViewType;
  readonly totalTaskCount: number | null;
  readonly isMobile: boolean;
}

const WELCOME_VIEWS = new Set<SmartViewType>(['today', 'inbox', 'all']);

function getCalmEmptyCopy(
  effectiveView: SmartViewType,
  isMobile: boolean,
  t: (key: TranslationKey) => string,
): {
  title: string;
  subtitle: string;
} {
  if (effectiveView === 'trash') {
    return {
      title: t('onboarding.empty.trashTitle'),
      subtitle: t('onboarding.empty.trashSubtitle'),
    };
  }
  if (effectiveView === 'completed') {
    return {
      title: t('onboarding.empty.completedTitle'),
      subtitle: t('onboarding.empty.completedSubtitle'),
    };
  }
  if (effectiveView === 'next7') {
    return {
      title: t('onboarding.empty.next7Title'),
      subtitle: t(
        isMobile ? 'onboarding.empty.next7SubtitleMobile' : 'onboarding.empty.next7SubtitleDesktop',
      ),
    };
  }
  return {
    title: t('onboarding.empty.defaultTitle'),
    subtitle: t(
      isMobile
        ? 'onboarding.empty.defaultSubtitleMobile'
        : 'onboarding.empty.defaultSubtitleDesktop',
    ),
  };
}

function WelcomeExamplesGrid({ onTryExample }: { readonly onTryExample: (input: string) => void }) {
  const { locale } = useI18n();
  const examples = getQuickTryExamples(locale);

  return (
    <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">
      {examples.map((item) => (
        <button
          key={item.id}
          type="button"
          data-testid={`onboarding-try-${item.id}`}
          onClick={() => onTryExample(item.input)}
          className="group flex flex-col items-start rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2 text-left transition-colors hover:border-[var(--accent-cobalt)] hover:bg-[var(--bg-hover)]"
        >
          <div className="flex w-full items-center justify-between gap-2">
            <span className="text-[12px] font-medium text-[var(--text-primary)]">{item.label}</span>
            <span className="text-[11px] text-[var(--text-muted)]">{item.description}</span>
          </div>
          <span className="mt-1 w-full truncate font-mono text-[11px] text-[var(--accent-cobalt)]">
            {item.input}
          </span>
        </button>
      ))}
    </div>
  );
}

function WelcomeOnboardingCard({
  isMobile,
  onTryExample,
  onOpenGuide,
  onOpenSync,
  onDismiss,
}: {
  readonly isMobile: boolean;
  readonly onTryExample: (input: string) => void;
  readonly onOpenGuide: () => void;
  readonly onOpenSync: () => void;
  readonly onDismiss: () => void;
}) {
  const { t } = useI18n();

  return (
    <m.div
      key="welcome-onboarding-card"
      data-testid="welcome-onboarding-card"
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0 }}
      transition={SPRING_GENTLE}
      className="mx-auto w-full max-w-2xl px-4 py-4 md:px-6 md:py-5"
    >
      <div className="rounded-[var(--radius-lg)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[var(--text-primary)]">
              <Sparkles className="h-3.5 w-3.5 shrink-0 text-[var(--accent-cobalt)]" />
              <span>{t('onboarding.welcome.title')}</span>
            </div>
            <p className="mt-0.5 text-[12px] text-[var(--text-secondary)]">
              {t(
                isMobile
                  ? 'onboarding.welcome.subtitleMobile'
                  : 'onboarding.welcome.subtitleDesktop',
              )}
            </p>
          </div>

          <button
            type="button"
            data-testid="dismiss-welcome-card"
            aria-label={t('onboarding.welcome.dismissAria')}
            onClick={onDismiss}
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>

        <WelcomeExamplesGrid onTryExample={onTryExample} />

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="onboarding-open-guide"
              onClick={onOpenGuide}
              className="h-7 gap-1.5 text-[12px]"
            >
              <BookOpen className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" aria-hidden="true" />
              <span>{t('onboarding.welcome.openGuide')}</span>
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              data-testid="onboarding-open-sync"
              onClick={onOpenSync}
              className="h-7 gap-1.5 text-[12px] text-[var(--text-secondary)]"
            >
              <Cloud className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t('onboarding.welcome.connectSync')}</span>
            </Button>
          </div>

          <button
            type="button"
            onClick={onDismiss}
            className="text-[11px] text-[var(--text-muted)] transition-colors hover:text-[var(--text-primary)]"
          >
            {t('onboarding.welcome.dismissLabel')}
          </button>
        </div>
      </div>
    </m.div>
  );
}

export function TaskEmptyOnboarding({
  effectiveView,
  totalTaskCount,
  isMobile,
}: TaskEmptyOnboardingProps) {
  const { t } = useI18n();
  const welcomeDismissed = useAppStore((s) => s.onboarding.dismissed.welcomeCard);
  const dismissOnboardingTip = useAppStore((s) => s.dismissOnboardingTip);
  const openGuide = useAppStore((s) => s.openGuide);
  const openSettingsTab = useAppStore((s) => s.openSettingsTab);
  const setQuickAddDraft = useAppStore((s) => s.setQuickAddDraft);
  const setQuickAddOpen = useAppStore((s) => s.setQuickAddOpen);

  if (totalTaskCount === null) {
    return null;
  }

  const showWelcome = totalTaskCount === 0 && !welcomeDismissed && WELCOME_VIEWS.has(effectiveView);

  const handleTryExample = (input: string) => {
    setQuickAddDraft(input);
    if (isMobile) {
      setQuickAddOpen(true);
    }
  };

  if (showWelcome) {
    return (
      <AnimatePresence>
        <WelcomeOnboardingCard
          isMobile={isMobile}
          onTryExample={handleTryExample}
          onOpenGuide={() => openGuide('quickstart')}
          onOpenSync={() => openSettingsTab('sync')}
          onDismiss={() => dismissOnboardingTip('welcomeCard')}
        />
      </AnimatePresence>
    );
  }

  const copy = getCalmEmptyCopy(effectiveView, isMobile, t);

  return (
    <AnimatePresence>
      <m.div
        key="empty-state"
        data-testid="task-empty-state"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
        transition={SPRING_GENTLE}
        className="flex flex-col items-center justify-center px-6 py-14 text-center"
      >
        <p className="text-[14px] text-[var(--text-secondary)]">{copy.title}</p>
        <p className="mt-1 text-[12px] text-[var(--text-muted)]">{copy.subtitle}</p>
      </m.div>
    </AnimatePresence>
  );
}
