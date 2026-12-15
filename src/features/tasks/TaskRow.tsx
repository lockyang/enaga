import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Pin, Repeat, RotateCcw, Trash2 } from 'lucide-react';
import { memo, useEffect, useRef, useState } from 'react';
import type { TagEntity, TaskEntity } from '../../core/types';
import type { SmartViewType } from '../../db/repositories';
import { repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { syncController } from '../../sync/syncRuntime';
import { SwipeableTaskRow } from '../../ui/gestures/SwipeableTaskRow';
import { AnimatedStrikethrough } from '../../ui/motion/AnimatedStrikethrough';
import { RollingNumber } from '../../ui/motion/RollingNumber';
import { resolvePaletteColor } from '../../ui/palette';
import { PriorityCheckbox } from '../../ui/primitives/PriorityCheckbox';
import {
  completeTaskWithRepeatAndUndo,
  rescheduleTaskDate,
  softDeleteTaskWithUndo,
} from './taskActions';
import { formatRelativeDue, formatRepeatSummary } from './taskDateUtils';

interface TaskRowProps {
  task: TaskEntity;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
  selected: boolean;
  sortableEnabled: boolean;
  swipeEnabled: boolean;
  viewMode: SmartViewType;
  onSelect: (taskId: string) => void;
}

function TaskMetaBadges({
  task,
  tagMap,
  todayIso,
  isCompleted,
}: {
  task: TaskEntity;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
  isCompleted: boolean;
}) {
  const { locale, t } = useI18n();
  const activeSubtasks = task.subtasks.filter((s) => s.deletedAt === null);
  const doneSubtasks = activeSubtasks.filter((s) => s.completed).length;
  const due = formatRelativeDue(task.dueDate, task.dueTime, todayIso, locale);
  const dueColorClass =
    due.tone === 'overdue'
      ? 'text-[var(--date-overdue)]'
      : due.tone === 'today'
        ? 'text-[var(--date-today)]'
        : 'text-[var(--date-future)]';

  return (
    <div className="flex shrink-0 items-center gap-2">
      {task.tags.slice(0, 2).map((tagId) => {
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
          <RollingNumber value={doneSubtasks} />/{activeSubtasks.length}
        </span>
      )}
      {task.repeatRule && (
        <span className="inline-flex items-center gap-0.5">
          <Repeat className="h-3 w-3 text-[var(--text-muted)]" />
          {task.repeatRule.calendar === 'LUNAR' && (
            <span
              data-testid="task-lunar-badge"
              title={formatRepeatSummary(task.repeatRule, locale)}
              className="rounded-[var(--radius-xs)] bg-[var(--accent-subtle)] px-1 text-[10px] leading-4 font-medium text-[var(--accent-cobalt)]"
            >
              {t('tasks.row.lunarBadge')}
            </span>
          )}
        </span>
      )}
      {task.isPinned && <Pin className="h-3 w-3 text-[var(--accent-cobalt)]" />}
      {due.text && !isCompleted && (
        <span className={`tabular-readout text-[11px] font-medium ${dueColorClass}`}>
          {due.text}
        </span>
      )}
    </div>
  );
}

function TrashRowActions({ taskId }: { taskId: string }) {
  const { t } = useI18n();
  return (
    <div className="flex shrink-0 items-center gap-1.5" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        onClick={() => {
          void repos.restoreTask(taskId).then(() => syncController.notifyLocalChange());
        }}
        className="inline-flex items-center gap-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] px-2 py-1 text-[11px] font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)]"
      >
        <RotateCcw className="h-3 w-3" />
        {t('tasks.trash.restore')}
      </button>
      <button
        type="button"
        onClick={() => {
          void repos.purgeTask(taskId).then(() => syncController.notifyLocalChange());
        }}
        className="inline-flex items-center gap-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] px-2 py-1 text-[11px] font-medium text-[var(--status-danger)] hover:bg-[var(--bg-hover)]"
      >
        <Trash2 className="h-3 w-3" />
        {t('tasks.trash.purge')}
      </button>
    </div>
  );
}

function useThreeStageCompletion(task: TaskEntity) {
  const [pendingCheck, setPendingCheck] = useState(false);
  const [collapsing, setCollapsing] = useState(false);
  const pauseTimerRef = useRef<number | null>(null);
  const commitTimerRef = useRef<number | null>(null);

  const clearTimers = () => {
    if (pauseTimerRef.current !== null) window.clearTimeout(pauseTimerRef.current);
    if (commitTimerRef.current !== null) window.clearTimeout(commitTimerRef.current);
    pauseTimerRef.current = null;
    commitTimerRef.current = null;
  };

  useEffect(() => clearTimers, []);

  const triggerToggle = () => {
    if (task.status === 'completed') {
      void completeTaskWithRepeatAndUndo(task);
      return;
    }
    if (pendingCheck) {
      clearTimers();
      setPendingCheck(false);
      setCollapsing(false);
      return;
    }
    setPendingCheck(true);
    pauseTimerRef.current = window.setTimeout(() => {
      if (!task.repeatRule) setCollapsing(true);
      commitTimerRef.current = window.setTimeout(() => {
        setPendingCheck(false);
        setCollapsing(false);
        void completeTaskWithRepeatAndUndo(task);
      }, 200);
    }, 460);
  };

  return { checked: task.status === 'completed' || pendingCheck, collapsing, triggerToggle };
}

function useFreshTaskLanding(createdAt: number) {
  const [isFreshTask] = useState(() => Date.now() - createdAt < 1800);
  const [isLandingPulse, setIsLandingPulse] = useState(isFreshTask);

  useEffect(() => {
    if (!isLandingPulse) return;
    const timer = window.setTimeout(() => setIsLandingPulse(false), 450);
    return () => window.clearTimeout(timer);
  }, [isLandingPulse]);

  return { isFreshTask, isLandingPulse };
}

function TaskRowInner({
  task,
  tagMap,
  todayIso,
  selected,
  checked,
  sortableEnabled,
  isDragging,
  isLandingPulse,
  viewMode,
  dragAttributes,
  dragListeners,
  onSelect,
  onToggleCheck,
}: {
  task: TaskEntity;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
  selected: boolean;
  checked: boolean;
  sortableEnabled: boolean;
  isDragging: boolean;
  isLandingPulse: boolean;
  viewMode: SmartViewType;
  dragAttributes: ReturnType<typeof useSortable>['attributes'];
  dragListeners: ReturnType<typeof useSortable>['listeners'];
  onSelect: (taskId: string) => void;
  onToggleCheck: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      onClick={() => onSelect(task.id)}
      data-testid={`task-row-${task.id}`}
      className={`group relative flex min-h-[48px] w-full items-center gap-2 px-3 py-1.5 text-left transition-[background-color,transform] duration-[var(--dur-instant)] md:min-h-[40px] md:px-5 ${
        selected ? 'bg-[var(--bg-selected)]' : 'hover:bg-[var(--bg-hover)]'
      } ${isDragging ? '' : 'active:scale-[0.995]'} ${
        isLandingPulse && !selected && !isDragging ? 'enaga-task-landing-pulse' : ''
      }`}
    >
      <span
        aria-hidden="true"
        className={`enaga-row-indicator pointer-events-none absolute top-2 bottom-2 left-0 w-[2.5px] rounded-r-full bg-[var(--accent-cobalt)] ${
          selected ? 'scale-y-100 opacity-100' : 'scale-y-0 opacity-0'
        }`}
      />
      {sortableEnabled && (
        <button
          type="button"
          aria-label={t('tasks.row.dragAria')}
          data-drag-handle="true"
          onClick={(e) => e.stopPropagation()}
          {...dragAttributes}
          {...dragListeners}
          className={`hidden touch-none cursor-grab text-[var(--text-muted)] transition-[opacity,transform] duration-[var(--dur-fast)] active:cursor-grabbing md:inline-flex ${
            isDragging
              ? 'translate-x-0 opacity-100'
              : '-translate-x-0.5 opacity-0 group-hover:translate-x-0 group-hover:opacity-100'
          }`}
        >
          <GripVertical className="h-3.5 w-3.5" />
        </button>
      )}
      {viewMode !== 'trash' && (
        <PriorityCheckbox
          checked={checked}
          priority={task.priority}
          onChange={onToggleCheck}
          testId={`task-checkbox-${task.id}`}
        />
      )}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelect(task.id);
        }}
        className={`min-w-0 flex-1 truncate rounded-[var(--radius-xs)] text-left text-[15px] leading-[21px] transition-colors duration-[var(--dur-fast)] focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:outline-none md:text-[14px] md:leading-5 ${
          checked ? 'text-[var(--text-disabled)]' : 'text-[var(--text-primary)]'
        }`}
      >
        <AnimatedStrikethrough struck={checked}>{task.title}</AnimatedStrikethrough>
      </button>
      {viewMode === 'trash' ? (
        <TrashRowActions taskId={task.id} />
      ) : (
        <TaskMetaBadges task={task} tagMap={tagMap} todayIso={todayIso} isCompleted={checked} />
      )}
    </div>
  );
}

