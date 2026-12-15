import {
  DndContext,
  DragOverlay,
  PointerSensor,
  TouchSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Button } from '../../components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  DEFAULT_PM_THRESHOLD_HOUR,
  DEFAULT_SETTINGS_ID,
  type TagEntity,
  type TaskEntity,
} from '../../core/types';
import type { SmartViewType } from '../../db/repositories';
import { db, repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import { PullToSyncIndicator } from '../../ui/gestures/PullToSyncIndicator';
import { triggerPullToSync } from '../../ui/gestures/pullToSyncLogic';
import { usePullToSync } from '../../ui/gestures/usePullToSync';
import { EASE_ENTER } from '../../ui/motion/presets';
import { toggleAndPersistTheme } from '../../ui/motion/themeTransition';
import { ScrollShadowContainer } from '../../ui/primitives/ScrollShadowContainer';
import { TaskEmptyOnboarding } from '../onboarding/TaskEmptyOnboarding';
import { QuickAddBar } from './QuickAddBar';
import { TaskGroupSection } from './TaskGroupSection';
import { TaskListHeader } from './TaskListHeader';
import { TaskRow, TaskRowDragOverlay } from './TaskRow';
import { TASK_DROP_ANIMATION, detectTaskListCollision, restrictToVerticalAxis } from './taskDnd';
import { buildTaskGroups, getViewTitle, type TaskSortBy } from './taskQueries';
import { useTaskListDnd } from './useTaskListDnd';
import { useTodayIso } from './useTodayIso';

interface TaskListViewProps {
  isMobile?: boolean | undefined;
  onToggleSidebar?: (() => void) | undefined;
  showSidebarToggle?: boolean | undefined;
  quickAddInputRef?: React.RefObject<HTMLInputElement | null> | undefined;
  onVisibleTasksChange?: ((tasks: TaskEntity[]) => void) | undefined;
}

function ArchiveControlsBar({
  currentYear,
  selectedYear,
  onSelectYear,
  onLoad,
}: {
  currentYear: number;
  selectedYear: number;
  onSelectYear: (year: number) => void;
  onLoad: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={String(selectedYear)} onValueChange={(value) => onSelectYear(Number(value))}>
        <SelectTrigger
          aria-label={t('tasks.archive.yearAria')}
          className="tabular-readout w-24 text-[12px]"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {[currentYear, currentYear - 1, currentYear - 2].map((y) => (
            <SelectItem key={y} value={String(y)} className="tabular-readout text-[12px]">
              {y}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Button
        type="button"
        variant="secondary"
        data-testid="load-archive-btn"
        onClick={onLoad}
        className="tabular-readout text-[12px]"
      >
        <Archive className="h-3.5 w-3.5 text-[var(--accent-cobalt)]" />
        {t('tasks.archive.loadBtn', { year: selectedYear })}
      </Button>
    </div>
  );
}

function CompletedArchiveSection({
  tagMap,
  todayIso,
  selectedTaskId,
  onSelectTask,
}: {
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
  selectedTaskId: string | null;
  onSelectTask: (id: string) => void;
}) {
  const { t } = useI18n();
  const [currentYear] = useState(() => new Date().getFullYear());
  const [selectedYear, setSelectedYear] = useState(currentYear);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [archivedByYear, setArchivedByYear] = useState<Record<number, TaskEntity[]>>({});
  const timerRef = useRef<number | null>(null);

  const handleLoad = async () => {
    setErrorMsg(null);
    timerRef.current = window.setTimeout(() => setShowSkeleton(true), 150);
    try {
      const loaded = await syncController.loadArchiveYear(selectedYear);
      setArchivedByYear((prev) => ({ ...prev, [selectedYear]: loaded }));
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : t('tasks.archive.loadFailed'));
    } finally {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      setShowSkeleton(false);
    }
  };

  const archiveTasks = Object.values(archivedByYear).flat();

  return (
    <>
      <div className="border-t border-[var(--border-subtle)] px-4 py-4 md:px-6">
        <ArchiveControlsBar
          currentYear={currentYear}
          selectedYear={selectedYear}
          onSelectYear={setSelectedYear}
          onLoad={() => void handleLoad()}
        />

        <AnimatePresence>
          {showSkeleton && (
            <m.div
              key="archive-skeleton"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.14, ease: EASE_ENTER }}
              className="mt-3 space-y-2"
              aria-label={t('tasks.archive.loadingAria')}
            >
              <div className="h-9 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-skeleton)]" />
              <div className="h-9 animate-pulse rounded-[var(--radius-sm)] bg-[var(--bg-skeleton)]" />
            </m.div>
          )}
        </AnimatePresence>
        {errorMsg && <p className="mt-2 text-[12px] text-[var(--status-danger)]">{errorMsg}</p>}
      </div>

      {archiveTasks.length > 0 && (
        <m.ul
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.18, ease: EASE_ENTER }}
          className="m-0 list-none border-t border-[var(--border-subtle)] p-0"
        >
          {archiveTasks.map((task) => (
            <TaskRow
              key={`arch-${task.id}`}
              task={task}
              tagMap={tagMap}
              todayIso={todayIso}
              selected={selectedTaskId === task.id}
              sortableEnabled={false}
              swipeEnabled={false}
              viewMode="completed"
              onSelect={onSelectTask}
            />
          ))}
        </m.ul>
      )}
    </>
  );
}

