import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  closestCenter,
  pointerWithin,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { AnimatePresence, m } from 'motion/react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { DEFAULT_SETTINGS_ID, type TaskEntity } from '../../../core/types';
import { db, repos } from '../../../db/singleton';
import { useI18n } from '../../../i18n';
import { useAppStore } from '../../../state/appStore';
import { syncController } from '../../../sync/syncRuntime';
import { EASE_ENTER, SPRING_DRAWER } from '../../../ui/motion/presets';
import { ContextualTipBar } from '../../onboarding/ContextualTipBar';
import { useTodayIso } from '../../tasks/useTodayIso';
import { CalendarHeader } from './CalendarHeader';
import { DayTimeline } from './DayTimeline';
import { MonthGrid } from './MonthGrid';
import { UnscheduledDrawer } from './UnscheduledDrawer';
import { WeekTimeline } from './WeekTimeline';
import { loadStoredDurations, persistStoredDurations } from './calendarDurations';
import {
  formatCalendarHeaderTitle,
  minutesToTime,
  partitionCalendarTasks,
  shiftCalendarAnchor,
  type CalendarViewMode,
  type PartitionedCalendarTasks,
} from './calendarLogic';

interface CalendarViewProps {
  isMobile?: boolean | undefined;
  showSidebarToggle?: boolean | undefined;
  onToggleSidebar?: (() => void) | undefined;
}

type CalendarDropData =
  | { type: 'day'; dateIso: string }
  | { type: 'allday'; dateIso: string }
  | { type: 'slot'; dateIso: string; hour: number }
  | { type: 'unscheduled' };

const calendarCollisionDetection: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  if (pointerHits.length > 0) return pointerHits;
  return closestCenter(args);
};

async function applyCalendarDrop(task: TaskEntity, drop: CalendarDropData): Promise<void> {
  if (drop.type === 'day') {
    const keepTimed = task.dueTime !== null && !task.isAllDay;
    await repos.updateTask(task.id, {
      startDate: drop.dateIso,
      dueDate: drop.dateIso,
      dueTime: keepTimed ? task.dueTime : null,
      isAllDay: !keepTimed,
    });
  } else if (drop.type === 'allday') {
    await repos.updateTask(task.id, {
      startDate: drop.dateIso,
      dueDate: drop.dateIso,
      dueTime: null,
      isAllDay: true,
    });
  } else if (drop.type === 'slot') {
    await repos.updateTask(task.id, {
      startDate: drop.dateIso,
      dueDate: drop.dateIso,
      dueTime: minutesToTime(drop.hour * 60),
      isAllDay: false,
    });
  } else {
    await repos.updateTask(task.id, {
      startDate: null,
      dueDate: null,
      dueTime: null,
      isAllDay: true,
    });
  }
  syncController.notifyLocalChange();
}

