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
import { Menu, PanelLeft, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Button } from '../../../components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../../components/ui/select';
import {
  INBOX_LIST_ID,
  type ListEntity,
  type TagEntity,
  type TaskEntity,
} from '../../../core/types';
import { db, repos } from '../../../db/singleton';
import { useI18n, type TranslationKey } from '../../../i18n';
import { useAppStore } from '../../../state/appStore';
import { syncController } from '../../../sync/syncRuntime';
import { ScrollShadowContainer } from '../../../ui/primitives/ScrollShadowContainer';
import { ContextualTipBar } from '../../onboarding/ContextualTipBar';
import { useTodayIso } from '../../tasks/useTodayIso';
import { QuadrantCard, QuadrantTaskDragPreview } from './QuadrantCard';
import {
  QUADRANT_META,
  classifyTaskQuadrant,
  computeQuadrantDropPatch,
  groupTasksByQuadrant,
  isQuadrantId,
  type QuadrantId,
} from './eisenhowerLogic';

export interface EisenhowerViewProps {
  showSidebarToggle?: boolean | undefined;
  onToggleSidebar?: (() => void) | undefined;
  isMobile?: boolean | undefined;
}

interface UrgentWindowOption {
  readonly days: number;
  readonly labelKey: TranslationKey;
}

const URGENT_WINDOW_OPTIONS: readonly UrgentWindowOption[] = [
  { days: 0, labelKey: 'eisenhower.window.today' },
  { days: 2, labelKey: 'eisenhower.window.days2' },
  { days: 7, labelKey: 'eisenhower.window.days7' },
] as const;

const detectQuadrantCollision: CollisionDetection = (args) => {
  const pointerHits = pointerWithin(args);
  if (pointerHits.length > 0) return pointerHits;
  return closestCenter(args);
};

function EisenhowerHeader({
  totalCount,
  showSidebarToggle,
  onToggleSidebar,
  isMobile,
}: {
  totalCount: number;
  showSidebarToggle: boolean;
  onToggleSidebar?: (() => void) | undefined;
  isMobile: boolean;
}) {
  const { t } = useI18n();
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 md:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        {showSidebarToggle && onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            aria-label={t('eisenhower.toggleSidebar')}
            data-testid="sidebar-toggle"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            {isMobile ? <Menu className="h-4 w-4" /> : <PanelLeft className="h-4 w-4" />}
          </button>
        )}
        <h1 className="truncate text-[18px] leading-6 font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-[20px] md:leading-7">
          {t('eisenhower.title')}
        </h1>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <div className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 py-1">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--accent-ice)]" />
          <span
            data-testid="eisenhower-total-count"
            className="tabular-readout text-[12px] font-medium text-[var(--text-primary)]"
          >
            {totalCount}
          </span>
        </div>
      </div>
    </header>
  );
}

const ALL_FILTER_VALUE = '__all__';

