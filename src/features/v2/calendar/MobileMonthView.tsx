import { useDroppable } from '@dnd-kit/core';
import { CalendarDays, ChevronRight } from 'lucide-react';
import { useState } from 'react';
import { getLunarCalendarCellLabel } from '../../../core/lunar';
import type { Priority, TaskEntity } from '../../../core/types';
import { useI18n } from '../../../i18n';
import { ScrollShadowContainer } from '../../../ui/primitives/ScrollShadowContainer';
import { completeTaskWithRepeatAndUndo } from '../../tasks/taskActions';
import {
  buildMonthMatrix,
  formatMobileAgendaDate,
  formatMonthDayLabel,
  getWeekdayHeaderLabels,
  isWeekendColumn,
  parseIsoParts,
  type PartitionedCalendarTasks,
} from './calendarLogic';

const PRIORITY_DOT_COLOR: Record<Priority, string> = {
  3: 'var(--priority-high)',
  2: 'var(--priority-medium)',
  1: 'var(--priority-low)',
  0: 'var(--priority-none)',
};

export interface MobileMonthViewProps {
  anchorIso: string;
  todayIso: string;
  weekStart: 0 | 1;
  showLunar?: boolean | undefined;
  partitioned: PartitionedCalendarTasks;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenDay: (dateIso: string) => void;
}

function MobileLunarBadge({ dateIso }: { dateIso: string }) {
  const lunarLabel = getLunarCalendarCellLabel(dateIso);
  if (!lunarLabel) return null;
  const isAccented = lunarLabel.kind === 'festival' || lunarLabel.kind === 'term';
  return (
    <span
      data-testid={`calendar-lunar-${dateIso}`}
      className={`max-w-full truncate text-[9px] leading-none ${
        isAccented ? 'font-medium text-[var(--accent-cobalt)]' : 'text-[var(--text-muted)]'
      }`}
    >
      {lunarLabel.text}
    </span>
  );
}

function MobileMonthDayCell({
  dateIso,
  colIdx,
  currentMonth,
  todayIso,
  isSelected,
  isWeekend,
  showLunar,
  tasks,
  onFocusDate,
}: {
  dateIso: string;
  colIdx: number;
  currentMonth: number;
  todayIso: string;
  isSelected: boolean;
  isWeekend: boolean;
  showLunar: boolean;
  tasks: readonly TaskEntity[];
  onFocusDate: (dateIso: string) => void;
}) {
  const { locale } = useI18n();
  const { isOver, setNodeRef } = useDroppable({
    id: `day:${dateIso}`,
    data: { type: 'day', dateIso },
  });

  const { month } = parseIsoParts(dateIso);
  const isCurrentMonth = month === currentMonth;
  const isToday = dateIso === todayIso;
  const dotTasks = tasks.slice(0, 3);

  const cellBgClass = isOver
    ? 'bg-[var(--accent-subtle)] ring-1 ring-[var(--accent-cobalt)] ring-inset'
    : isSelected
      ? 'bg-[var(--bg-selected)]'
      : isWeekend && isCurrentMonth
        ? 'bg-[var(--bg-sidebar)]/40'
        : !isCurrentMonth
          ? 'bg-[var(--bg-sidebar)]/60 opacity-55'
          : 'bg-[var(--bg-canvas)]';

  const dayPillClass = isToday
    ? 'bg-[var(--accent-cobalt)] font-semibold text-[var(--accent-on-primary)]'
    : isSelected
      ? 'border border-[var(--accent-cobalt)] bg-[var(--accent-subtle)] font-semibold text-[var(--accent-cobalt)]'
      : isCurrentMonth
        ? isWeekend
          ? 'font-medium text-[var(--text-secondary)]'
          : 'font-medium text-[var(--text-primary)]'
        : 'text-[var(--text-muted)]';

  return (
    <button
      ref={setNodeRef}
      type="button"
      data-testid={`calendar-day-${dateIso}`}
      aria-pressed={isSelected}
      onClick={() => onFocusDate(dateIso)}
      className={`flex min-w-0 flex-col items-center justify-center overflow-hidden border-b border-[var(--border-subtle)] px-0.5 transition-colors duration-[var(--dur-instant)] ${
        showLunar ? 'h-[56px] gap-0.5' : 'h-[50px] gap-1'
      } ${colIdx === 6 ? 'border-r-0' : 'border-r'} ${cellBgClass}`}
    >
      <span
        className={`tabular-readout inline-flex h-6 min-w-6 items-center justify-center rounded-[var(--radius-pill)] px-1 text-[11px] ${dayPillClass}`}
      >
        {formatMonthDayLabel(dateIso, true, locale)}
      </span>

      {showLunar && <MobileLunarBadge dateIso={dateIso} />}

      <span aria-hidden="true" className="flex h-2 items-center justify-center gap-0.5">
        {dotTasks.map((task) => (
          <span
            key={task.id}
            style={{
              backgroundColor: PRIORITY_DOT_COLOR[task.priority],
              opacity: task.status === 'completed' ? 0.4 : 1,
            }}
            className="h-1.5 w-1.5 rounded-full"
          />
        ))}
        {tasks.length > 3 && (
          <span className="text-[9px] leading-none font-semibold text-[var(--text-muted)]">+</span>
        )}
      </span>
    </button>
  );
}