export function TaskRowDragOverlay({
  task,
  tagMap,
  todayIso,
}: {
  task: TaskEntity;
  tagMap: ReadonlyMap<string, TagEntity>;
  todayIso: string;
}) {
  const isCompleted = task.status === 'completed';
  return (
    <div
      data-testid="task-drag-overlay"
      style={{ boxShadow: 'var(--shadow-elevated)' }}
      className="pointer-events-none flex min-h-[48px] w-full scale-[1.015] items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-left md:min-h-[40px] md:px-5"
    >
      <span className="hidden cursor-grabbing text-[var(--text-muted)] md:inline-flex">
        <GripVertical className="h-3.5 w-3.5" />
      </span>
      <PriorityCheckbox
        checked={isCompleted}
        priority={task.priority}
        onChange={() => {}}
        stopPropagation={false}
      />
      <span
        className={`min-w-0 flex-1 truncate text-left text-[15px] leading-[21px] md:text-[14px] md:leading-5 ${
          isCompleted ? 'text-[var(--text-disabled)] line-through' : 'text-[var(--text-primary)]'
        }`}
      >
        {task.title}
      </span>
      <TaskMetaBadges task={task} tagMap={tagMap} todayIso={todayIso} isCompleted={isCompleted} />
    </div>
  );
}

