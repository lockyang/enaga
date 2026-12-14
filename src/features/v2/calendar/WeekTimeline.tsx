import { useEffect, useMemo, useRef } from 'react';
import {
  HOUR_HEIGHT_PX,
  TimelineAllDayCell,
  TimelineDayColumn,
  TimelineHourAxis,
} from './TimelinePrimitives';
import {
  buildWeekDays,
  formatDayColumnHeader,
  type PartitionedCalendarTasks,
} from './calendarLogic';

interface WeekTimelineProps {
  anchorIso: string;
  todayIso: string;
  nowMinutes: number;
  weekStart: 0 | 1;
  partitioned: PartitionedCalendarTasks;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenDay: (dateIso: string) => void;
  onCommitDuration: (
    taskId: string,
    dateIso: string,
    startMinutes: number,
    nextDuration: number,
  ) => void;
}

interface WeekStickyHeaderProps {
  days: readonly string[];
  todayIso: string;
  partitioned: PartitionedCalendarTasks;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onOpenDay: (dateIso: string) => void;
}

function WeekStickyHeader({
  days,
  todayIso,
  partitioned,
  selectedTaskId,
  onSelectTask,
  onOpenDay,
}: WeekStickyHeaderProps) {
  return (
    <div className="sticky top-0 z-30 flex flex-col bg-[var(--bg-canvas)]">
      <div className="flex border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
        <div className="sticky left-0 z-10 w-12 shrink-0 border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] sm:w-14" />
        <div className="grid flex-1 grid-cols-7">
          {days.map((dateIso) => {
            const { weekdayLabel, dayNumber } = formatDayColumnHeader(dateIso);
            const isToday = dateIso === todayIso;
            return (
              <button
                key={dateIso}
                type="button"
                data-testid={`calendar-week-header-${dateIso}`}
                onClick={() => onOpenDay(dateIso)}
                className="flex min-w-0 flex-col items-center justify-center gap-0.5 border-r border-[var(--border-subtle)] py-2 transition-colors last:border-r-0 hover:bg-[var(--bg-hover)]"
              >
                <span className="text-[11px] font-medium text-[var(--text-secondary)]">
                  {weekdayLabel}
                </span>
                <span
                  className={`tabular-readout inline-flex h-6 min-w-6 items-center justify-center rounded-[var(--radius-pill)] px-1.5 text-[12px] font-semibold ${
                    isToday
                      ? 'bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)]'
                      : 'text-[var(--text-primary)]'
                  }`}
                >
                  {dayNumber}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex border-b border-[var(--border-default)] bg-[var(--bg-canvas)]">
        <div className="sticky left-0 z-10 flex w-12 shrink-0 items-center justify-end border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] pr-2 text-[10px] font-medium text-[var(--text-muted)] sm:w-14 sm:pr-2.5">
          全天
        </div>
        <div className="grid flex-1 grid-cols-7">
          {days.map((dateIso) => (
            <TimelineAllDayCell
              key={`allday-${dateIso}`}
              dateIso={dateIso}
              tasks={partitioned.allDayByDate[dateIso] ?? []}
              selectedTaskId={selectedTaskId}
              onSelectTask={onSelectTask}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function WeekTimeline({
  anchorIso,
  todayIso,
  nowMinutes,
  weekStart,
  partitioned,
  selectedTaskId,
  onSelectTask,
  onOpenDay,
  onCommitDuration,
}: WeekTimelineProps) {
  const days = useMemo(() => buildWeekDays(anchorIso, weekStart), [anchorIso, weekStart]);
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 7 * HOUR_HEIGHT_PX;
    }
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScrollLeft = Math.max(0, el.scrollWidth - el.clientWidth);
    if (maxScrollLeft === 0) {
      el.scrollLeft = 0;
      return;
    }
    const todayIndex = days.indexOf(todayIso);
    if (todayIndex < 0) {
      el.scrollLeft = 0;
      return;
    }
    const axisWidth = el.clientWidth < 640 ? 48 : 56;
    const colWidth = (el.scrollWidth - axisWidth) / 7;
    el.scrollLeft = Math.min(maxScrollLeft, Math.max(0, Math.round((todayIndex - 1) * colWidth)));
  }, [days, todayIso]);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <div
        ref={scrollRef}
        data-testid="week-timeline-scroll"
        className="enaga-scrollbar min-h-0 flex-1 overflow-auto overscroll-contain"
      >
        <div className="flex min-w-[784px] flex-col md:min-w-full">
          <WeekStickyHeader
            days={days}
            todayIso={todayIso}
            partitioned={partitioned}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
            onOpenDay={onOpenDay}
          />

          <div className="flex">
            <TimelineHourAxis sticky />
            <div className="relative z-0 grid flex-1 grid-cols-7 overflow-x-clip">
              {days.map((dateIso) => (
                <TimelineDayColumn
                  key={`col-${dateIso}`}
                  dateIso={dateIso}
                  isToday={dateIso === todayIso}
                  nowMinutes={nowMinutes}
                  timedItems={partitioned.timedByDate[dateIso] ?? []}
                  selectedTaskId={selectedTaskId}
                  onSelectTask={onSelectTask}
                  onCommitDuration={onCommitDuration}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