const EMPTY_TASKS: TaskEntity[] = [];

function useTaskListState(sortByOverride: TaskSortBy) {
  const { locale } = useI18n();
  const activeView = useAppStore((s) => s.activeView);
  const activeListId = useAppStore((s) => s.activeListId);
  const activeTagId = useAppStore((s) => s.activeTagId);
  const liveTasks = useLiveQuery(() => db.tasks.toArray(), []);
  const allTasks = liveTasks ?? EMPTY_TASKS;
  const lists = useLiveQuery(() => repos.listLists(), [], []);
  const tags = useLiveQuery(() => repos.listTags(), [], []);
  const settings = useLiveQuery(() => db.settings.get(DEFAULT_SETTINGS_ID), [], undefined);
  const todayIso = useTodayIso();
  const activeList = lists.find((l) => l.id === activeListId);
  const effectiveSortBy = activeList ? activeList.sortBy : sortByOverride;

  const { groups, flatTasks } = useMemo(
    () =>
      buildTaskGroups(
        allTasks,
        lists,
        {
          activeView,
          activeListId,
          activeTagId,
          todayIso,
          showOverdueInToday: settings?.showOverdueInToday ?? true,
          sortBy: effectiveSortBy,
        },
        locale,
      ),
    [
      activeListId,
      activeTagId,
      activeView,
      allTasks,
      effectiveSortBy,
      lists,
      locale,
      settings?.showOverdueInToday,
      todayIso,
    ],
  );

  const tagMap = useMemo(() => new Map(tags.map((t) => [t.id, t])), [tags]);
  return {
    activeView,
    activeListId,
    activeTagId,
    activeList,
    lists,
    tags,
    tagMap,
    settings,
    todayIso,
    effectiveSortBy,
    groups,
    flatTasks,
    totalTaskCount: liveTasks ? liveTasks.length : null,
  };
}