function MobileAgendaRow({
  task,
  selected,
  onSelect,
}: {
  task: TaskEntity;
  selected: boolean;
  onSelect: (taskId: string) => void;
}) {
  const { t } = useI18n();
  const isCompleted = task.status === 'completed';
  const dotColor = PRIORITY_DOT_COLOR[task.priority];
  const timeLabel = task.isAllDay || !task.dueTime ? t('calendar.timeline.allDay') : task.dueTime;

  return (
    <div
      role="button"
      tabIndex={0}
      data-testid={`mobile-agenda-task-${task.id}`}
      onClick={() => onSelect(task.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(task.id);
        }
      }}
      style={{
        borderColor: selected ? 'var(--accent-cobalt)' : 'var(--border-subtle)',
        backgroundColor: selected ? 'var(--bg-selected)' : 'var(--bg-elevated)',
        opacity: isCompleted ? 0.65 : 1,
      }}
      className="flex min-h-[44px] items-center gap-2.5 rounded-[var(--radius-sm)] border px-3 py-2 text-left transition-colors duration-[var(--dur-instant)] active:scale-[0.99]"
    >
      <button
        type="button"
        aria-label={
          isCompleted ? t('calendar.task.markIncomplete') : t('calendar.task.markComplete')
        }
        onClick={(e) => {
          e.stopPropagation();
          void completeTaskWithRepeatAndUndo(task);
        }}
        style={{
          borderColor: dotColor,
          backgroundColor: isCompleted ? dotColor : 'transparent',
        }}
        className="flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border-[1.5px] transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] active:scale-85"
      >
        {isCompleted && (
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-[1.5px] bg-[var(--accent-on-primary)]"
          />
        )}
      </button>

      <div className="min-w-0 flex-1">
        <p
          className={`truncate text-[13px] font-medium ${
            isCompleted ? 'text-[var(--text-disabled)] line-through' : 'text-[var(--text-primary)]'
          }`}
        >
          {task.title}
        </p>
        <p className="tabular-readout mt-0.5 text-[11px] text-[var(--text-muted)]">{timeLabel}</p>
      </div>
    </div>
  );
}

function MobileMonthAgenda({
  activeDateIso,
  todayIso,
  showLunar,
  tasks,
  selectedTaskId,
  onSelectTask,
  onOpenDay,
}: {
  activeDateIso: string;
  todayIso: string;
  showLunar: boolean;
  tasks: readonly TaskEntity[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenDay: (dateIso: string) => void;
}) {
  const { locale, t } = useI18n();
  const isToday = activeDateIso === todayIso;
  const lunarLabel = showLunar ? getLunarCalendarCellLabel(activeDateIso) : null;
  const hasLunarTag =
    lunarLabel !== null && (lunarLabel.kind === 'festival' || lunarLabel.kind === 'term');

  return (
    <section
      data-testid="mobile-month-agenda"
      aria-label={t('calendar.mobile.agendaLabel')}
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]"
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-3.5 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
          <span className="tabular-readout shrink-0 text-[12px] font-semibold text-[var(--text-primary)]">
            {formatMobileAgendaDate(activeDateIso, locale)}
          </span>
          {lunarLabel && (
            <span
              data-testid="mobile-agenda-lunar"
              className="truncate text-[11px] text-[var(--text-muted)]"
            >
              {lunarLabel.fullLunarText}
            </span>
          )}
          {hasLunarTag && (
            <span className="shrink-0 rounded-[var(--radius-xs)] bg-[var(--accent-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-cobalt)]">
              {lunarLabel.text}
            </span>
          )}
          {isToday && (
            <span className="shrink-0 rounded-[var(--radius-xs)] bg-[var(--accent-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-cobalt)]">
              {t('calendar.day.today')}
            </span>
          )}
          <span className="tabular-readout shrink-0 rounded-[var(--radius-xs)] bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--text-secondary)]">
            {tasks.length === 1
              ? t('calendar.mobile.taskCountSingular')
              : t('calendar.mobile.taskCountPlural', { count: tasks.length })}
          </span>
        </div>

        <button
          type="button"
          data-testid="mobile-month-open-day"
          onClick={() => onOpenDay(activeDateIso)}
          className="inline-flex h-7 shrink-0 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 text-[11px] font-medium text-[var(--text-primary)] transition-transform duration-[var(--dur-instant)] active:scale-95"
        >
          <span>{t('calendar.mobile.openTimeline')}</span>
          <ChevronRight className="h-3 w-3" />
        </button>
      </div>

      <ScrollShadowContainer
        shadowSize="sm"
        scrollClassName="flex flex-col gap-1.5 px-3 pt-2.5 pb-24"
      >
        {tasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 text-center">
            <CalendarDays className="mb-1.5 h-5 w-5 text-[var(--text-muted)]" />
            <p className="text-[12px] font-medium text-[var(--text-secondary)]">
              {t('calendar.mobile.emptyTitle')}
            </p>
            <p className="mt-0.5 text-[11px] text-[var(--text-muted)]">
              {t('calendar.mobile.emptyHint')}
            </p>
          </div>
        ) : (
          tasks.map((task) => (
            <MobileAgendaRow
              key={task.id}
              task={task}
              selected={selectedTaskId === task.id}
              onSelect={onSelectTask}
            />
          ))
        )}
      </ScrollShadowContainer>
    </section>
  );
}