export const TaskRow = memo(function TaskRow({
  task,
  tagMap,
  todayIso,
  selected,
  sortableEnabled,
  swipeEnabled,
  viewMode,
  onSelect,
}: TaskRowProps) {
  const { checked, collapsing, triggerToggle } = useThreeStageCompletion(task);
  const { isFreshTask, isLandingPulse } = useFreshTaskLanding(task.createdAt);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: task.id,
    disabled: !sortableEnabled,
  });

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`grid border-b border-[var(--border-subtle)] transition-[grid-template-rows,opacity] duration-[200ms] ease-[var(--ease-exit)] ${
        isDragging ? 'relative z-10 opacity-30' : ''
      } ${collapsing ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'}`}
    >
      <div className={`overflow-hidden ${isFreshTask ? 'enaga-task-enter' : ''}`}>
        <SwipeableTaskRow
          enabled={swipeEnabled && viewMode !== 'trash'}
          onRescheduleToday={() => void rescheduleTaskDate(task.id, todayIso)}
          onDelete={() => void softDeleteTaskWithUndo(task)}
          testId={`swipe-row-${task.id}`}
        >
          <TaskRowInner
            task={task}
            tagMap={tagMap}
            todayIso={todayIso}
            selected={selected}
            checked={checked}
            sortableEnabled={sortableEnabled}
            isDragging={isDragging}
            isLandingPulse={isLandingPulse}
            viewMode={viewMode}
            dragAttributes={attributes}
            dragListeners={listeners}
            onSelect={onSelect}
            onToggleCheck={triggerToggle}
          />
        </SwipeableTaskRow>
      </div>
    </li>
  );
});
