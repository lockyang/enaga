import { ChevronLeft, ChevronRight } from 'lucide-react';
import { m } from 'motion/react';
import { useMemo, useState, type CSSProperties } from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../components/ui/select';
import type { HabitEntity, HabitLogEntity } from '../../../core/types';
import { useI18n, type ResolvedLocale, type TranslationKey } from '../../../i18n';
import { EASE_ENTER, SPRING_TACTILE } from '../../../ui/motion/presets';
import { RollingNumber } from '../../../ui/motion/RollingNumber';
import { buildHeatmapCells, getUtcWeekday, type HeatmapCell } from './habitLogic';

interface HabitHeatmapProps {
  readonly logs: readonly HabitLogEntity[];
  readonly habits: readonly HabitEntity[];
  readonly anchorIso: string;
  readonly selectedHabitId: string | null;
  readonly onSelectHabitId: (habitId: string | null) => void;
}

const WEEKDAY_HEADER_KEYS: readonly TranslationKey[] = [
  'habits.weekday.mon',
  'habits.weekday.tue',
  'habits.weekday.wed',
  'habits.weekday.thu',
  'habits.weekday.fri',
  'habits.weekday.sat',
  'habits.weekday.sun',
];

const MONTH_SHORT_EN = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

function getHeatmapCellStyle(level: HeatmapCell['level']): CSSProperties {
  switch (level) {
    case 0:
      return { backgroundColor: 'var(--bg-input)' };
    case 1:
      return { backgroundColor: 'var(--accent-subtle)' };
    case 2:
      return { backgroundColor: 'var(--accent-cobalt)', opacity: 0.55 };
    case 3:
      return { backgroundColor: 'var(--accent-cobalt)' };
    case 4:
      return { backgroundColor: 'var(--accent-ice)' };
  }
}