function EisenhowerSelectFilters({
  lists,
  tags,
  listId,
  tagId,
  onChangeListId,
  onChangeTagId,
}: {
  lists: readonly ListEntity[];
  tags: readonly TagEntity[];
  listId: string | null;
  tagId: string | null;
  onChangeListId: (listId: string | null) => void;
  onChangeTagId: (tagId: string | null) => void;
}) {
  const { t } = useI18n();
  const activeLists = lists.filter((list) => !list.archived);
  const hasFilter = listId !== null || tagId !== null;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={listId ?? ALL_FILTER_VALUE}
        onValueChange={(value) => onChangeListId(value === ALL_FILTER_VALUE ? null : value)}
      >
        <SelectTrigger
          aria-label={t('eisenhower.filter.listAria')}
          data-testid="eisenhower-list-filter"
          className="h-7 w-auto min-w-[104px] bg-[var(--bg-canvas)] px-2 text-[12px]"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_FILTER_VALUE}>{t('eisenhower.filter.allLists')}</SelectItem>
          <SelectItem value={INBOX_LIST_ID}>{t('eisenhower.filter.inbox')}</SelectItem>
          {activeLists.map((list) => (
            <SelectItem key={list.id} value={list.id}>
              {list.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select
        value={tagId ?? ALL_FILTER_VALUE}
        onValueChange={(value) => onChangeTagId(value === ALL_FILTER_VALUE ? null : value)}
      >
        <SelectTrigger
          aria-label={t('eisenhower.filter.tagAria')}
          data-testid="eisenhower-tag-filter"
          className="h-7 w-auto min-w-[100px] bg-[var(--bg-canvas)] px-2 text-[12px]"
        >
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={ALL_FILTER_VALUE}>{t('eisenhower.filter.allTags')}</SelectItem>
          {tags.map((tag) => (
            <SelectItem key={tag.id} value={tag.id}>
              #{tag.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {hasFilter && (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          data-testid="eisenhower-clear-filter"
          onClick={() => {
            onChangeListId(null);
            onChangeTagId(null);
          }}
          className="h-7 gap-1 px-2 text-[11px]"
        >
          <X className="h-3 w-3" aria-hidden="true" />
          {t('eisenhower.filter.clear')}
        </Button>
      )}
    </div>
  );
}

function EisenhowerFilterBar({
  lists,
  tags,
  listId,
  tagId,
  urgentWindowDays,
  onChangeListId,
  onChangeTagId,
  onChangeUrgentWindow,
}: {
  lists: readonly ListEntity[];
  tags: readonly TagEntity[];
  listId: string | null;
  tagId: string | null;
  urgentWindowDays: number;
  onChangeListId: (listId: string | null) => void;
  onChangeTagId: (tagId: string | null) => void;
  onChangeUrgentWindow: (days: number) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-4 py-2 md:px-6">
      <EisenhowerSelectFilters
        lists={lists}
        tags={tags}
        listId={listId}
        tagId={tagId}
        onChangeListId={onChangeListId}
        onChangeTagId={onChangeTagId}
      />

      <div
        role="group"
        aria-label={t('eisenhower.window.ariaLabel')}
        className="inline-flex items-center rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-canvas)] p-0.5"
      >
        {URGENT_WINDOW_OPTIONS.map((option) => {
          const active = urgentWindowDays === option.days;
          return (
            <button
              key={option.days}
              type="button"
              data-testid={`urgent-window-${option.days}`}
              aria-pressed={active}
              onClick={() => onChangeUrgentWindow(option.days)}
              className={`tabular-readout rounded-[var(--radius-xs)] px-2 py-0.5 text-[11px] font-medium transition-colors duration-[var(--dur-fast)] ${
                active
                  ? 'bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)]'
                  : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
              }`}
            >
              {t(option.labelKey)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

async function moveTaskToQuadrant(
  task: TaskEntity,
  event: DragEndEvent,
  todayIso: string,
  urgentWindowDays: number,
): Promise<void> {
  const { over } = event;
  if (!over) return;
  const targetId = String(over.id);
  if (!isQuadrantId(targetId)) return;
  const currentQuadrant = classifyTaskQuadrant(task, todayIso, urgentWindowDays);
  if (currentQuadrant === targetId) return;

  const patch = computeQuadrantDropPatch(targetId, todayIso, task, urgentWindowDays);
  await repos.updateTask(task.id, patch);
  syncController.notifyLocalChange();
}

interface EisenhowerMatrixGridProps {
  grouped: Record<QuadrantId, TaskEntity[]>;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
  selectedTaskId: string | null;
  activeTask: TaskEntity | null;
  activeTaskQuadrant: QuadrantId | null;
  onSelectTask: (taskId: string) => void;
  onDragStart: (event: DragStartEvent) => void;
  onDragCancel: () => void;
  onDragEnd: (event: DragEndEvent) => void;
}

function EisenhowerMatrixGrid({
  grouped,
  tagMap,
  todayIso,
  selectedTaskId,
  activeTask,
  activeTaskQuadrant,
  onSelectTask,
  onDragStart,
  onDragCancel,
  onDragEnd,
}: EisenhowerMatrixGridProps) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
  );

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={detectQuadrantCollision}
      onDragStart={onDragStart}
      onDragCancel={onDragCancel}
      onDragEnd={onDragEnd}
    >
      <ScrollShadowContainer
        shadowSize="md"
        scrollClassName="grid grid-cols-1 gap-3 p-3 md:grid-cols-2 md:grid-rows-2 md:overflow-hidden md:p-4"
      >
        {QUADRANT_META.map((meta) => (
          <QuadrantCard
            key={meta.id}
            meta={meta}
            tasks={grouped[meta.id]}
            tagMap={tagMap}
            todayIso={todayIso}
            selectedTaskId={selectedTaskId}
            isDropHighlighted={activeTaskQuadrant !== null && activeTaskQuadrant !== meta.id}
            onSelectTask={onSelectTask}
          />
        ))}
      </ScrollShadowContainer>

      <DragOverlay>
        {activeTask ? (
          <QuadrantTaskDragPreview task={activeTask} tagMap={tagMap} todayIso={todayIso} />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}

export function EisenhowerView({
  showSidebarToggle = false,
  onToggleSidebar,
  isMobile = false,
}: EisenhowerViewProps) {
  const { t } = useI18n();
  const [listId, setListId] = useState<string | null>(null);
  const [tagId, setTagId] = useState<string | null>(null);
  const [urgentWindowDays, setUrgentWindowDays] = useState<number>(2);
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);

  const selectedTaskId = useAppStore((s) => s.selectedTaskId);
  const setSelectedTaskId = useAppStore((s) => s.setSelectedTaskId);

  const allTasks = useLiveQuery(() => db.tasks.toArray(), [], [] as TaskEntity[]);
  const lists = useLiveQuery(() => repos.listLists(), [], [] as ListEntity[]);
  const tags = useLiveQuery(() => repos.listTags(), [], [] as TagEntity[]);

  const todayIso = useTodayIso();
  const tagMap = useMemo(() => new Map(tags.map((tag) => [tag.id, tag])), [tags]);

  const grouped = useMemo(
    () => groupTasksByQuadrant(allTasks, todayIso, { listId, tagId, urgentWindowDays }),
    [allTasks, todayIso, listId, tagId, urgentWindowDays],
  );

  const totalCount = grouped.q1.length + grouped.q2.length + grouped.q3.length + grouped.q4.length;
  const activeTask = activeTaskId ? (allTasks.find((t) => t.id === activeTaskId) ?? null) : null;
  const activeTaskQuadrant = activeTask
    ? classifyTaskQuadrant(activeTask, todayIso, urgentWindowDays)
    : null;

  const handleDragEnd = (event: DragEndEvent) => {
    const task = allTasks.find((t) => t.id === String(event.active.id));
    setActiveTaskId(null);
    if (!task) return;
    void moveTaskToQuadrant(task, event, todayIso, urgentWindowDays);
  };

  return (
    <section
      aria-label={t('eisenhower.viewAria')}
      data-testid="v2-eisenhower-view"
      className="flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {!isMobile && (
        <EisenhowerHeader
          totalCount={totalCount}
          showSidebarToggle={showSidebarToggle}
          onToggleSidebar={onToggleSidebar}
          isMobile={isMobile}
        />
      )}

      <EisenhowerFilterBar
        lists={lists}
        tags={tags}
        listId={listId}
        tagId={tagId}
        urgentWindowDays={urgentWindowDays}
        onChangeListId={setListId}
        onChangeTagId={setTagId}
        onChangeUrgentWindow={setUrgentWindowDays}
      />

      <ContextualTipBar tipId="eisenhower" />

      <EisenhowerMatrixGrid
        grouped={grouped}
        tagMap={tagMap}
        todayIso={todayIso}
        selectedTaskId={selectedTaskId}
        activeTask={activeTask}
        activeTaskQuadrant={activeTaskQuadrant}
        onSelectTask={setSelectedTaskId}
        onDragStart={(event) => setActiveTaskId(String(event.active.id))}
        onDragCancel={() => setActiveTaskId(null)}
        onDragEnd={handleDragEnd}
      />
    </section>
  );
}
