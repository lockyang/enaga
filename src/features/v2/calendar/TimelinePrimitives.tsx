import { useDraggable, useDroppable } from '@dnd-kit/core';
import type { CSSProperties, PointerEventHandler } from 'react';
import type { Priority, TaskEntity } from '../../../core/types';
import { useI18n } from '../../../i18n';
import { completeTaskWithRepeatAndUndo } from '../../tasks/taskActions';
import { CalendarTaskChip } from './CalendarTaskChip';
import { useDampedResize } from './calendarDurations';
import { minutesToTime, type TimedCalendarTask } from './calendarLogic';

export const HOUR_HEIGHT_PX = 52;
export const HOURS: readonly number[] = Array.from({ length: 24 }, (_, idx) => idx);

const PRIORITY_BORDER_COLOR: Record<Priority, string> = {
  3: 'var(--priority-high)',
  2: 'var(--priority-medium)',
  1: 'var(--priority-low)',
  0: 'var(--priority-none)',
};

const PRIORITY_TINT_BG: Record<Priority, string> = {
  3: 'var(--priority-high-tint)',
  2: 'var(--priority-medium-tint)',
  1: 'var(--priority-low-tint)',
  0: 'var(--bg-elevated)',
};

export interface PositionedTimedTask extends TimedCalendarTask {
  colIndex: number;
  colCount: number;
}

export function layoutTimedTasks(items: readonly TimedCalendarTask[]): PositionedTimedTask[] {
  if (items.length === 0) return [];
  const sorted = items.toSorted((a, b) => a.startMinutes - b.startMinutes);
  const colEnds: number[] = [];
  const placed: Array<{ item: TimedCalendarTask; colIndex: number }> = [];

  for (const item of sorted) {
    const end = item.startMinutes + item.durationMinutes;
    let assigned = colEnds.findIndex((colEnd) => colEnd <= item.startMinutes);
    if (assigned < 0) {
      assigned = colEnds.length;
      colEnds.push(end);
    } else {
      colEnds[assigned] = end;
    }
    placed.push({ item, colIndex: assigned });
  }

  const colCount = Math.max(1, colEnds.length);
  return placed.map(({ item, colIndex }) => ({ ...item, colIndex, colCount }));
}

