import { X } from 'lucide-react';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { getContextualTip } from './onboardingContent';
import type { OnboardingTipId } from './onboardingStorage';

interface ContextualTipBarProps {
  readonly tipId: Exclude<OnboardingTipId, 'welcomeCard'>;
}

export function ContextualTipBar({ tipId }: ContextualTipBarProps) {
  const { locale, t } = useI18n();
  const dismissed = useAppStore((s) => s.onboarding.dismissed[tipId]);
  const dismissOnboardingTip = useAppStore((s) => s.dismissOnboardingTip);
  const openGuide = useAppStore((s) => s.openGuide);

  if (dismissed) return null;

  const meta = getContextualTip(tipId, locale);

  return (
    <div
      data-testid={`contextual-tip-${tipId}`}
      className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-1.5 text-[12px] md:px-6"
    >
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <span
          aria-hidden="true"
          className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-ice)]"
        />
        <span className="truncate text-[var(--text-secondary)]">{meta.text}</span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          onClick={() => openGuide(meta.guideTab)}
          className="rounded-[var(--radius-xs)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--accent-cobalt)] transition-colors hover:bg-[var(--accent-subtle)]"
        >
          {t('onboarding.tip.learnMore')}
        </button>
        <button
          type="button"
          data-testid={`dismiss-tip-${tipId}`}
          aria-label={t('onboarding.tip.dismissAria')}
          onClick={() => dismissOnboardingTip(tipId)}
          className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <X className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
