import { useDroppable } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { ChevronRight } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';
import type { TagEntity } from '../../core/types';
import type { SmartViewType } from '../../db/repositories';
import { useI18n } from '../../i18n';
import { EASE_ENTER } from '../../ui/motion/presets';
import { RollingNumber } from '../../ui/motion/RollingNumber';
import { TaskRow } from './TaskRow';
import { postponeOverdueToToday } from './taskActions';
import { toGroupDroppableId } from './taskDnd';
import type { TaskGroup } from './taskQueries';

interface TaskGroupSectionProps {
  group: TaskGroup;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
  selectedTaskId: string | null;
  sortableEnabled: boolean;
  swipeEnabled: boolean;
  viewMode: SmartViewType;
  activeTaskId: string | null;
  sourceGroupId: string | null;
  onSelectTask: (id: string) => void;
}

function TaskGroupHeader({
  group,
  todayIso,
  collapsed,
  isDropTargetActive,
  onToggleCollapse,
}: {
  group: TaskGroup;
  todayIso: string;
  collapsed: boolean;
  isDropTargetActive: boolean;
  onToggleCollapse: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      className={`sticky top-0 z-10 flex items-center justify-between border-b px-4 py-1.5 transition-colors duration-[var(--dur-fast)] md:px-6 ${
        isDropTargetActive
          ? 'border-[var(--accent-cobalt)] bg-[var(--accent-subtle)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
      }`}
    >
      <button
        type="button"
        onClick={onToggleCollapse}
        className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
      >
        <ChevronRight
          className={`h-3.5 w-3.5 transition-transform duration-[160ms] ease-[var(--ease-standard)] ${
            collapsed ? '' : 'rotate-90'
          }`}
        />
        <span className={group.isOverdue ? 'text-[var(--date-overdue)]' : ''}>{group.title}</span>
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
          {t('tasks.group.postponeToday')}
        </button>
      )}
    </div>
  );
}

export function TaskGroupSection({
  group,
  tagMap,
  todayIso,
  selectedTaskId,
  sortableEnabled,
  swipeEnabled,
  viewMode,
  activeTaskId,
  sourceGroupId,
  onSelectTask,
}: TaskGroupSectionProps) {
  const { t } = useI18n();
  const [collapsed, setCollapsed] = useState(false);
  const { isOver, setNodeRef } = useDroppable({
    id: toGroupDroppableId(group.id),
    disabled: !sortableEnabled || !group.dropPatch,
  });

  const isDraggingAny = activeTaskId !== null;
  const hasActiveTaskInGroup =
    activeTaskId !== null && group.tasks.some((task) => task.id === activeTaskId);
  const isDropTargetActive =
    isDraggingAny &&
    Boolean(group.dropPatch) &&
    sourceGroupId !== group.id &&
    (isOver || hasActiveTaskInGroup);

  return (
    <m.section
      ref={setNodeRef}
      data-testid={`task-group-${group.id}`}
      aria-label={group.title || t('tasks.group.listAria')}
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.16, ease: EASE_ENTER }}
    >
      {group.title && (
        <TaskGroupHeader
          group={group}
          todayIso={todayIso}
          collapsed={collapsed}
          isDropTargetActive={isDropTargetActive}
          onToggleCollapse={() => setCollapsed((prev) => !prev)}
        />
      )}

      <div
        className={`grid transition-[grid-template-rows] duration-[200ms] ease-[var(--ease-standard)] ${
          collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'
        }`}
      >
        <SortableContext
          id={group.id}
          items={group.tasks.map((task) => task.id)}
          strategy={verticalListSortingStrategy}
        >
          <ul className="m-0 list-none overflow-hidden p-0">
            {group.tasks.map((task) => (
              <TaskRow
                key={task.id}
                task={task}
                tagMap={tagMap}
                todayIso={todayIso}
                selected={selectedTaskId === task.id}
                sortableEnabled={sortableEnabled && !collapsed}
                swipeEnabled={swipeEnabled}
                viewMode={viewMode}
                onSelect={onSelectTask}
              />
            ))}
            {group.tasks.length === 0 &&
              isDraggingAny &&
              Boolean(group.dropPatch) &&
              !collapsed && (
                <li
                  data-testid={`task-group-drop-hint-${group.id}`}
                  className={`flex h-10 items-center justify-center border-b border-dashed text-[12px] transition-colors ${
                    isDropTargetActive
                      ? 'border-[var(--accent-cobalt)] bg-[var(--accent-subtle)] text-[var(--accent-cobalt)]'
                      : 'border-[var(--border-subtle)] text-[var(--text-muted)]'
                  }`}
                >
                  {t('tasks.group.dropHere')}
                </li>
              )}
          </ul>
        </SortableContext>
      </div>
    </m.section>
  );
}