export function MobileMonthView({
  anchorIso,
  todayIso,
  weekStart,
  showLunar = true,
  partitioned,
  selectedTaskId,
  onSelectTask,
  onOpenDay,
}: MobileMonthViewProps) {
  const { locale } = useI18n();
  const { year, month } = parseIsoParts(anchorIso);
  const monthKey = `${year}-${month}`;
  const todayParts = parseIsoParts(todayIso);
  const defaultFocusedIso =
    todayParts.year === year && todayParts.month === month ? todayIso : anchorIso;
  const [picked, setPicked] = useState<{ monthKey: string; dateIso: string } | null>(null);
  const activeDateIso = picked?.monthKey === monthKey ? picked.dateIso : defaultFocusedIso;

  const matrix = buildMonthMatrix(year, month - 1, weekStart);
  const weekdayLabels = getWeekdayHeaderLabels(weekStart, locale);

  const getTasksForDate = (dateIso: string): TaskEntity[] => {
    const allDay = partitioned.allDayByDate[dateIso] ?? [];
    const timed = (partitioned.timedByDate[dateIso] ?? []).map((item) => item.task);
    return [...allDay, ...timed];
  };

  const activeTasks = getTasksForDate(activeDateIso);

  return (
    <div
      data-testid="mobile-month-view"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]"
    >
      <div className="grid shrink-0 grid-cols-7 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
        {weekdayLabels.map((label, colIdx) => {
          const isWeekend = isWeekendColumn(colIdx, weekStart);
          return (
            <div
              key={colIdx}
              data-testid={`month-weekday-header-${colIdx}`}
              className={`min-w-0 border-r border-[var(--border-subtle)] px-1 py-2 text-center text-[11px] font-medium last:border-r-0 ${
                isWeekend ? 'text-[var(--text-muted)]' : 'text-[var(--text-secondary)]'
              }`}
            >
              {label}
            </div>
          );
        })}
      </div>

      <div
        data-testid="mobile-month-grid"
        className="grid shrink-0 grid-cols-7 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]"
      >
        {matrix.flatMap((week) =>
          week.map((dateIso, colIdx) => (
            <MobileMonthDayCell
              key={dateIso}
              dateIso={dateIso}
              colIdx={colIdx}
              currentMonth={month}
              todayIso={todayIso}
              isSelected={activeDateIso === dateIso}
              isWeekend={isWeekendColumn(colIdx, weekStart)}
              showLunar={showLunar}
              tasks={getTasksForDate(dateIso)}
              onFocusDate={(nextIso) => setPicked({ monthKey, dateIso: nextIso })}
            />
          )),
        )}
      </div>

      <MobileMonthAgenda
        activeDateIso={activeDateIso}
        todayIso={todayIso}
        showLunar={showLunar}
        tasks={activeTasks}
        selectedTaskId={selectedTaskId}
        onSelectTask={onSelectTask}
        onOpenDay={onOpenDay}
      />
    </div>
  );
}
