import { m } from 'motion/react';
import type { MouseEvent, PointerEvent } from 'react';
import type { Priority } from '../../core/types';
import { useI18n } from '../../i18n';
import { CompletionBurst } from '../motion/CompletionBurst';
import { SPRING_CHECK } from '../motion/presets';

export interface PriorityCheckboxProps {
  checked: boolean;
  priority: Priority;
  onChange: (checked: boolean) => void;
  disabled?: boolean | undefined;
  ariaLabel?: string | undefined;
  className?: string | undefined;
  testId?: string | undefined;
  stopPropagation?: boolean | undefined;
}

interface PriorityVisualTokens {
  readonly color: string;
  readonly tint: string;
}

const PRIORITY_TOKENS: Record<Priority, PriorityVisualTokens> = {
  3: { color: 'var(--priority-high)', tint: 'var(--priority-high-tint)' },
  2: { color: 'var(--priority-medium)', tint: 'var(--priority-medium-tint)' },
  1: { color: 'var(--priority-low)', tint: 'var(--priority-low-tint)' },
  0: { color: 'var(--priority-none)', tint: 'var(--priority-none-tint)' },
};

export function PriorityCheckbox({
  checked,
  priority,
  onChange,
  disabled = false,
  ariaLabel,
  className = '',
  testId,
  stopPropagation = true,
}: PriorityCheckboxProps) {
  const { t } = useI18n();
  const tokens = PRIORITY_TOKENS[priority];

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (stopPropagation) {
      event.stopPropagation();
    }
  };

  const handleClick = (event: MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) {
      event.stopPropagation();
    }
    if (!disabled) {
      onChange(!checked);
    }
  };

  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel ?? (checked ? t('ui.markIncomplete') : t('ui.markComplete'))}
      disabled={disabled}
      data-testid={testId}
      onPointerDown={handlePointerDown}
      onClick={handleClick}
      className={`group inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[var(--radius-sm)] bg-transparent focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[var(--accent-cobalt)] disabled:cursor-not-allowed disabled:opacity-50 md:h-10 md:w-10 ${className}`}
    >
      <m.span
        aria-hidden="true"
        initial={false}
        animate={{ scale: checked ? [1, 0.82, 1.12, 1] : 1 }}
        transition={SPRING_CHECK}
        style={{
          borderColor: tokens.color,
          backgroundColor: checked ? tokens.color : tokens.tint,
          transitionProperty: 'background-color, border-color, transform',
          transitionDuration: '160ms',
          transitionTimingFunction: 'var(--ease-spring)',
        }}
        className="relative flex h-[18px] w-[18px] items-center justify-center rounded-[var(--radius-xs)] border-[1.5px] text-[var(--accent-on-primary)] group-hover:scale-[1.08] group-active:scale-[0.86]"
      >
        <CompletionBurst active={checked} color={tokens.color} size={32} />
        <svg
          viewBox="0 0 12 12"
          className="relative z-10 h-3 w-3"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
        >
          <path
            d="M2.5 6.2 5 8.6 9.5 3.6"
            pathLength={16}
            strokeLinecap="round"
            strokeLinejoin="round"
            style={{
              strokeDasharray: 16,
              strokeDashoffset: checked ? 0 : 16,
              opacity: checked ? 1 : 0,
              transition:
                'stroke-dashoffset 140ms var(--ease-spring), opacity 100ms var(--ease-standard)',
            }}
          />
        </svg>
      </m.span>
    </button>
  );
}
