import { useDraggable, useDroppable } from '@dnd-kit/core';
import { ChevronDown, GripVertical, Pin, Repeat } from 'lucide-react';
import { useState } from 'react';
import type { TagEntity, TaskEntity } from '../../../core/types';
import { useI18n } from '../../../i18n';
import { RollingNumber } from '../../../ui/motion/RollingNumber';
import { resolvePaletteColor } from '../../../ui/palette';
import { PriorityCheckbox } from '../../../ui/primitives/PriorityCheckbox';
import { ScrollShadowContainer } from '../../../ui/primitives/ScrollShadowContainer';
import { completeTaskWithRepeatAndUndo } from '../../tasks/taskActions';
import { formatRelativeDue } from '../../tasks/taskDateUtils';
import type { QuadrantMeta } from './eisenhowerLogic';

interface QuadrantTaskMetaProps {
  task: TaskEntity;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
}

function QuadrantTaskMeta({ task, tagMap, todayIso }: QuadrantTaskMetaProps) {
  useI18n();
  const activeSubtasks = task.subtasks.filter((sub) => sub.deletedAt === null);
  const doneSubtasks = activeSubtasks.filter((sub) => sub.completed).length;
  const due = formatRelativeDue(task.dueDate, task.dueTime, todayIso);
  const dueToneClass =
    due.tone === 'overdue'
      ? 'text-[var(--date-overdue)]'
      : due.tone === 'today'
        ? 'text-[var(--date-today)]'
        : 'text-[var(--date-future)]';

  return (
    <div className="flex shrink-0 items-center gap-1.5">
      {task.tags.slice(0, 1).map((tagId) => {
        const tag = tagMap.get(tagId);
        if (!tag) return null;
        return (
          <span
            key={tag.id}
            className="hidden items-center gap-1 rounded-[var(--radius-xs)] bg-[var(--bg-hover)] px-1.5 py-0.5 text-[11px] text-[var(--text-secondary)] sm:inline-flex"
          >
            <span
              aria-hidden="true"
              className="h-1.5 w-1.5 rounded-full"
              style={{ backgroundColor: resolvePaletteColor(tag.color) }}
            />
            {tag.name}
          </span>
        );
      })}
      {activeSubtasks.length > 0 && (
        <span className="tabular-readout text-[11px] font-medium text-[var(--text-muted)]">
          {doneSubtasks}/{activeSubtasks.length}
        </span>
      )}
      {task.repeatRule && <Repeat className="h-3 w-3 text-[var(--text-muted)]" />}
      {task.isPinned && <Pin className="h-3 w-3 text-[var(--accent-cobalt)]" />}
      {due.text && (
        <span className={`tabular-readout text-[11px] font-medium ${dueToneClass}`}>
          {due.text}
        </span>
      )}
    </div>
  );
}

export function QuadrantTaskDragPreview({
  task,
  tagMap,
  todayIso,
}: {
  task: TaskEntity;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
}) {
  return (
    <div
      style={{ boxShadow: 'var(--shadow-elevated)' }}
      className="flex min-h-[40px] scale-[1.015] items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2.5 py-1.5"
    >
      <GripVertical className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
      <PriorityCheckbox
        checked={task.status === 'completed'}
        priority={task.priority}
        onChange={() => undefined}
        disabled
      />
      <span className="min-w-0 flex-1 truncate text-[13px] leading-5 text-[var(--text-primary)]">
        {task.title}
      </span>
      <QuadrantTaskMeta task={task} tagMap={tagMap} todayIso={todayIso} />
    </div>
  );
}

interface DraggableQuadrantTaskProps {
  task: TaskEntity;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
  selected: boolean;
  onSelect: (taskId: string) => void;
}

function DraggableQuadrantTask({
  task,
  tagMap,
  todayIso,
  selected,
  onSelect,
}: DraggableQuadrantTaskProps) {
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: task.id,
  });

  return (
    <li className="border-b border-[var(--border-subtle)] last:border-b-0">
      <div
        ref={setNodeRef}
        {...listeners}
        data-testid={`quadrant-task-${task.id}`}
        onClick={() => onSelect(task.id)}
        className={`group flex min-h-[42px] cursor-grab items-center gap-1 px-2 py-1 text-left transition-colors duration-[var(--dur-instant)] active:cursor-grabbing ${
          selected ? 'bg-[var(--bg-selected)]' : 'hover:bg-[var(--bg-hover)]'
        } ${isDragging ? 'opacity-40' : 'opacity-100'}`}
      >
        <GripVertical
          aria-hidden="true"
          className="hidden h-3.5 w-3.5 shrink-0 -translate-x-0.5 text-[var(--text-muted)] opacity-0 transition-[opacity,transform] duration-[var(--dur-fast)] group-hover:translate-x-0 group-hover:opacity-100 md:inline-block"
        />
        <PriorityCheckbox
          checked={task.status === 'completed'}
          priority={task.priority}
          onChange={() => void completeTaskWithRepeatAndUndo(task)}
          testId={`quadrant-task-checkbox-${task.id}`}
        />
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onSelect(task.id);
          }}
          className="min-w-0 flex-1 truncate rounded-[var(--radius-xs)] text-left text-[13px] leading-5 text-[var(--text-primary)] focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:outline-none"
        >
          {task.title}
        </button>
        <QuadrantTaskMeta task={task} tagMap={tagMap} todayIso={todayIso} />
      </div>
    </li>
  );
}

