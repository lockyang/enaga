import { useDroppable } from '@dnd-kit/core';
import { getLunarCalendarCellLabel } from '../../../core/lunar';
import type { TaskEntity } from '../../../core/types';
import { useI18n } from '../../../i18n';
import { ScrollShadowContainer } from '../../../ui/primitives/ScrollShadowContainer';
import { CalendarTaskChip } from './CalendarTaskChip';
import { MobileMonthView } from './MobileMonthView';
import {
  buildMonthMatrix,
  formatMonthDayLabel,
  getWeekdayHeaderLabels,
  isWeekendColumn,
  parseIsoParts,
  type PartitionedCalendarTasks,
} from './calendarLogic';

interface MonthGridProps {
  anchorIso: string;
  todayIso: string;
  weekStart: 0 | 1;
  showLunar?: boolean | undefined;
  isMobile?: boolean | undefined;
  partitioned: PartitionedCalendarTasks;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenDay: (dateIso: string) => void;
}

interface MonthDayCellProps {
  dateIso: string;
  colIdx: number;
  currentMonth: number;
  todayIso: string;
  isWeekend: boolean;
  showLunar: boolean;
  tasks: readonly TaskEntity[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenDay: (dateIso: string) => void;
}

function LunarCellBadge({ dateIso }: { dateIso: string }) {
  const lunarLabel = getLunarCalendarCellLabel(dateIso);
  if (!lunarLabel) return null;
  const isAccented = lunarLabel.kind === 'festival' || lunarLabel.kind === 'term';

  return (
    <span
      data-testid={`calendar-lunar-${dateIso}`}
      title={lunarLabel.fullLunarText}
      className={`truncate text-[10px] ${
        isAccented ? 'font-medium text-[var(--accent-cobalt)]' : 'text-[var(--text-muted)]'
      }`}
    >
      {lunarLabel.text}
    </span>
  );
}

function getMonthCellBgClass(isOver: boolean, isCurrentMonth: boolean, isWeekend: boolean): string {
  if (isOver) return 'bg-[var(--accent-subtle)] ring-1 ring-[var(--accent-cobalt)] ring-inset';
  if (!isCurrentMonth) return 'bg-[var(--bg-sidebar)] opacity-70 hover:opacity-100';
  return isWeekend
    ? 'bg-[var(--bg-sidebar)]/40 hover:bg-[var(--bg-hover)]'
    : 'bg-[var(--bg-canvas)] hover:bg-[var(--bg-hover)]';
}

function MonthDayCell({
  dateIso,
  colIdx,
  currentMonth,
  todayIso,
  isWeekend,
  showLunar,
  tasks,
  selectedTaskId,
  onSelectTask,
  onOpenDay,
}: MonthDayCellProps) {
  const { locale, t } = useI18n();
  const { isOver, setNodeRef } = useDroppable({
    id: `day:${dateIso}`,
    data: { type: 'day', dateIso },
  });

  const { month } = parseIsoParts(dateIso);
  const isCurrentMonth = month === currentMonth;
  const isToday = dateIso === todayIso;
  const visibleTasks = tasks.slice(0, 3);
  const overflowCount = Math.max(0, tasks.length - visibleTasks.length);
  const cellBgClass = getMonthCellBgClass(isOver, isCurrentMonth, isWeekend);

  return (
    <div
      ref={setNodeRef}
      data-testid={`calendar-day-${dateIso}`}
      onClick={() => onOpenDay(dateIso)}
      className={`flex min-h-[96px] min-w-0 flex-col gap-1 overflow-hidden border-b border-[var(--border-subtle)] p-1.5 transition-colors duration-[var(--dur-instant)] ${
        colIdx === 6 ? 'border-r-0' : 'border-r'
      } ${cellBgClass}`}
    >
      <div className="flex items-center justify-between gap-1">
        <div className="flex min-w-0 items-center gap-1">
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDay(dateIso);
            }}
            className={`tabular-readout inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-[var(--radius-pill)] px-1.5 text-[11px] font-medium transition-colors ${
              isToday
                ? 'bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)]'
                : isCurrentMonth
                  ? isWeekend
                    ? 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    : 'text-[var(--text-primary)] hover:bg-[var(--bg-hover)]'
                  : 'text-[var(--text-muted)]'
            }`}
          >
            {formatMonthDayLabel(dateIso, false, locale)}
          </button>