function shiftAnchorIso(iso: string, mode: 'month' | 'year', delta: number): string {
  const parts = iso.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 1;
  const utc =
    mode === 'month'
      ? new Date(Date.UTC(year, month - 1 + delta, 1))
      : new Date(Date.UTC(year + delta, 0, 1));
  const y = String(utc.getUTCFullYear()).padStart(4, '0');
  const m = String(utc.getUTCMonth() + 1).padStart(2, '0');
  const d = String(utc.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function formatPeriodLabel(iso: string, mode: 'month' | 'year', locale: ResolvedLocale): string {
  const parts = iso.split('-').map(Number);
  const year = parts[0] ?? 2026;
  const month = parts[1] ?? 1;
  if (locale === 'zh-CN') {
    return mode === 'month' ? `${year}年${month}月` : `${year}年`;
  }
  return mode === 'month' ? `${MONTH_SHORT_EN[month - 1] ?? month} ${year}` : String(year);
}

function buildYearColumns(cells: readonly HeatmapCell[]): Array<Array<HeatmapCell | null>> {
  const firstCell = cells[0];
  if (!firstCell) return [];
  const leadingEmpty = (getUtcWeekday(firstCell.date) + 6) % 7;
  const padded: Array<HeatmapCell | null> = [
    ...Array.from<null>({ length: leadingEmpty }).fill(null),
    ...cells,
  ];
  const columns: Array<Array<HeatmapCell | null>> = [];
  for (let i = 0; i < padded.length; i += 7) {
    const col = padded.slice(i, i + 7);
    while (col.length < 7) col.push(null);
    columns.push(col);
  }
  return columns;
}

function MonthHeatmapGrid({
  cells,
  todayIso,
}: {
  readonly cells: readonly HeatmapCell[];
  readonly todayIso: string;
}) {
  const { t } = useI18n();
  const firstCell = cells[0];
  const leadingEmpty = firstCell ? (getUtcWeekday(firstCell.date) + 6) % 7 : 0;

  return (
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-7 gap-1.5 text-center text-[11px] font-medium text-[var(--text-muted)]">
        {WEEKDAY_HEADER_KEYS.map((key) => (
          <span key={key}>{t(key)}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: leadingEmpty }, (_, idx) => (
          <div key={`empty-${idx}`} className="h-8 rounded-[var(--radius-xs)]" aria-hidden="true" />
        ))}
        {cells.map((cell) => {
          const dayNum = Number(cell.date.slice(8, 10));
          const isToday = cell.date === todayIso;
          const hasFill = cell.level >= 2;
          const tooltip =
            t('habits.heatmap.cellDone', { date: cell.date, done: cell.doneCount }) +
            (cell.skippedCount > 0
              ? t('habits.heatmap.cellSkipped', { skipped: cell.skippedCount })
              : '');
          return (
            <div
              key={cell.date}
              data-testid={`heatmap-cell-${cell.date}`}
              data-date={cell.date}
              data-level={cell.level}
              title={tooltip}
              style={getHeatmapCellStyle(cell.level)}
              className={`relative flex h-8 items-center justify-center rounded-[var(--radius-xs)] border text-[11px] font-medium transition-[background-color,border-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:z-10 hover:scale-110 ${
                isToday ? 'border-[var(--accent-cobalt)]' : 'border-[var(--border-subtle)]'
              } ${hasFill ? 'text-over-motion text-[var(--accent-on-primary)]' : 'text-[var(--text-secondary)]'}`}
            >
              <span className="tabular-readout">{dayNum}</span>
              {cell.skippedCount > 0 && cell.level === 0 && (
                <span
                  aria-hidden="true"
                  className="absolute right-1 bottom-1 h-1 w-1 rounded-full bg-[var(--text-muted)]"
                />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function YearHeatmapGrid({
  cells,
  todayIso,
}: {
  readonly cells: readonly HeatmapCell[];
  readonly todayIso: string;
}) {
  const { t } = useI18n();
  const columns = useMemo(() => buildYearColumns(cells), [cells]);

  return (
    <div className="enaga-scrollbar overflow-x-auto pb-1">
      <div className="inline-flex gap-1">
        {columns.map((col, colIdx) => (
          <div key={`col-${colIdx}`} className="flex flex-col gap-1">
            {col.map((cell, rowIdx) =>
              cell ? (
                <div
                  key={cell.date}
                  data-testid={`heatmap-cell-${cell.date}`}
                  data-date={cell.date}
                  data-level={cell.level}
                  title={
                    t('habits.heatmap.cellDone', { date: cell.date, done: cell.doneCount }) +
                    (cell.skippedCount > 0
                      ? t('habits.heatmap.cellSkipped', { skipped: cell.skippedCount })
                      : '')
                  }
                  style={getHeatmapCellStyle(cell.level)}
                  className={`h-3 w-3 rounded-[2px] border transition-[background-color,border-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:z-10 hover:scale-125 ${
                    cell.date === todayIso
                      ? 'border-[var(--accent-cobalt)]'
                      : 'border-[var(--border-subtle)]'
                  }`}
                />
              ) : (
                <div key={`pad-${colIdx}-${rowIdx}`} className="h-3 w-3" aria-hidden="true" />
              ),
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

const ALL_HABITS_VALUE = '__all__';

function HeatmapHabitFilter({
  habits,
  selectedHabitId,
  onSelectHabitId,
}: {
  readonly habits: readonly HabitEntity[];
  readonly selectedHabitId: string | null;
  readonly onSelectHabitId: (habitId: string | null) => void;
}) {
  const { t } = useI18n();
  return (
    <Select
      value={selectedHabitId ?? ALL_HABITS_VALUE}
      onValueChange={(value) => onSelectHabitId(value === ALL_HABITS_VALUE ? null : value)}
    >
      <SelectTrigger
        aria-label={t('habits.heatmap.filterAria')}
        className="h-7 w-auto min-w-[112px] border-[var(--border-subtle)] px-2 text-[12px]"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        <SelectItem value={ALL_HABITS_VALUE}>{t('habits.heatmap.allHabits')}</SelectItem>
        {habits.map((h) => (
          <SelectItem key={h.id} value={h.id}>
            {h.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function HeatmapModeToggle({
  mode,
  onChangeMode,
}: {
  readonly mode: 'month' | 'year';
  readonly onChangeMode: (mode: 'month' | 'year') => void;
}) {
  const { t } = useI18n();
  return (
    <div className="inline-flex rounded-[var(--radius-sm)] bg-[var(--bg-input)] p-0.5">
      {(
        [
          { id: 'month', label: t('habits.heatmap.modeMonth') },
          { id: 'year', label: t('habits.heatmap.modeYear') },
        ] as const
      ).map((opt) => {
        const active = mode === opt.id;
        return (
          <button
            key={opt.id}
            type="button"
            data-testid={`heatmap-mode-${opt.id}`}
            onClick={() => onChangeMode(opt.id)}
            className={`relative rounded-[var(--radius-xs)] px-2.5 py-1 text-[12px] font-medium transition-colors duration-[var(--dur-instant)] ${
              active
                ? 'text-[var(--accent-cobalt)]'
                : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
            }`}
          >
            {active ? (
              <m.span
                layoutId="heatmap-mode-pill"
                transition={SPRING_TACTILE}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[var(--radius-xs)] bg-[var(--bg-elevated)] shadow-xs"
              />
            ) : null}
            <span className="relative z-10">{opt.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function HeatmapToolbar({
  mode,
  viewAnchorIso,
  todayIso,
  habits,
  selectedHabitId,
  onChangeMode,
  onShiftPeriod,
  onResetToday,
  onSelectHabitId,
}: {
  readonly mode: 'month' | 'year';
  readonly viewAnchorIso: string;
  readonly todayIso: string;
  readonly habits: readonly HabitEntity[];
  readonly selectedHabitId: string | null;
  readonly onChangeMode: (mode: 'month' | 'year') => void;
  readonly onShiftPeriod: (delta: number) => void;
  readonly onResetToday: () => void;
  readonly onSelectHabitId: (habitId: string | null) => void;
}) {
  const { locale, t } = useI18n();
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div className="flex items-center gap-2">
        <HeatmapModeToggle mode={mode} onChangeMode={onChangeMode} />

        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={
              mode === 'month' ? t('habits.heatmap.prevMonth') : t('habits.heatmap.prevYear')
            }
            onClick={() => onShiftPeriod(-1)}
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-secondary)] transition-[background-color,color,transform] duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-90"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={onResetToday}
            title={t('habits.heatmap.resetToday')}
            className="tabular-readout rounded-[var(--radius-xs)] px-2 py-1 text-[12px] font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)]"
          >
            {formatPeriodLabel(viewAnchorIso, mode, locale)}
          </button>
          <button
            type="button"
            aria-label={
              mode === 'month' ? t('habits.heatmap.nextMonth') : t('habits.heatmap.nextYear')
            }
            onClick={() => onShiftPeriod(1)}
            disabled={
              mode === 'month'
                ? viewAnchorIso.slice(0, 7) >= todayIso.slice(0, 7)
                : viewAnchorIso.slice(0, 4) >= todayIso.slice(0, 4)
            }
            className="inline-flex h-7 w-7 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-secondary)] transition-[background-color,color,transform] duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-90 disabled:opacity-40"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <HeatmapHabitFilter
        habits={habits}
        selectedHabitId={selectedHabitId}
        onSelectHabitId={onSelectHabitId}
      />
    </div>
  );
}

export function HabitHeatmap({
  logs,
  habits,
  anchorIso,
  selectedHabitId,
  onSelectHabitId,
}: HabitHeatmapProps) {
  const { t } = useI18n();
  const [mode, setMode] = useState<'month' | 'year'>('month');
  const [viewAnchorIso, setViewAnchorIso] = useState(anchorIso);

  const filteredLogs = useMemo(
    () => (selectedHabitId ? logs.filter((l) => l.habitId === selectedHabitId) : logs),
    [logs, selectedHabitId],
  );

  const cells = useMemo(
    () => buildHeatmapCells(filteredLogs, mode, viewAnchorIso),
    [filteredLogs, mode, viewAnchorIso],
  );

  const summary = useMemo(() => {
    let totalDone = 0;
    let activeDays = 0;
    for (const cell of cells) {
      totalDone += cell.doneCount;
      if (cell.doneCount > 0) activeDays += 1;
    }
    return { totalDone, activeDays };
  }, [cells]);

  return (
    <section
      data-testid="habit-heatmap"
      aria-label={t('habits.heatmap.ariaLabel')}
      className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-3.5"
    >
      <HeatmapToolbar
        mode={mode}
        viewAnchorIso={viewAnchorIso}
        todayIso={anchorIso}
        habits={habits}
        selectedHabitId={selectedHabitId}
        onChangeMode={setMode}
        onShiftPeriod={(delta) => setViewAnchorIso((prev) => shiftAnchorIso(prev, mode, delta))}
        onResetToday={() => setViewAnchorIso(anchorIso)}
        onSelectHabitId={onSelectHabitId}
      />

      <m.div
        key={`${mode}:${viewAnchorIso}`}
        initial={{ opacity: 0.45, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: EASE_ENTER }}
      >
        {mode === 'month' ? (
          <MonthHeatmapGrid cells={cells} todayIso={anchorIso} />
        ) : (
          <YearHeatmapGrid cells={cells} todayIso={anchorIso} />
        )}
      </m.div>

      <div className="flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 text-[11px] text-[var(--text-secondary)]">
        <div className="flex items-center gap-3">
          <span>
            {t('habits.heatmap.totalDone')}{' '}
            <strong className="tabular-readout font-semibold text-[var(--text-primary)]">
              <RollingNumber value={summary.totalDone} />
            </strong>
          </span>
          <span>
            {t('habits.heatmap.activeDays')}{' '}
            <strong className="tabular-readout font-semibold text-[var(--text-primary)]">
              <RollingNumber value={summary.activeDays} />
            </strong>
          </span>
        </div>

        <div className="flex items-center gap-1" aria-label={t('habits.heatmap.legendAria')}>
          <span className="text-[var(--text-muted)]">{t('habits.heatmap.legendLess')}</span>
          {([0, 1, 2, 3, 4] as const).map((lvl) => (
            <span
              key={lvl}
              style={getHeatmapCellStyle(lvl)}
              className="inline-block h-2.5 w-2.5 rounded-[2px] border border-[var(--border-subtle)]"
            />
          ))}
          <span className="text-[var(--text-muted)]">{t('habits.heatmap.legendMore')}</span>
        </div>
      </div>
    </section>
  );
}
