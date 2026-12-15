import { useDraggable } from '@dnd-kit/core';
import type { Priority, TaskEntity } from '../../../core/types';
import { useI18n } from '../../../i18n';
import { completeTaskWithRepeatAndUndo } from '../../tasks/taskActions';

const PRIORITY_DOT_COLOR: Record<Priority, string> = {
  3: 'var(--priority-high)',
  2: 'var(--priority-medium)',
  1: 'var(--priority-low)',
  0: 'var(--priority-none)',
};

const PRIORITY_BG: Record<Priority, string> = {
  3: 'var(--priority-high-tint)',
  2: 'var(--priority-medium-tint)',
  1: 'var(--priority-low-tint)',
  0: 'var(--bg-hover)',
};

interface CalendarTaskChipProps {
  task: TaskEntity;
  dragId: string;
  selected: boolean;
  onSelect: (taskId: string) => void;
  showTime?: boolean | undefined;
  compact?: boolean | undefined;
}

export function CalendarTaskChip({
  task,
  dragId,
  selected,
  onSelect,
  showTime = true,
  compact = false,
}: CalendarTaskChipProps) {
  const { t } = useI18n();
  const { listeners, setNodeRef, isDragging } = useDraggable({
    id: dragId,
    data: { type: 'task', task },
  });

  const isCompleted = task.status === 'completed';
  const dotColor = PRIORITY_DOT_COLOR[task.priority];

  return (
    <div
      ref={setNodeRef}
      {...listeners}
      data-testid={`calendar-task-chip-${task.id}`}
      onClick={(e) => {
        e.stopPropagation();
        onSelect(task.id);
      }}
      style={{
        backgroundColor: selected ? 'var(--bg-selected)' : PRIORITY_BG[task.priority],
        borderColor: selected ? 'var(--accent-cobalt)' : 'var(--border-subtle)',
        opacity: isDragging ? 0.35 : isCompleted ? 0.65 : 1,
      }}
      className={`group flex w-full min-w-0 cursor-grab items-center gap-1.5 overflow-hidden rounded-[var(--radius-xs)] border px-1.5 text-left transition-[background-color,border-color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] select-none hover:-translate-y-[0.5px] active:cursor-grabbing ${
        compact ? 'py-0.5 text-[11px] leading-4' : 'py-1 text-[12px] leading-4'
      }`}
    >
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
        className="group/check relative -my-1.5 -ml-1 inline-flex h-6 min-h-6 w-6 min-w-6 shrink-0 items-center justify-center rounded-[var(--radius-xs)] focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:outline-none"
      >
        <span
          aria-hidden="true"
          style={{
            borderColor: dotColor,
            backgroundColor: isCompleted ? dotColor : 'transparent',
          }}
          className="flex h-3 w-3 items-center justify-center rounded-[3px] border-[1.5px] transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] group-active/check:scale-85"
        >
          {isCompleted && (
            <span className="h-1.5 w-1.5 rounded-[1px] bg-[var(--accent-on-primary)]" />
          )}
        </span>
      </button>

      {showTime && task.dueTime && !task.isAllDay && (
        <span className="tabular-readout shrink-0 text-[10px] font-medium text-[var(--text-secondary)]">
          {task.dueTime}
        </span>
      )}

      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onSelect(task.id);
        }}
        className={`min-w-0 flex-1 truncate rounded-[var(--radius-xs)] text-left focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] focus-visible:outline-none ${
          isCompleted ? 'text-[var(--text-disabled)] line-through' : 'text-[var(--text-primary)]'
        }`}
      >
        {task.title}
      </button>
    </div>
  );
}
