import { useEffect, useRef } from 'react';
import { getLunarCalendarCellLabel } from '../../../core/lunar';
import { useI18n } from '../../../i18n';
import { ScrollShadowContainer } from '../../../ui/primitives/ScrollShadowContainer';
import {
  HOUR_HEIGHT_PX,
  TimelineAllDayCell,
  TimelineDayColumn,
  TimelineHourAxis,
} from './TimelinePrimitives';
import { formatDayColumnHeader, type PartitionedCalendarTasks } from './calendarLogic';

interface DayTimelineProps {
  anchorIso: string;
  todayIso: string;
  nowMinutes: number;
  showLunar?: boolean | undefined;
  partitioned: PartitionedCalendarTasks;
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
  onCommitDuration: (
    taskId: string,
    dateIso: string,
    startMinutes: number,
    nextDuration: number,
  ) => void;
}

function DayTimelineHeader({
  anchorIso,
  isToday,
  showLunar,
  allDayCount,
  timedCount,
}: {
  anchorIso: string;
  isToday: boolean;
  showLunar: boolean;
  allDayCount: number;
  timedCount: number;
}) {
  const { locale, t } = useI18n();
  const { weekdayLabel, dayNumber } = formatDayColumnHeader(anchorIso, locale);
  const lunarLabel = showLunar ? getLunarCalendarCellLabel(anchorIso) : null;
  const hasLunarTag =
    lunarLabel !== null && (lunarLabel.kind === 'festival' || lunarLabel.kind === 'term');

  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-2">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        <span
          className={`tabular-readout inline-flex h-7 min-w-7 items-center justify-center rounded-[var(--radius-pill)] px-2 text-[13px] font-semibold ${
            isToday
              ? 'bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)]'
              : 'bg-[var(--bg-elevated)] text-[var(--text-primary)]'
          }`}
        >
          {dayNumber}
        </span>
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">{weekdayLabel}</span>
        {lunarLabel && (
          <span
            data-testid={`calendar-lunar-${anchorIso}`}
            className="text-[12px] text-[var(--text-muted)]"
          >
            {lunarLabel.fullLunarText}
          </span>
        )}
        {hasLunarTag && (
          <span className="rounded-[var(--radius-xs)] bg-[var(--accent-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-cobalt)]">
            {lunarLabel.text}
          </span>
        )}
        {isToday && (
          <span className="rounded-[var(--radius-xs)] bg-[var(--accent-subtle)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--accent-cobalt)]">
            {t('calendar.day.today')}
          </span>
        )}
      </div>

      <span className="tabular-readout shrink-0 text-[11px] text-[var(--text-muted)]">
        {t('calendar.day.summary', { allDay: allDayCount, timed: timedCount })}
      </span>
    </div>
  );
}

export function DayTimeline({
  anchorIso,
  todayIso,
  nowMinutes,
  showLunar = true,
  partitioned,
  selectedTaskId,
  onSelectTask,
  onCommitDuration,
}: DayTimelineProps) {
  const { t } = useI18n();
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const allDayTasks = partitioned.allDayByDate[anchorIso] ?? [];
  const timedItems = partitioned.timedByDate[anchorIso] ?? [];
  const isToday = anchorIso === todayIso;

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = 7 * HOUR_HEIGHT_PX;
    }
  }, []);

  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
      <DayTimelineHeader
        anchorIso={anchorIso}
        isToday={isToday}
        showLunar={showLunar}
        allDayCount={allDayTasks.length}
        timedCount={timedItems.length}
      />

      <div className="flex shrink-0 border-b border-[var(--border-default)] bg-[var(--bg-canvas)]">
        <div className="flex w-12 shrink-0 items-center justify-end border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] pr-2 text-[10px] font-medium text-[var(--text-muted)] sm:w-14 sm:pr-2.5">
          {t('calendar.timeline.allDay')}
        </div>
        <div className="flex-1">
          <TimelineAllDayCell
            dateIso={anchorIso}
            tasks={allDayTasks}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
          />
        </div>
      </div>

      <ScrollShadowContainer scrollRef={scrollRef} shadowSize="md" scrollClassName="flex">
        <TimelineHourAxis />
        <div className="grid flex-1 grid-cols-1">
          <TimelineDayColumn
            dateIso={anchorIso}
            isToday={isToday}
            nowMinutes={nowMinutes}
            timedItems={timedItems}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
            onCommitDuration={onCommitDuration}
            showMeta
          />
        </div>
      </ScrollShadowContainer>
    </div>
  );
}
