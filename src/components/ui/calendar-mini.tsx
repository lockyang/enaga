import { ChevronLeft, ChevronRight } from 'lucide-react';
import { m } from 'motion/react';
import { useId, useMemo, useState } from 'react';
import { getLunarCalendarCellLabel } from '../../core/lunar';
import { getTodayIso } from '../../features/tasks/taskDateUtils';
import { useI18n, type TranslationKey } from '../../i18n';
import { cn } from '../../lib/utils';
import { EASE_ENTER, SPRING_TACTILE } from '../../ui/motion/presets';

export interface CalendarMiniProps {
  value: string | null;
  weekStart?: 0 | 1 | undefined;
  onSelect: (iso: string) => void;
  minDate?: string | undefined;
  todayIso?: string | undefined;
  showLunar?: boolean | undefined;
  className?: string | undefined;
}

interface CalendarCell {
  iso: string;
  dayNum: number;
  inMonth: boolean;
}

interface CalendarDayButtonProps {
  cell: CalendarCell;
  isSelected: boolean;
  isToday: boolean;
  isDisabled: boolean;
  showLunar: boolean;
  selectedLayoutId: string;
  onSelect: (iso: string) => void;
}

const WEEKDAY_KEYS: readonly TranslationKey[] = [
  'ui.weekday.0',
  'ui.weekday.1',
  'ui.weekday.2',
  'ui.weekday.3',
  'ui.weekday.4',
  'ui.weekday.5',
  'ui.weekday.6',
];

const MONTH_KEYS: readonly TranslationKey[] = [
  'ui.month.1',
  'ui.month.2',
  'ui.month.3',
  'ui.month.4',
  'ui.month.5',
  'ui.month.6',
  'ui.month.7',
  'ui.month.8',
  'ui.month.9',
  'ui.month.10',
  'ui.month.11',
  'ui.month.12',
];

function parseIsoYearMonth(
  iso: string | null,
  fallbackIso: string,
): { year: number; month: number } {
  const source = iso ?? fallbackIso;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(source);
  if (!match) {
    const now = new Date();
    return { year: now.getFullYear(), month: now.getMonth() };
  }
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  return {
    year: Number.isFinite(year) ? year : 1970,
    month: Number.isFinite(month) && month >= 0 && month <= 11 ? month : 0,
  };
}

function formatUtcDateIso(date: Date): string {
  const y = String(date.getUTCFullYear()).padStart(4, '0');
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function buildUtcMonthGrid(year: number, month: number, weekStart: 0 | 1): CalendarCell[] {
  const firstOfMonth = new Date(Date.UTC(year, month, 1));
  const firstWeekday = firstOfMonth.getUTCDay();
  const leadDays = (firstWeekday - weekStart + 7) % 7;
  const startMs = Date.UTC(year, month, 1 - leadDays);

  const cells: CalendarCell[] = [];
  for (let i = 0; i < 42; i += 1) {
    const cellDate = new Date(startMs + i * 86_400_000);
    cells.push({
      iso: formatUtcDateIso(cellDate),
      dayNum: cellDate.getUTCDate(),
      inMonth: cellDate.getUTCFullYear() === year && cellDate.getUTCMonth() === month,
    });
  }
  return cells;
}

function getOrderedWeekdays(weekStart: 0 | 1, t: (key: TranslationKey) => string): string[] {
  const headers: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const idx = (weekStart + i) % 7;
    const key = WEEKDAY_KEYS[idx];
    headers.push(key ? t(key) : '');
  }
  return headers;
}

function CalendarDayButton({
  cell,
  isSelected,
  isToday,
  isDisabled,
  showLunar,
  selectedLayoutId,
  onSelect,
}: CalendarDayButtonProps) {
  const lunarLabel = showLunar ? getLunarCalendarCellLabel(cell.iso) : null;
  const isLunarAccented = lunarLabel?.kind === 'festival' || lunarLabel?.kind === 'term';

  return (
    <button
      type="button"
      disabled={isDisabled}
      onClick={() => onSelect(cell.iso)}
      aria-label={cell.iso}
      aria-pressed={isSelected}
      aria-current={isToday ? 'date' : undefined}
      className={cn(
        'tabular-readout relative flex w-8 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[12px] transition-[background-color,color,border-color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:scale-[1.06] focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:outline-none active:scale-[0.90]',
        showLunar ? 'h-9 flex-col gap-0.5 py-0.5' : 'h-8',
        isSelected && 'font-semibold text-[var(--accent-on-primary)]',
        !isSelected &&
          isToday &&
          'font-semibold text-[var(--accent-cobalt)] ring-1 ring-[var(--accent-ice)] hover:bg-[var(--accent-subtle)]',
        !isSelected &&
          !isToday &&
          cell.inMonth &&
          'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]',
        !isSelected &&
          !isToday &&
          !cell.inMonth &&
          'text-[var(--text-muted)] opacity-55 hover:bg-[var(--bg-hover)]',
        isDisabled && 'pointer-events-none cursor-not-allowed opacity-30',
      )}
    >
      {isSelected ? (
        <m.span
          layoutId={selectedLayoutId}
          transition={SPRING_TACTILE}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[var(--radius-sm)] bg-[var(--accent-cobalt)]"
        />
      ) : null}
      <span className={cn('relative z-10', showLunar && 'text-[11px] leading-none')}>
        {cell.dayNum}
      </span>
      {lunarLabel ? (
        <span
          className={cn(
            'relative z-10 max-w-full truncate px-0.5 text-[9px] leading-none',
            isSelected
              ? 'text-[var(--accent-on-primary)]/90'
              : isLunarAccented
                ? 'font-medium text-[var(--accent-cobalt)]'
                : 'text-[var(--text-muted)]',
          )}
        >
          {lunarLabel.text}
        </span>
      ) : null}
      {isToday ? (
        <span
          aria-hidden="true"
          className={cn(
            'absolute z-10 h-1 w-1 rounded-full',
            showLunar ? 'top-0.5 right-0.5' : 'bottom-1',
            isSelected ? 'bg-[var(--accent-on-primary)]' : 'bg-[var(--accent-ice)]',
          )}
        />
      ) : null}
    </button>
  );
}