export interface QuadrantCardProps {
  meta: QuadrantMeta;
  tasks: readonly TaskEntity[];
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
  selectedTaskId: string | null;
  isDropHighlighted: boolean;
  onSelectTask: (taskId: string) => void;
}

function QuadrantCardHeader({
  meta,
  title,
  subtitle,
  count,
  mobileExpanded,
  onToggleMobile,
}: {
  meta: QuadrantMeta;
  title: string;
  subtitle: string;
  count: number;
  mobileExpanded: boolean;
  onToggleMobile: () => void;
}) {
  const { t } = useI18n();
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-3 py-2">
      <div className="flex min-w-0 items-center gap-2">
        <span
          aria-hidden="true"
          className="h-2 w-2 shrink-0 rounded-full"
          style={{ backgroundColor: meta.dotColor }}
        />
        <span className="tabular-readout text-[11px] font-semibold text-[var(--text-muted)]">
          {meta.code}
        </span>
        <h2 className="truncate text-[13px] font-semibold text-[var(--text-primary)]">{title}</h2>
        <span className="hidden text-[11px] text-[var(--text-muted)] sm:inline">· {subtitle}</span>
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        <span
          data-testid={`quadrant-count-${meta.id}`}
          style={{ backgroundColor: meta.badgeBg, color: meta.badgeText }}
          className="tabular-readout inline-flex min-w-[22px] items-center justify-center rounded-[var(--radius-pill)] px-1.5 py-0.5 text-[11px] font-medium"
        >
          <RollingNumber value={count} />
        </span>
        <button
          type="button"
          aria-label={
            mobileExpanded
              ? t('eisenhower.quadrant.collapse', { title })
              : t('eisenhower.quadrant.expand', { title })
          }
          aria-expanded={mobileExpanded}
          onClick={onToggleMobile}
          className="inline-flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] hover:bg-[var(--bg-hover)] md:hidden"
        >
          <ChevronDown
            className={`h-3.5 w-3.5 transition-transform duration-[160ms] ease-[var(--ease-standard)] ${
              mobileExpanded ? 'rotate-0' : '-rotate-90'
            }`}
          />
        </button>
      </div>
    </header>
  );
}

export function QuadrantCard({
  meta,
  tasks,
  tagMap,
  todayIso,
  selectedTaskId,
  isDropHighlighted,
  onSelectTask,
}: QuadrantCardProps) {
  const { t } = useI18n();
  const { setNodeRef, isOver } = useDroppable({ id: meta.id });
  const [mobileExpanded, setMobileExpanded] = useState(true);
  const activeOver = isOver && isDropHighlighted;
  const title = t(meta.titleKey);
  const subtitle = t(meta.subtitleKey);

  return (
    <section
      ref={setNodeRef}
      aria-label={title}
      data-testid={`quadrant-${meta.id}`}
      className={`flex min-h-[160px] flex-col overflow-hidden rounded-[var(--radius-md)] border transition-[border-color,background-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] md:min-h-0 ${
        activeOver
          ? 'scale-[1.008] border-[var(--accent-cobalt)] bg-[var(--accent-subtle)]'
          : 'border-[var(--border-subtle)] bg-[var(--bg-canvas)]'
      }`}
    >
      <QuadrantCardHeader
        meta={meta}
        title={title}
        subtitle={subtitle}
        count={tasks.length}
        mobileExpanded={mobileExpanded}
        onToggleMobile={() => setMobileExpanded((prev) => !prev)}
      />

      <div
        className={`grid transition-[grid-template-rows] duration-[200ms] ease-[var(--ease-standard)] md:flex md:min-h-0 md:flex-1 md:flex-col ${
          mobileExpanded ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]'
        }`}
      >
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {tasks.length === 0 ? (
            <div className="flex flex-1 items-center justify-center px-3 py-6 text-center">
              <p className="text-[12px] text-[var(--text-muted)]">
                {activeOver
                  ? t('eisenhower.quadrant.dropHere')
                  : t('eisenhower.quadrant.emptyDrag')}
              </p>
            </div>
          ) : (
            <ScrollShadowContainer as="ul" shadowSize="sm" scrollClassName="m-0 list-none p-0">
              {tasks.map((task) => (
                <DraggableQuadrantTask
                  key={task.id}
                  task={task}
                  tagMap={tagMap}
                  todayIso={todayIso}
                  selected={selectedTaskId === task.id}
                  onSelect={onSelectTask}
                />
              ))}
            </ScrollShadowContainer>
          )}
        </div>
      </div>
    </section>
  );
}