function TaskListScrollBody({
  state,
  effectiveView,
  sortableEnabled,
  swipeEnabled,
  isMobile,
}: {
  state: ReturnType<typeof useTaskListState>;
  effectiveView: SmartViewType;
  sortableEnabled: boolean;
  swipeEnabled: boolean;
  isMobile: boolean;
}) {
  const selectedTaskId = useAppStore((s) => s.selectedTaskId);
  const setSelectedTaskId = useAppStore((s) => s.setSelectedTaskId);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const pull = usePullToSync({ enabled: isMobile, scrollRef, onTrigger: triggerPullToSync });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );
  const dnd = useTaskListDnd(state.groups);

  const viewKey = `${effectiveView}:${state.activeListId ?? ''}:${state.activeTagId ?? ''}`;

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detectTaskListCollision}
      modifiers={[restrictToVerticalAxis]}
      onDragStart={dnd.handleDragStart}
      onDragOver={dnd.handleDragOver}
      onDragEnd={dnd.handleDragEnd}
      onDragCancel={dnd.handleDragCancel}
    >
      <ScrollShadowContainer scrollRef={scrollRef} testId="task-list-scroll" shadowSize="md">
        {isMobile && <PullToSyncIndicator {...pull} />}
        <m.div
          key={viewKey}
          initial={{ opacity: 0.55, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: EASE_ENTER }}
        >
          {dnd.displayedGroups.map((group) => (
            <TaskGroupSection
              key={group.id}
              group={group}
              tagMap={state.tagMap}
              todayIso={state.todayIso}
              selectedTaskId={selectedTaskId}
              sortableEnabled={sortableEnabled}
              swipeEnabled={swipeEnabled}
              viewMode={effectiveView}
              activeTaskId={dnd.activeTaskId}
              sourceGroupId={dnd.sourceGroupId}
              onSelectTask={setSelectedTaskId}
            />
          ))}

          {state.flatTasks.length === 0 && (
            <TaskEmptyOnboarding
              effectiveView={effectiveView}
              totalTaskCount={state.totalTaskCount}
              isMobile={isMobile}
            />
          )}

          {effectiveView === 'completed' && (
            <CompletedArchiveSection
              tagMap={state.tagMap}
              todayIso={state.todayIso}
              selectedTaskId={selectedTaskId}
              onSelectTask={setSelectedTaskId}
            />
          )}
        </m.div>
      </ScrollShadowContainer>

      <DragOverlay dropAnimation={TASK_DROP_ANIMATION}>
        {dnd.activeTask ? (
          <TaskRowDragOverlay
            task={dnd.activeTask}
            tagMap={state.tagMap}
            todayIso={state.todayIso}
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export function TaskListView({
  isMobile = false,
  onToggleSidebar,
  showSidebarToggle = false,
  quickAddInputRef,
  onVisibleTasksChange,
}: TaskListViewProps) {
  const { locale } = useI18n();
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const [sortByOverride, setSortByOverride] = useState<TaskSortBy>('manual');
  const state = useTaskListState(sortByOverride);

  useEffect(() => {
    onVisibleTasksChange?.(state.flatTasks);
  }, [onVisibleTasksChange, state.flatTasks]);

  const effectiveView: SmartViewType =
    state.activeListId || state.activeTagId ? 'all' : state.activeView;
  const sortableEnabled =
    state.effectiveSortBy === 'manual' &&
    effectiveView !== 'completed' &&
    effectiveView !== 'trash';
  const swipeEnabled =
    (isMobile || (state.settings?.enableSwipeGestures ?? true)) && effectiveView !== 'trash';

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      <TaskListHeader
        title={getViewTitle(state, state.lists, state.tags, locale)}
        activeCount={state.flatTasks.length}
        sortBy={state.effectiveSortBy}
        showSort={effectiveView !== 'completed' && effectiveView !== 'trash'}
        resolvedTheme={resolvedTheme}
        onChangeSort={(nextSort) => {
          if (state.activeList) {
            void repos
              .updateList(state.activeList.id, { sortBy: nextSort })
              .then(() => syncController.notifyLocalChange());
          } else {
            setSortByOverride(nextSort);
          }
        }}
        onToggleTheme={(e) => toggleAndPersistTheme(e)}
        onToggleSidebar={onToggleSidebar}
        showSidebarToggle={showSidebarToggle}
        isMobile={isMobile}
      />

      {!isMobile && effectiveView !== 'completed' && effectiveView !== 'trash' && (
        <QuickAddBar
          activeView={state.activeView}
          activeListId={state.activeListId}
          activeTagId={state.activeTagId}
          defaultListId={state.settings?.defaultListId ?? 'inbox'}
          pmThresholdHour={state.settings?.pmThresholdHour ?? DEFAULT_PM_THRESHOLD_HOUR}
          lists={state.lists}
          tags={state.tags}
          firstSortOrder={state.flatTasks[0]?.sortOrder ?? null}
          inputRef={quickAddInputRef}
        />
      )}

      <TaskListScrollBody
        state={state}
        effectiveView={effectiveView}
        sortableEnabled={sortableEnabled}
        swipeEnabled={swipeEnabled}
        isMobile={isMobile}
      />
    </div>
  );
}