function CalendarHeaderBar({
  monthLabel,
  onPrev,
  onNext,
  prevLabel,
  nextLabel,
}: {
  monthLabel: string;
  onPrev: () => void;
  onNext: () => void;
  prevLabel: string;
  nextLabel: string;
}) {
  return (
    <div className="mb-2 flex items-center justify-between px-0.5">
      <button
        type="button"
        onClick={onPrev}
        aria-label={prevLabel}
        className="group flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-[background-color,color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:outline-none active:scale-90"
      >
        <ChevronLeft
          className="h-4 w-4 transition-transform duration-[var(--dur-instant)] group-hover:-translate-x-0.5"
          aria-hidden="true"
        />
      </button>
      <span className="tabular-readout text-[13px] font-semibold text-[var(--text-primary)]">
        {monthLabel}
      </span>
      <button
        type="button"
        onClick={onNext}
        aria-label={nextLabel}
        className="group flex h-7 w-7 cursor-pointer items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-[background-color,color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:outline-none active:scale-90"
      >
        <ChevronRight
          className="h-4 w-4 transition-transform duration-[var(--dur-instant)] group-hover:translate-x-0.5"
          aria-hidden="true"
        />
      </button>
    </div>
  );
}

export function CalendarMini({
  value,
  weekStart = 0,
  onSelect,
  minDate,
  todayIso,
  showLunar = false,
  className,
}: CalendarMiniProps) {
  const { t } = useI18n();
  const calId = useId();
  const selectedLayoutId = `calendar-mini-selected-${calId}`;
  const resolvedToday = todayIso ?? getTodayIso();
  const [trackedValue, setTrackedValue] = useState(value);
  const [view, setView] = useState(() => parseIsoYearMonth(value, resolvedToday));
  const [direction, setDirection] = useState<1 | -1>(1);
  const [hasNavigated, setHasNavigated] = useState(false);

  if (value !== trackedValue) {
    setTrackedValue(value);
    if (value) {
      setView(parseIsoYearMonth(value, resolvedToday));
    }
  }

  const weekdays = useMemo(() => getOrderedWeekdays(weekStart, t), [t, weekStart]);
  const cells = useMemo(
    () => buildUtcMonthGrid(view.year, view.month, weekStart),
    [view.year, view.month, weekStart],
  );

  const shiftMonth = (delta: number) => {
    setDirection(delta >= 0 ? 1 : -1);
    setHasNavigated(true);
    setView((prev) => {
      const nextDate = new Date(Date.UTC(prev.year, prev.month + delta, 1));
      return { year: nextDate.getUTCFullYear(), month: nextDate.getUTCMonth() };
    });
  };

  const monthKey = MONTH_KEYS[view.month] ?? 'ui.month.1';
  const monthLabel = t('ui.monthYearLabel', {
    year: view.year,
    monthName: t(monthKey),
  });

  return (
    <div
      className={cn(
        'w-[244px] rounded-[var(--radius-md)] bg-[var(--bg-elevated)] text-[var(--text-primary)] select-none',
        className,
      )}
    >
      <CalendarHeaderBar
        monthLabel={monthLabel}
        onPrev={() => shiftMonth(-1)}
        onNext={() => shiftMonth(1)}
        prevLabel={t('ui.prevMonth')}
        nextLabel={t('ui.nextMonth')}
      />

      <div className="mb-1 grid grid-cols-7 gap-0.5 text-center">
        {weekdays.map((label, idx) => (
          <span
            key={`${label}-${idx}`}
            className="flex h-6 items-center justify-center text-[11px] font-medium text-[var(--text-muted)]"
          >
            {label}
          </span>
        ))}
      </div>

      <m.div
        key={`${view.year}-${view.month}`}
        initial={hasNavigated ? { opacity: 0.4, x: direction * 12 } : false}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.16, ease: EASE_ENTER }}
        className="grid grid-cols-7 gap-0.5"
        role="grid"
        aria-label={monthLabel}
      >
        {cells.map((cell) => (
          <CalendarDayButton
            key={cell.iso}
            cell={cell}
            isSelected={value === cell.iso}
            isToday={cell.iso === resolvedToday}
            isDisabled={Boolean(minDate && cell.iso < minDate)}
            showLunar={showLunar}
            selectedLayoutId={selectedLayoutId}
            onSelect={onSelect}
          />
        ))}
      </m.div>
    </div>
  );
}
