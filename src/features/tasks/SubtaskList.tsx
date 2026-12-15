import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import { SortableContext, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { GripVertical, Plus, Trash2 } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';
import { Input } from '../../components/ui/input';
import { generateKeyBetween } from '../../core/fractionalIndex';
import type { SubtaskItem } from '../../core/types';
import { repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { isImeComposing } from '../../lib/ime';
import { SPRING_CHECK, SPRING_SNAPPY } from '../../ui/motion/presets';
import { RollingNumber } from '../../ui/motion/RollingNumber';

interface SubtaskListProps {
  taskId: string;
  subtasks: readonly SubtaskItem[];
  onMutated?: (() => void) | undefined;
}

interface SortableSubtaskRowProps {
  subtask: SubtaskItem;
  onToggle: (subtask: SubtaskItem) => void;
  onRename: (subtaskId: string, title: string) => void;
  onDelete: (subtaskId: string) => void;
}

function SubtaskCheckbox({
  completed,
  label,
  onToggle,
}: {
  completed: boolean;
  label: string;
  onToggle: () => void;
}) {
  return (
    <m.button
      type="button"
      role="checkbox"
      aria-checked={completed}
      aria-label={label}
      initial={false}
      animate={{ scale: completed ? [1, 0.82, 1.12, 1] : 1 }}
      whileTap={{ scale: 0.88 }}
      transition={SPRING_CHECK}
      onClick={onToggle}
      className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[var(--radius-xs)] border-[1.5px] transition-colors duration-[var(--dur-fast)] ease-[var(--ease-spring)] ${
        completed
          ? 'border-[var(--accent-cobalt)] bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)]'
          : 'border-[var(--priority-none)] bg-transparent'
      }`}
    >
      <svg
        viewBox="0 0 12 12"
        className="h-2.5 w-2.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      >
        <path
          d="M2.5 6.2 5 8.6 9.5 3.6"
          pathLength={16}
          strokeLinecap="round"
          strokeLinejoin="round"
          style={{
            strokeDasharray: 16,
            strokeDashoffset: completed ? 0 : 16,
            opacity: completed ? 1 : 0,
            transition:
              'stroke-dashoffset 140ms var(--ease-spring), opacity 100ms var(--ease-standard)',
          }}
        />
      </svg>
    </m.button>
  );
}

function SortableSubtaskRow({ subtask, onToggle, onRename, onDelete }: SortableSubtaskRowProps) {
  const { t } = useI18n();
  const [draftTitle, setDraftTitle] = useState(subtask.title);
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: subtask.id,
  });

  const commitRename = () => {
    const trimmed = draftTitle.trim();
    if (trimmed && trimmed !== subtask.title) {
      onRename(subtask.id, trimmed);
    } else {
      setDraftTitle(subtask.title);
    }
  };

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={`enaga-task-enter group flex items-center gap-2 rounded-[var(--radius-sm)] px-1 py-1 transition-colors hover:bg-[var(--bg-hover)] ${
        isDragging ? 'bg-[var(--bg-elevated)] shadow-[var(--shadow-elevated)]' : ''
      }`}
    >
      <button
        type="button"
        aria-label={t('tasks.subtask.dragAria')}
        {...attributes}
        {...listeners}
        className="cursor-grab text-[var(--text-muted)] opacity-0 transition-opacity group-hover:opacity-100"
      >
        <GripVertical className="h-3.5 w-3.5" />
      </button>

      <SubtaskCheckbox
        completed={subtask.completed}
        label={subtask.title}
        onToggle={() => onToggle(subtask)}
      />

      <Input
        variant="ghost"
        type="text"
        aria-label={t('tasks.subtask.titleAria')}
        enterKeyHint="done"
        value={draftTitle}
        onChange={(e) => setDraftTitle(e.target.value)}
        onBlur={commitRename}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !isImeComposing(e)) e.currentTarget.blur();
        }}
        className={`text-[13px] transition-colors duration-[var(--dur-fast)] ${
          subtask.completed
            ? 'text-[var(--text-disabled)] line-through'
            : 'text-[var(--text-primary)]'
        }`}
      />

      <button
        type="button"
        aria-label={t('tasks.subtask.deleteAria')}
        onClick={() => onDelete(subtask.id)}
        className="text-[var(--text-muted)] opacity-0 transition-[opacity,color,transform] duration-[var(--dur-instant)] group-hover:opacity-100 hover:text-[var(--status-danger)] active:scale-90"
      >
        <Trash2 className="h-3.5 w-3.5" />
      </button>
    </li>
  );
}

function AddSubtaskInput({ onAdd }: { onAdd: (title: string) => void }) {
  const { t } = useI18n();
  const [title, setTitle] = useState('');
  const submit = () => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setTitle('');
    onAdd(trimmed);
  };
  return (
    <div className="group flex items-center gap-2 rounded-[var(--radius-sm)] border border-transparent bg-[var(--bg-input)] px-2.5 py-1.5 transition-[border-color,box-shadow] duration-[var(--dur-instant)] focus-within:border-[var(--accent-cobalt)] focus-within:ring-2 focus-within:ring-[var(--accent-ring)]">
      <Plus className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)] transition-transform duration-[var(--dur-normal)] ease-[var(--ease-spring)] group-focus-within:rotate-90 group-focus-within:text-[var(--accent-cobalt)]" />
      <Input
        variant="bare"
        type="text"
        aria-label={t('tasks.subtask.addAria')}
        enterKeyHint="done"
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !isImeComposing(e)) {
            e.preventDefault();
            submit();
          }
        }}
        placeholder={t('tasks.subtask.addPlaceholder')}
        className="text-[13px]"
      />
    </div>
  );
}

async function reorderSubtasks(
  taskId: string,
  activeSubtasks: readonly SubtaskItem[],
  event: DragEndEvent,
): Promise<boolean> {
  const { active, over } = event;
  if (!over || active.id === over.id) return false;
  const oldIndex = activeSubtasks.findIndex((s) => s.id === active.id);
  const newIndex = activeSubtasks.findIndex((s) => s.id === over.id);
  if (oldIndex < 0 || newIndex < 0) return false;

  const remaining = activeSubtasks.filter((s) => s.id !== active.id);
  const prev = newIndex > 0 ? remaining[newIndex - 1]?.sortOrder : null;
  const next = newIndex < remaining.length ? remaining[newIndex]?.sortOrder : null;
  await repos.upsertSubtask(taskId, {
    id: String(active.id),
    sortOrder: generateKeyBetween(prev ?? null, next ?? null),
  });
  return true;
}

export function SubtaskList({ taskId, subtasks, onMutated }: SubtaskListProps) {
  const { t } = useI18n();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));
  const activeSubtasks = subtasks
    .filter((s) => s.deletedAt === null)
    .sort((a, b) => (a.sortOrder < b.sortOrder ? -1 : a.sortOrder > b.sortOrder ? 1 : 0));
  const doneCount = activeSubtasks.filter((s) => s.completed).length;
  const progressRatio = activeSubtasks.length > 0 ? doneCount / activeSubtasks.length : 0;

  const handleAdd = async (trimmed: string) => {
    const lastOrder = activeSubtasks.at(-1)?.sortOrder ?? null;
    await repos.upsertSubtask(taskId, {
      title: trimmed,
      completed: false,
      sortOrder: generateKeyBetween(lastOrder, null),
    });
    onMutated?.();
  };

  return (
    <section aria-label={t('tasks.subtask.heading')} className="space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">
          {t('tasks.subtask.heading')}
        </span>
        {activeSubtasks.length > 0 && (
          <span className="tabular-readout text-[11px] font-medium text-[var(--text-muted)]">
            <RollingNumber value={doneCount} />/{activeSubtasks.length}
          </span>
        )}
      </div>

      {activeSubtasks.length > 0 && (
        <div
          aria-hidden="true"
          className="h-[2px] w-full overflow-hidden rounded-full bg-[var(--border-subtle)]"
        >
          <m.div
            initial={false}
            animate={{ scaleX: progressRatio }}
            transition={SPRING_SNAPPY}
            style={{ transformOrigin: 'left center' }}
            className={`h-full w-full transition-colors duration-[var(--dur-fast)] ${
              doneCount === activeSubtasks.length
                ? 'bg-[var(--status-success)]'
                : 'bg-[var(--accent-cobalt)]'
            }`}
          />
        </div>
      )}

      {activeSubtasks.length > 0 && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={(event) => {
            void reorderSubtasks(taskId, activeSubtasks, event).then((moved) => {
              if (moved) onMutated?.();
            });
          }}
        >
          <SortableContext
            items={activeSubtasks.map((s) => s.id)}
            strategy={verticalListSortingStrategy}
          >
            <ul className="m-0 list-none space-y-0.5 p-0">
              {activeSubtasks.map((subtask) => (
                <SortableSubtaskRow
                  key={subtask.id}
                  subtask={subtask}
                  onToggle={(s) => {
                    void repos
                      .upsertSubtask(taskId, { id: s.id, completed: !s.completed })
                      .then(() => onMutated?.());
                  }}
                  onRename={(id, title) => {
                    void repos.upsertSubtask(taskId, { id, title }).then(() => onMutated?.());
                  }}
                  onDelete={(id) => {
                    void repos.softDeleteSubtask(taskId, id).then(() => onMutated?.());
                  }}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}

      <AddSubtaskInput onAdd={(title) => void handleAdd(title)} />
    </section>
  );
}
