import { useDraggable, useDroppable } from '@dnd-kit/core';
import { GripVertical, Inbox } from 'lucide-react';
import type { Priority, TaskEntity } from '../../../core/types';
import { useI18n } from '../../../i18n';
import { RollingNumber } from '../../../ui/motion/RollingNumber';
import { ScrollShadowContainer } from '../../../ui/primitives/ScrollShadowContainer';

const PRIORITY_DOT_COLOR: Record<Priority, string> = {
  3: 'var(--priority-high)',
  2: 'var(--priority-medium)',
  1: 'var(--priority-low)',
  0: 'var(--priority-none)',
};

function UnscheduledTaskItem({
  task,
  selected,
  onSelect,
}: {
  task: TaskEntity;
  selected: boolean;
  onSelect: (taskId: string) => void;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `unscheduled:${task.id}`,
    data: { type: 'task', task },
  });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      role="button"
      tabIndex={0}
      data-testid={`unscheduled-task-${task.id}`}
      onClick={() => onSelect(task.id)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onSelect(task.id);
        }
      }}
      style={{
        opacity: isDragging ? 0.4 : 1,
        borderColor: selected ? 'var(--accent-cobalt)' : 'var(--border-subtle)',
        backgroundColor: selected ? 'var(--bg-selected)' : 'var(--bg-canvas)',
      }}
      className="flex cursor-grab items-center gap-2 rounded-[var(--radius-sm)] border px-2.5 py-2 text-left transition-[background-color,border-color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] select-none hover:translate-x-[1px] hover:bg-[var(--bg-hover)] active:cursor-grabbing"
    >
      <GripVertical className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
      <span
        aria-hidden="true"
        style={{ backgroundColor: PRIORITY_DOT_COLOR[task.priority] }}
        className="h-2 w-2 shrink-0 rounded-full"
      />
      <span className="min-w-0 flex-1 truncate text-[12px] font-medium text-[var(--text-primary)]">
        {task.title}
      </span>
    </div>
  );
}

interface UnscheduledDrawerProps {
  tasks: readonly TaskEntity[];
  selectedTaskId: string | null;
  onSelectTask: (taskId: string) => void;
}

export function UnscheduledDrawer({ tasks, selectedTaskId, onSelectTask }: UnscheduledDrawerProps) {
  const { t } = useI18n();
  const { isOver, setNodeRef } = useDroppable({
    id: 'unscheduled-drop',
    data: { type: 'unscheduled' },
  });

  return (
    <aside
      ref={setNodeRef}
      data-testid="calendar-unscheduled"
      aria-label={t('calendar.unscheduled.ariaLabel')}
      className={`flex w-full shrink-0 flex-col border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] transition-colors duration-[var(--dur-instant)] md:w-[232px] md:border-t-0 md:border-l ${
        isOver ? 'bg-[var(--accent-subtle)]' : ''
      }`}
    >
      <div className="flex shrink-0 items-center justify-start gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5 md:justify-between">
        <div className="flex items-center gap-1.5">
          <Inbox className="h-3.5 w-3.5 text-[var(--text-secondary)]" />
          <span className="text-[12px] font-semibold text-[var(--text-primary)]">
            {t('calendar.drawer.title')}
          </span>
        </div>
        <span
          data-testid="unscheduled-count-badge"
          className="tabular-readout rounded-[var(--radius-xs)] bg-[var(--bg-hover)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
        >
          <RollingNumber value={tasks.length} />
        </span>
      </div>

      <ScrollShadowContainer
        shadowSize="sm"
        className="max-h-[180px] min-h-0 flex-1 md:max-h-none"
        scrollClassName="flex flex-col gap-1.5 p-2 pr-16 pb-4 md:p-2"
      >
        {tasks.length === 0 ? (
          <p className="px-2 py-6 text-center text-[11px] leading-4 text-[var(--text-muted)]">
            {t('calendar.unscheduled.empty')}
          </p>
        ) : (
          tasks.map((task) => (
            <UnscheduledTaskItem
              key={task.id}
              task={task}
              selected={selectedTaskId === task.id}
              onSelect={onSelectTask}
            />
          ))
        )}
      </ScrollShadowContainer>
    </aside>
  );
}
