import {
  DndContext,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { useLiveQuery } from 'dexie-react-hooks';
import { Archive, ChevronRight } from 'lucide-react';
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
import { generateKeyBetween } from '../../core/fractionalIndex';
import {
  DEFAULT_PM_THRESHOLD_HOUR,
  DEFAULT_SETTINGS_ID,
  type TagEntity,
  type TaskEntity,
} from '../../core/types';
import type { SmartViewType } from '../../db/repositories';
import { db, repos } from '../../db/singleton';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import { PullToSyncIndicator } from '../../ui/gestures/PullToSyncIndicator';
import { triggerPullToSync } from '../../ui/gestures/pullToSyncLogic';
import { usePullToSync } from '../../ui/gestures/usePullToSync';
import { EASE_ENTER } from '../../ui/motion/presets';
import { RollingNumber } from '../../ui/motion/RollingNumber';
import { toggleAndPersistTheme } from '../../ui/motion/themeTransition';
import { ScrollShadowContainer } from '../../ui/primitives/ScrollShadowContainer';
import { TaskEmptyOnboarding } from '../onboarding/TaskEmptyOnboarding';
import { QuickAddBar } from './QuickAddBar';
import { TaskListHeader } from './TaskListHeader';
import { TaskRow } from './TaskRow';
import { postponeOverdueToToday } from './taskActions';
import { useTodayIso } from './useTodayIso';
import { buildTaskGroups, getViewTitle, type TaskGroup, type TaskSortBy } from './taskQueries';

interface TaskListViewProps {
  isMobile?: boolean | undefined;
  onToggleSidebar?: (() => void) | undefined;
  showSidebarToggle?: boolean | undefined;
  quickAddInputRef?: React.RefObject<HTMLInputElement | null> | undefined;
  onVisibleTasksChange?: ((tasks: TaskEntity[]) => void) | undefined;
}

function TaskGroupSection({
  group,
  tagMap,
  todayIso,
  selectedTaskId,
  sortableEnabled,
  swipeEnabled,
  viewMode,
  onSelectTask,
}: {
  group: TaskGroup;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
  selectedTaskId: string | null;
  sortableEnabled: boolean;
  swipeEnabled: boolean;
  viewMode: SmartViewType;
  onSelectTask: (id: string) => void;
}) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <m.section
      aria-label={group.title || '任务列表'}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: EASE_ENTER }}
    >
      {group.title && (
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-1.5 md:px-6">
          <button
            type="button"
            onClick={() => setCollapsed((prev) => !prev)}
            className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ChevronRight
              className={`h-3.5 w-3.5 transition-transform duration-[160ms] ease-[var(--ease-standard)] ${
                collapsed ? '' : 'rotate-90'
              }`}
            />
            <span className={group.isOverdue ? 'text-[var(--date-overdue)]' : ''}>
              {group.title}
            </span>
            <RollingNumber
              value={group.tasks.length}
              className="text-[11px] text-[var(--text-muted)]"
            />
          </button>

          {group.isOverdue && group.tasks.length > 0 && (
            <button
              type="button"
              data-testid="postpone-overdue-btn"
              onClick={() => void postponeOverdueToToday(group.tasks, todayIso)}
              className="rounded-[var(--radius-xs)] bg-[var(--accent-subtle)] px-2 py-0.5 text-[11px] font-medium text-[var(--accent-cobalt)] transition-[opacity,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:opacity-85 active:scale-95"
            >
              顺延到今天
            </button>
          )}
        </div>
      )}

      <div
        className={`grid transition-[grid-template-rows] duration-[200ms] ease-[var(--ease-standard)] ${
          collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'
        }`}
      >
        <ul className="m-0 list-none overflow-hidden p-0">
          {group.tasks.map((task) => (
            <TaskRow
              key={task.id}
              task={task}
              tagMap={tagMap}
              todayIso={todayIso}
              selected={selectedTaskId === task.id}
              sortableEnabled={sortableEnabled}
              swipeEnabled={swipeEnabled}
              viewMode={viewMode}
              onSelect={onSelectTask}
            />
          ))}
        </ul>
      </div>
    </m.section>
  );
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
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select value={String(selectedYear)} onValueChange={(value) => onSelectYear(Number(value))}>
        <SelectTrigger aria-label="选择归档年份" className="tabular-readout w-24 text-[12px]">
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
        加载历史归档 ({selectedYear})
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
      setErrorMsg(err instanceof Error ? err.message : '加载归档失败');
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
              aria-label="加载历史归档中"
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

async function reorderVisibleTask(flatTasks: readonly TaskEntity[], event: DragEndEvent) {
  const { active, over } = event;
  if (!over || active.id === over.id) return;
  const oldIndex = flatTasks.findIndex((t) => t.id === active.id);
  const newIndex = flatTasks.findIndex((t) => t.id === over.id);
  if (oldIndex < 0 || newIndex < 0) return;

  const remaining = flatTasks.filter((t) => t.id !== active.id);
  const prev = newIndex > 0 ? remaining[newIndex - 1]?.sortOrder : null;
  const next = newIndex < remaining.length ? remaining[newIndex]?.sortOrder : null;
  await repos.updateTask(String(active.id), {
    sortOrder: generateKeyBetween(prev ?? null, next ?? null),
  });
  syncController.notifyLocalChange();
}

const EMPTY_TASKS: TaskEntity[] = [];

function useTaskListState(sortByOverride: TaskSortBy) {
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
      buildTaskGroups(allTasks, lists, {
        activeView,
        activeListId,
        activeTagId,
        todayIso,
        showOverdueInToday: settings?.showOverdueInToday ?? true,
        sortBy: effectiveSortBy,
      }),
    [
      activeListId,
      activeTagId,
      activeView,
      allTasks,
      effectiveSortBy,
      lists,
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

  const viewKey = `${effectiveView}:${state.activeListId ?? ''}:${state.activeTagId ?? ''}`;

  return (
    <ScrollShadowContainer scrollRef={scrollRef} testId="task-list-scroll" shadowSize="md">
      {isMobile && <PullToSyncIndicator {...pull} />}
      <m.div
        key={viewKey}
        initial={{ opacity: 0.55, y: 4 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.16, ease: EASE_ENTER }}
      >
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(event) => void reorderVisibleTask(state.flatTasks, event)}
        >
          <SortableContext
            items={state.flatTasks.map((t) => t.id)}
            strategy={verticalListSortingStrategy}
          >
            {state.groups.map((group) => (
              <TaskGroupSection
                key={group.id}
                group={group}
                tagMap={state.tagMap}
                todayIso={state.todayIso}
                selectedTaskId={selectedTaskId}
                sortableEnabled={sortableEnabled}
                swipeEnabled={swipeEnabled}
                viewMode={effectiveView}
                onSelectTask={setSelectedTaskId}
              />
            ))}
          </SortableContext>
        </DndContext>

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
  );
}

export function TaskListView({
  isMobile = false,
  onToggleSidebar,
  showSidebarToggle = false,
  quickAddInputRef,
  onVisibleTasksChange,
}: TaskListViewProps) {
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
        title={getViewTitle(state, state.lists, state.tags)}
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