export function TimelineHourAxis({ sticky = false }: { sticky?: boolean | undefined } = {}) {
  return (
    <div
      aria-hidden="true"
      data-testid="timeline-hour-axis"
      className={`${
        sticky ? 'sticky left-0 z-20 ' : ''
      }w-12 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] select-none sm:w-14`}
    >
      {HOURS.map((hour) => {
        const isMajor = hour % 3 === 0;
        const label = `${String(hour).padStart(2, '0')}:00`;
        return (
          <div
            key={hour}
            style={{ height: `${HOUR_HEIGHT_PX}px` }}
            className="relative flex items-start justify-end pr-2 sm:pr-2.5"
          >
            {hour > 0 && (
              <>
                <span
                  className={`tabular-readout -translate-y-2 leading-none ${
                    isMajor
                      ? 'text-[11px] font-medium text-[var(--text-primary)]'
                      : 'text-[10px] text-[var(--text-muted)]'
                  }`}
                >
                  {label}
                </span>
                <span
                  className={`absolute top-0 right-0 border-t ${
                    isMajor
                      ? 'w-2.5 border-[var(--border-strong)]'
                      : 'w-1.5 border-[var(--border-subtle)]'
                  }`}
                />
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function TimelineAllDayCell({
  dateIso,
  tasks,
  selectedTaskId,
  onSelectTask,
}: {
  dateIso: string;
  tasks: readonly TaskEntity[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
}) {
  const { isOver, setNodeRef } = useDroppable({
    id: `allday:${dateIso}`,
    data: { type: 'allday', dateIso },
  });

  return (
    <div
      ref={setNodeRef}
      data-testid={`calendar-allday-${dateIso}`}
      className={`flex min-h-[36px] min-w-0 flex-col gap-1 overflow-hidden border-r border-[var(--border-subtle)] p-1 transition-colors duration-[var(--dur-instant)] last:border-r-0 ${
        isOver ? 'bg-[var(--accent-subtle)]' : 'bg-[var(--bg-canvas)]'
      }`}
    >
      {tasks.map((task) => (
        <CalendarTaskChip
          key={task.id}
          task={task}
          dragId={`allday-task:${task.id}`}
          selected={selectedTaskId === task.id}
          onSelect={onSelectTask}
          showTime={false}
          compact
        />
      ))}
    </div>
  );
}

export function TimelineHourSlot({ dateIso, hour }: { dateIso: string; hour: number }) {
  const { isOver, setNodeRef } = useDroppable({
    id: `slot:${dateIso}:${hour}`,
    data: { type: 'slot', dateIso, hour },
  });

  const isMajor = hour % 3 === 0;
  return (
    <div
      ref={setNodeRef}
      data-testid={`calendar-slot-${dateIso}-${hour}`}
      style={{ height: `${HOUR_HEIGHT_PX}px` }}
      className={`${
        hour === 0
          ? 'border-t-0'
          : isMajor
            ? 'border-t border-[var(--border-default)]'
            : 'border-t border-[var(--border-subtle)]'
      } transition-colors duration-[var(--dur-instant)] ${isOver ? 'bg-[var(--accent-subtle)]' : ''}`}
    />
  );
}

export function CurrentTimeMarker({ nowMinutes }: { nowMinutes: number }) {
  const topPx = (nowMinutes / 60) * HOUR_HEIGHT_PX;
  return (
    <div
      aria-hidden="true"
      style={{ transform: `translateY(${topPx}px)` }}
      className="pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center"
    >
      <span className="ml-0 h-2 w-2 shrink-0 rounded-full bg-[var(--accent-ice)]" />
      <span className="h-[1.5px] flex-1 bg-[var(--accent-cobalt)]" />
    </div>
  );
}

function TimedTaskHeader({
  task,
  startMinutes,
  endTime,
  isCompleted,
}: {
  task: TaskEntity;
  startMinutes: number;
  endTime: string;
  isCompleted: boolean;
}) {
  const { t } = useI18n();
  return (
    <div className="relative z-10 flex min-w-0 items-center gap-1">
      <button
        type="button"
        aria-label={
          isCompleted ? t('calendar.task.markIncomplete') : t('calendar.task.markComplete')
        }
        onPointerDown={(e) => e.stopPropagation()}
        onClick={(e) => {
          e.stopPropagation();
          void completeTaskWithRepeatAndUndo(task);
        }}
        style={{
          borderColor: PRIORITY_BORDER_COLOR[task.priority],
          backgroundColor: isCompleted ? PRIORITY_BORDER_COLOR[task.priority] : 'transparent',
        }}
        className="flex h-3 w-3 shrink-0 items-center justify-center rounded-[3px] border-[1.5px]"
      />
      <span className="tabular-readout min-w-0 truncate text-[10px] font-medium text-[var(--text-secondary)]">
        {minutesToTime(startMinutes)}–{endTime}
      </span>
    </div>
  );
}

function TimedTaskResizeHandle({
  taskId,
  resizing,
  dampedDeltaPx,
  onPointerDown,
}: {
  taskId: string;
  resizing: boolean;
  dampedDeltaPx: number;
  onPointerDown: PointerEventHandler<HTMLDivElement>;
}) {
  const { t } = useI18n();
  return (
    <div
      role="separator"
      aria-orientation="horizontal"
      aria-label={t('calendar.timeline.resizeDuration')}
      data-testid={`calendar-resize-${taskId}`}
      onPointerDown={onPointerDown}
      onClick={(e) => e.stopPropagation()}
      style={{ transform: resizing ? `translateY(${dampedDeltaPx}px)` : undefined }}
      className="group/resize absolute inset-x-0 -bottom-1 z-20 flex h-2.5 cursor-ns-resize items-center justify-center"
    >
      <span
        className={`h-0.5 w-6 rounded-full transition-colors ${
          resizing
            ? 'bg-[var(--accent-cobalt)]'
            : 'bg-transparent group-hover:bg-[var(--border-strong)] group-hover/resize:bg-[var(--accent-cobalt)]'
        }`}
      />
    </div>
  );
}

function getTimedBlockStyle(
  item: PositionedTimedTask,
  selected: boolean,
  isDragging: boolean,
): CSSProperties {
  const { task, startMinutes, durationMinutes, colIndex, colCount } = item;
  const topPx = (startMinutes / 60) * HOUR_HEIGHT_PX;
  const baseHeightPx = Math.max(22, (durationMinutes / 60) * HOUR_HEIGHT_PX);
  const widthPct = 100 / colCount;
  const leftPct = colIndex * widthPct;
  const isCompleted = task.status === 'completed';

  return {
    top: `${topPx}px`,
    height: `${baseHeightPx}px`,
    left: `calc(${leftPct}% + 2px)`,
    width: `calc(${widthPct}% - 4px)`,
    backgroundColor: selected ? 'var(--bg-selected)' : PRIORITY_TINT_BG[task.priority],
    borderColor: selected ? 'var(--accent-cobalt)' : 'var(--border-default)',
    borderLeftColor: PRIORITY_BORDER_COLOR[task.priority],
    opacity: isDragging ? 0.35 : isCompleted ? 0.65 : 1,
  };
}

export function TimedTaskBlock({
  item,
  dateIso,
  selected,
  onSelect,
  onCommitDuration,
  showMeta = false,
}: {
  item: PositionedTimedTask;
  dateIso: string;
  selected: boolean;
  onSelect: (taskId: string) => void;
  onCommitDuration: (
    taskId: string,
    dateIso: string,
    startMinutes: number,
    nextDuration: number,
  ) => void;
  showMeta?: boolean | undefined;
}) {
  const { task, startMinutes, durationMinutes } = item;
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `timed-task:${task.id}`,
    data: { type: 'task', task },
  });

  const { resizing, dampedDeltaPx, previewDurationMinutes, onResizePointerDown } = useDampedResize({
    startMinutes,
    durationMinutes,
    hourHeightPx: HOUR_HEIGHT_PX,
    onCommitDuration: (nextDuration) =>
      onCommitDuration(task.id, dateIso, startMinutes, nextDuration),
  });

  const baseHeightPx = Math.max(22, (durationMinutes / 60) * HOUR_HEIGHT_PX);
  const previewScaleY = Math.max(0.25, (baseHeightPx + dampedDeltaPx) / baseHeightPx);
  const isCompleted = task.status === 'completed';
  const displayEndTime = minutesToTime(Math.min(1439, startMinutes + previewDurationMinutes));

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      data-testid={`calendar-timed-task-${task.id}`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(task.id);
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(task.id);
        }
      }}
      style={getTimedBlockStyle(item, selected, isDragging)}
      className="group absolute z-10 flex cursor-grab flex-col overflow-visible rounded-[var(--radius-xs)] border border-l-[3px] px-1.5 py-1 text-left select-none active:cursor-grabbing"
    >
      {resizing && (
        <div
          aria-hidden="true"
          style={{
            height: `${baseHeightPx}px`,
            transform: `scaleY(${previewScaleY})`,
            transformOrigin: 'top',
          }}
          className="pointer-events-none absolute inset-x-0 top-0 rounded-[var(--radius-xs)] border border-[var(--accent-cobalt)] bg-[var(--accent-subtle)]"
        />
      )}
      <div className="relative z-10 flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <TimedTaskHeader
          task={task}
          startMinutes={startMinutes}
          endTime={displayEndTime}
          isCompleted={isCompleted}
        />
        <p
          className={`relative z-10 truncate text-[12px] leading-4 font-medium ${
            isCompleted ? 'text-[var(--text-disabled)] line-through' : 'text-[var(--text-primary)]'
          }`}
        >
          {task.title}
        </p>
        {showMeta && durationMinutes >= 45 && task.content && (
          <p className="relative z-10 mt-0.5 truncate text-[11px] text-[var(--text-muted)]">
            {task.content}
          </p>
        )}
      </div>
      <TimedTaskResizeHandle
        taskId={task.id}
        resizing={resizing}
        dampedDeltaPx={dampedDeltaPx}
        onPointerDown={onResizePointerDown}
      />
    </div>
  );
}

export function TimelineDayColumn({
  dateIso,
  isToday,
  nowMinutes,
  timedItems,
  selectedTaskId,
  onSelectTask,
  onCommitDuration,
  showMeta = false,
}: {
  dateIso: string;
  isToday: boolean;
  nowMinutes: number;
  timedItems: readonly TimedCalendarTask[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onCommitDuration: (
    taskId: string,
    dateIso: string,
    startMinutes: number,
    nextDuration: number,
  ) => void;
  showMeta?: boolean | undefined;
}) {
  const positioned = layoutTimedTasks(timedItems);
  return (
    <div
      data-testid={`calendar-day-col-${dateIso}`}
      className="relative min-w-0 border-r border-[var(--border-subtle)] bg-[var(--bg-canvas)] last:border-r-0"
    >
      {HOURS.map((hour) => (
        <TimelineHourSlot key={`${dateIso}-${hour}`} dateIso={dateIso} hour={hour} />
      ))}

      {isToday && <CurrentTimeMarker nowMinutes={nowMinutes} />}

      {positioned.map((item) => (
        <TimedTaskBlock
          key={item.task.id}
          item={item}
          dateIso={dateIso}
          selected={selectedTaskId === item.task.id}
          onSelect={onSelectTask}
          onCommitDuration={onCommitDuration}
          showMeta={showMeta}
        />
      ))}
    </div>
  );
}
