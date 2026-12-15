import { HelpCircle, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '../../components/ui/popover';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { getNlpSyntaxGroups } from './onboardingContent';

interface QuickAddSyntaxPopoverProps {
  readonly onSelectExample: (example: string) => void;
  readonly onBeforeOpenGuide?: (() => void) | undefined;
  readonly testId?: string | undefined;
  readonly align?: 'start' | 'center' | 'end' | undefined;
}

export function QuickAddSyntaxPopover({
  onSelectExample,
  onBeforeOpenGuide,
  testId = 'quick-add-syntax-btn',
  align = 'end',
}: QuickAddSyntaxPopoverProps) {
  const [open, setOpen] = useState(false);
  const { locale, t } = useI18n();
  const openGuide = useAppStore((s) => s.openGuide);
  const syntaxGroups = getNlpSyntaxGroups(locale);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          data-testid={testId}
          aria-label={t('onboarding.syntax.triggerAria')}
          title={t('onboarding.syntax.triggerTitle')}
          className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </PopoverTrigger>

      <PopoverContent align={align} className="w-[min(320px,calc(100vw-2rem))] p-3">
        <div className="flex items-center gap-1.5 border-b border-[var(--border-subtle)] pb-2">
          <Sparkles className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" aria-hidden="true" />
          <span className="text-[12px] font-semibold text-[var(--text-primary)]">
            {t('onboarding.syntax.popoverTitle')}
          </span>
        </div>

        <div className="mt-2.5 space-y-2.5">
          {syntaxGroups.map((group) => (
            <div key={group.id}>
              <div className="mb-1 text-[11px] font-medium text-[var(--text-muted)]">
                {group.title}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {group.items.map((item) => (
                  <button
                    key={item.token}
                    type="button"
                    onClick={() => {
                      onSelectExample(item.example);
                      setOpen(false);
                    }}
                    title={t('onboarding.syntax.itemTooltip', {
                      hint: item.hint,
                      example: item.example,
                    })}
                    className="rounded-[var(--radius-xs)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 py-0.5 font-mono text-[11px] text-[var(--accent-cobalt)] transition-colors hover:border-[var(--accent-cobalt)] hover:bg-[var(--accent-subtle)]"
                  >
                    {item.token}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="mt-3 border-t border-[var(--border-subtle)] pt-2">
          <button
            type="button"
            data-testid="syntax-popover-open-guide"
            onClick={() => {
              setOpen(false);
              onBeforeOpenGuide?.();
              openGuide('smart-input');
            }}
            className="text-[11px] font-medium text-[var(--accent-cobalt)] hover:underline"
          >
            {t('onboarding.syntax.openFullGuide')}
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