          {showLunar && <LunarCellBadge dateIso={dateIso} />}
        </div>

        {tasks.length > 0 && (
          <span className="tabular-readout shrink-0 text-[10px] text-[var(--text-muted)]">
            {tasks.length}
          </span>
        )}
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-1">
        {visibleTasks.map((task) => (
          <CalendarTaskChip
            key={task.id}
            task={task}
            dragId={`month-task:${task.id}`}
            selected={selectedTaskId === task.id}
            onSelect={onSelectTask}
            compact
          />
        ))}

        {overflowCount > 0 && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenDay(dateIso);
            }}
            className="tabular-readout px-1 text-left text-[10px] font-medium text-[var(--accent-cobalt)] hover:underline"
          >
            {t('calendar.month.moreTasks', { count: overflowCount })}
          </button>
        )}
      </div>
    </div>
  );
}

export function MonthGrid({
  anchorIso,
  todayIso,
  weekStart,
  showLunar = true,
  isMobile = false,
  partitioned,
  selectedTaskId,
  onSelectTask,
  onOpenDay,
}: MonthGridProps) {
  const { locale } = useI18n();
  if (isMobile) {
    return (
      <MobileMonthView
        anchorIso={anchorIso}
        todayIso={todayIso}
        weekStart={weekStart}
        showLunar={showLunar}
        partitioned={partitioned}
        selectedTaskId={selectedTaskId}
        onSelectTask={onSelectTask}
        onOpenDay={onOpenDay}
      />
    );
  }

  const { year, month } = parseIsoParts(anchorIso);
  const matrix = buildMonthMatrix(year, month - 1, weekStart);
  const weekdayLabels = getWeekdayHeaderLabels(weekStart, locale);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <div className="grid shrink-0 grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
        {weekdayLabels.map((label, colIdx) => {
          const isWeekend = isWeekendColumn(colIdx, weekStart);
          return (
            <div
              key={colIdx}
              data-testid={`month-weekday-header-${colIdx}`}
              className={`min-w-0 border-b-0 border-[var(--border-subtle)] px-2 py-2 text-center text-[11px] font-medium ${
                colIdx === 6 ? 'border-r-0' : 'border-r'
              } ${isWeekend ? 'text-[var(--text-muted)]' : 'text-[var(--text-secondary)]'}`}
            >
              {label}
            </div>
          );
        })}
      </div>

      <ScrollShadowContainer
        overflowMode="y"
        shadowSize="md"
        scrollClassName="flex flex-col bg-[var(--bg-canvas)]"
      >
        <div className="grid min-h-full flex-1 grid-cols-7 grid-rows-6">
          {matrix.flatMap((week) =>
            week.map((dateIso, colIdx) => {
              const allDay = partitioned.allDayByDate[dateIso] ?? [];
              const timed = (partitioned.timedByDate[dateIso] ?? []).map((item) => item.task);
              const combined = [...allDay, ...timed];

              return (
                <MonthDayCell
                  key={dateIso}
                  dateIso={dateIso}
                  colIdx={colIdx}
                  currentMonth={month}
                  todayIso={todayIso}
                  isWeekend={isWeekendColumn(colIdx, weekStart)}
                  showLunar={showLunar}
                  tasks={combined}
                  selectedTaskId={selectedTaskId}
                  onSelectTask={onSelectTask}
                  onOpenDay={onOpenDay}
                />
              );
            }),
          )}
        </div>
      </ScrollShadowContainer>
    </div>
  );
}