function useNowMinutes(): number {
  const [nowMinutes, setNowMinutes] = useState(() => {
    const now = new Date();
    return now.getHours() * 60 + now.getMinutes();
  });

  useEffect(() => {
    const timer = window.setInterval(() => {
      const now = new Date();
      setNowMinutes(now.getHours() * 60 + now.getMinutes());
    }, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  return nowMinutes;
}

interface CalendarMainStageProps {
  mode: CalendarViewMode;
  anchorIso: string;
  todayIso: string;
  nowMinutes: number;
  weekStart: 0 | 1;
  showLunar: boolean;
  isMobile: boolean;
  partitioned: PartitionedCalendarTasks;
  selectedTaskId: string | null;
  drawerOpen: boolean;
  onSelectTask: (taskId: string) => void;
  onOpenDay: (dateIso: string) => void;
  onCommitDuration: (
    taskId: string,
    dateIso: string,
    startMinutes: number,
    nextDuration: number,
  ) => void;
}

function CalendarMainStage({
  mode,
  anchorIso,
  todayIso,
  nowMinutes,
  weekStart,
  showLunar,
  isMobile,
  partitioned,
  selectedTaskId,
  drawerOpen,
  onSelectTask,
  onOpenDay,
  onCommitDuration,
}: CalendarMainStageProps) {
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-hidden md:flex-row">
      <m.div
        key={`${mode}:${anchorIso}`}
        initial={{ opacity: 0.5, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: EASE_ENTER }}
        className="flex min-h-0 flex-1 overflow-hidden"
      >
        {mode === 'month' && (
          <MonthGrid
            anchorIso={anchorIso}
            todayIso={todayIso}
            weekStart={weekStart}
            showLunar={showLunar}
            isMobile={isMobile}
            partitioned={partitioned}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
            onOpenDay={onOpenDay}
          />
        )}

        {mode === 'week' && (
          <WeekTimeline
            anchorIso={anchorIso}
            todayIso={todayIso}
            nowMinutes={nowMinutes}
            weekStart={weekStart}
            showLunar={showLunar}
            partitioned={partitioned}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
            onOpenDay={onOpenDay}
            onCommitDuration={onCommitDuration}
          />
        )}

        {mode === 'day' && (
          <DayTimeline
            anchorIso={anchorIso}
            todayIso={todayIso}
            nowMinutes={nowMinutes}
            showLunar={showLunar}
            partitioned={partitioned}
            selectedTaskId={selectedTaskId}
            onSelectTask={onSelectTask}
            onCommitDuration={onCommitDuration}
          />
        )}
      </m.div>

      <AnimatePresence>
        {drawerOpen && (
          <m.div
            key="unscheduled-drawer"
            initial={{ opacity: 0, x: 18 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0, x: 18 }}
            transition={SPRING_DRAWER}
            className="flex w-full shrink-0 md:w-auto"
          >
            <UnscheduledDrawer
              tasks={partitioned.unscheduled}
              selectedTaskId={selectedTaskId}
              onSelectTask={onSelectTask}
            />
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function useCalendarViewModel(isMobile: boolean) {
  const todayIso = useTodayIso();
  const [mode, setMode] = useState<CalendarViewMode>('week');
  const [anchorIso, setAnchorIso] = useState(todayIso);
  const [drawerOpen, setDrawerOpen] = useState(() => !isMobile);
  const [activeDragTask, setActiveDragTask] = useState<TaskEntity | null>(null);
  const [durations, setDurations] = useState<Record<string, number>>(() => loadStoredDurations());

  const selectedTaskId = useAppStore((s) => s.selectedTaskId);
  const setSelectedTaskId = useAppStore((s) => s.setSelectedTaskId);
  const allTasks = useLiveQuery(() => db.tasks.toArray(), [], [] as TaskEntity[]);
  const settings = useLiveQuery(() => db.settings.get(DEFAULT_SETTINGS_ID), [], undefined);
  const weekStart: 0 | 1 = settings?.weekStart ?? 1;
  const showLunar = settings?.showLunarCalendar ?? true;
  const nowMinutes = useNowMinutes();

  const partitioned = useMemo(
    () => partitionCalendarTasks(allTasks, durations),
    [allTasks, durations],
  );

  const handleCommitDuration = useCallback(
    (taskId: string, dateIso: string, startMinutes: number, nextDuration: number) => {
      setDurations((prev) => {
        const next = { ...prev, [taskId]: nextDuration };
        persistStoredDurations(next);
        return next;
      });
      const targetTask = allTasks.find((t) => t.id === taskId);
      void repos
        .updateTask(taskId, {
          startDate: targetTask?.startDate ?? dateIso,
          dueDate: dateIso,
          dueTime: minutesToTime(startMinutes),
          isAllDay: false,
        })
        .then(() => syncController.notifyLocalChange());
    },
    [allTasks],
  );

  const handleDragStart = useCallback((event: DragStartEvent) => {
    const task = event.active.data.current?.task as TaskEntity | undefined;
    setActiveDragTask(task ?? null);
  }, []);

  const handleDragEnd = useCallback((event: DragEndEvent) => {
    setActiveDragTask(null);
    const task = event.active.data.current?.task as TaskEntity | undefined;
    const drop = event.over?.data.current as CalendarDropData | undefined;
    if (task && drop) {
      void applyCalendarDrop(task, drop);
    }
  }, []);

  const handleOpenDay = useCallback((dateIso: string) => {
    setAnchorIso(dateIso);
    setMode('day');
  }, []);

  return {
    todayIso,
    mode,
    setMode,
    anchorIso,
    setAnchorIso,
    drawerOpen,
    setDrawerOpen,
    activeDragTask,
    setActiveDragTask,
    selectedTaskId,
    setSelectedTaskId,
    weekStart,
    showLunar,
    nowMinutes,
    partitioned,
    handleCommitDuration,
    handleDragStart,
    handleDragEnd,
    handleOpenDay,
  };
}

export function CalendarView({
  isMobile = false,
  showSidebarToggle = false,
  onToggleSidebar,
}: CalendarViewProps) {
  const { locale } = useI18n();
  const vm = useCalendarViewModel(isMobile);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 5 } }),
  );

  return (
    <div
      data-testid="v2-calendar-view"
      className="flex min-h-0 flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]"
    >
      <CalendarHeader
        title={formatCalendarHeaderTitle(vm.anchorIso, vm.mode, vm.weekStart, locale)}
        mode={vm.mode}
        drawerOpen={vm.drawerOpen}
        isMobile={isMobile}
        showSidebarToggle={showSidebarToggle}
        onToggleSidebar={onToggleSidebar}
        onChangeMode={vm.setMode}
        onPrev={() => vm.setAnchorIso((prev) => shiftCalendarAnchor(prev, vm.mode, -1))}
        onToday={() => vm.setAnchorIso(vm.todayIso)}
        onNext={() => vm.setAnchorIso((prev) => shiftCalendarAnchor(prev, vm.mode, 1))}
        onToggleDrawer={() => vm.setDrawerOpen((prev) => !prev)}
      />

      <ContextualTipBar tipId="calendar" />

      <DndContext
        sensors={sensors}
        collisionDetection={calendarCollisionDetection}
        onDragStart={vm.handleDragStart}
        onDragEnd={vm.handleDragEnd}
        onDragCancel={() => vm.setActiveDragTask(null)}
      >
        <CalendarMainStage
          mode={vm.mode}
          anchorIso={vm.anchorIso}
          todayIso={vm.todayIso}
          nowMinutes={vm.nowMinutes}
          weekStart={vm.weekStart}
          showLunar={vm.showLunar}
          isMobile={isMobile}
          partitioned={vm.partitioned}
          selectedTaskId={vm.selectedTaskId}
          drawerOpen={vm.drawerOpen}
          onSelectTask={vm.setSelectedTaskId}
          onOpenDay={vm.handleOpenDay}
          onCommitDuration={vm.handleCommitDuration}
        />

        <DragOverlay>
          {vm.activeDragTask && (
            <div
              style={{ boxShadow: 'var(--shadow-elevated)' }}
              className="max-w-[200px] truncate rounded-[var(--radius-sm)] border border-[var(--accent-cobalt)] bg-[var(--bg-elevated)] px-2.5 py-1.5 text-[12px] font-medium text-[var(--text-primary)]"
            >
              {vm.activeDragTask.title}
            </div>
          )}
        </DragOverlay>
      </DndContext>
    </div>
  );
}
