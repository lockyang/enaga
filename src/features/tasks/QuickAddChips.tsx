import { X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import type { NlpChip, NlpChipKind } from '../../core/nlp';
import { useI18n } from '../../i18n';
import { SPRING_SNAPPY } from '../../ui/motion/presets';
import { resolvePaletteColor } from '../../ui/palette';
import type { QuickAddSuggestions } from './quickAddHelpers';

interface QuickAddChipsProps {
  chips: readonly NlpChip[];
  onDismissChip: (chipId: string) => void;
}

function getChipClassName(kind: NlpChipKind, label: string): string {
  if (kind === 'date' || kind === 'time' || kind === 'meridiem') {
    return 'bg-[var(--accent-subtle)] text-[var(--accent-cobalt)]';
  }
  if (kind === 'priority') {
    if (label.includes('高') || label.toLowerCase().includes('high')) {
      return 'bg-[var(--priority-high-bg)] text-[var(--priority-high)]';
    }
    if (label.includes('中') || label.toLowerCase().includes('medium')) {
      return 'bg-[var(--priority-medium-bg)] text-[var(--priority-medium)]';
    }
    if (label.includes('低') || label.toLowerCase().includes('low')) {
      return 'bg-[var(--priority-low-bg)] text-[var(--priority-low)]';
    }
    return 'bg-[var(--priority-none-bg)] text-[var(--text-secondary)]';
  }
  return 'bg-[var(--bg-hover)] text-[var(--text-secondary)]';
}

export function QuickAddChips({ chips, onDismissChip }: QuickAddChipsProps) {
  const { t } = useI18n();
  if (chips.length === 0) return null;

  return (
    <div className="flex flex-wrap items-center gap-1.5" data-testid="nlp-chips">
      <AnimatePresence mode="popLayout">
        {chips.map((chip) => (
          <m.span
            key={chip.id}
            layout
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.88 }}
            transition={SPRING_SNAPPY}
            className={`inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-medium ${getChipClassName(
              chip.kind,
              chip.label,
            )}`}
          >
            {(chip.kind === 'list' || chip.kind === 'tag') && (
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 shrink-0 rounded-full bg-[var(--accent-cobalt)]"
              />
            )}
            <span className="tabular-readout">{chip.label}</span>
            <button
              type="button"
              onClick={() => onDismissChip(chip.id)}
              aria-label={t('quickAdd.dismissChipAria', { raw: chip.rawText })}
              className="ml-0.5 inline-flex h-3.5 w-3.5 items-center justify-center rounded-full opacity-70 transition-[opacity,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:rotate-90 hover:opacity-100 active:scale-90"
            >
              <X className="h-2.5 w-2.5" />
            </button>
          </m.span>
        ))}
      </AnimatePresence>
    </div>
  );
}

export function QuickAddSuggestionsList({
  suggestions,
  variant,
  onSelect,
}: {
  suggestions: QuickAddSuggestions | null;
  variant: 'dropdown' | 'inline';
  onSelect: (mode: 'tag' | 'list', name: string) => void;
}) {
  const containerClass =
    variant === 'dropdown'
      ? 'absolute right-6 left-6 z-40 mt-1 rounded-[var(--radius-md)] border border-[var(--border-default)] bg-[var(--bg-elevated)] p-1 shadow-[var(--shadow-elevated)]'
      : 'flex flex-wrap gap-1.5';

  const itemClass =
    variant === 'dropdown'
      ? 'flex w-full items-center gap-2 rounded-[var(--radius-xs)] px-2.5 py-1.5 text-left text-[13px] text-[var(--text-primary)] transition-[background-color,transform] duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)] active:scale-[0.98]'
      : 'inline-flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-hover)] px-2.5 py-1 text-[12px] text-[var(--text-primary)] transition-[background-color,transform] duration-[var(--dur-instant)] hover:border-[var(--border-default)] active:scale-95';

  return (
    <AnimatePresence>
      {suggestions ? (
        <m.div
          key={suggestions.mode}
          initial={{ opacity: 0, y: -5, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -4, scale: 0.98 }}
          transition={SPRING_SNAPPY}
          className={containerClass}
        >
          {suggestions.items.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelect(suggestions.mode, item.name)}
              className={itemClass}
            >
              <span
                aria-hidden="true"
                className="h-1.5 w-1.5 rounded-full"
                style={{ backgroundColor: resolvePaletteColor(item.color) }}
              />
              <span>
                {suggestions.mode === 'tag' ? '#' : '~'}
                {item.name}
              </span>
            </button>
          ))}
        </m.div>
      ) : null}
    </AnimatePresence>
  );
}
