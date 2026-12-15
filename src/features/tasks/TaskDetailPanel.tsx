import { useLiveQuery } from 'dexie-react-hooks';
import { ChevronLeft, ChevronRight, FileText, Pin, Trash2, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useCallback, useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import { Textarea } from '../../components/ui/textarea';
import type { TaskEntity } from '../../core/types';
import { DEFAULT_TIMED_REMINDERS, normalizeReminders } from '../../core/reminders';
import type { UpdateTaskPatch } from '../../db/repositories';
import { db, repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { isImeComposing } from '../../lib/ime';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import { BottomSheet } from '../../ui/gestures/BottomSheet';
import { usePaneResize } from '../../ui/layout/usePaneResize';
import { SPRING_BOUNCE, SPRING_GENTLE } from '../../ui/motion/presets';
import { PriorityCheckbox } from '../../ui/primitives/PriorityCheckbox';
import { ScrollShadowContainer } from '../../ui/primitives/ScrollShadowContainer';
import { DueDatePopover, type DueDateValue } from './DueDatePopover';
import { ReminderPicker } from './ReminderPicker';
import { RepeatPicker } from './RepeatPicker';
import { SubtaskList } from './SubtaskList';
import {
  TaskConflictBanner,
  TaskListAndPrioritySelectors,
  TaskTagPicker,
} from './TaskDetailControls';
import { completeTaskWithRepeatAndUndo, softDeleteTaskWithUndo } from './taskActions';
import { formatTimestampCompact } from './taskDateUtils';
import { useDebouncedTaskText } from './useDebouncedTaskText';

const EMPTY_SHORTCUTS: ReadonlyArray<{
  keycap: string;
  labelKey:
    | 'tasks.detail.shortcutNew'
    | 'tasks.detail.shortcutSearch'
    | 'tasks.detail.shortcutComplete';
}> = [
  { keycap: 'N', labelKey: 'tasks.detail.shortcutNew' },
  { keycap: '⌘K', labelKey: 'tasks.detail.shortcutSearch' },
  { keycap: 'Space', labelKey: 'tasks.detail.shortcutComplete' },
];

function TaskDetailToolbar({
  task,
  defaultReminders,
  showCloseButton,
  onPatch,
  onClose,
}: {
  task: TaskEntity;
  defaultReminders: readonly number[];
  showCloseButton: boolean;
  onPatch: (patch: UpdateTaskPatch) => void;
  onClose: () => void;
}) {
  const { t } = useI18n();
  const existingReminders = normalizeReminders(task.reminders);
  const handleDueChange = (next: DueDateValue) => {
    if (!task.dueTime && next.dueTime && !next.isAllDay && existingReminders.length === 0) {
      onPatch({ ...next, reminders: [...defaultReminders] });
      return;
    }
    if (next.dueTime === null && existingReminders.length > 0) {
      onPatch({ ...next, reminders: [] });
      return;
    }
    onPatch(next);
  };

  return (
    <div className="flex items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <PriorityCheckbox
          checked={task.status === 'completed'}
          priority={task.priority}
          onChange={() => void completeTaskWithRepeatAndUndo(task)}
          testId="detail-checkbox"
        />
        <DueDatePopover
          value={{ dueDate: task.dueDate, dueTime: task.dueTime, isAllDay: task.isAllDay }}
          onChange={handleDueChange}
        />
        <ReminderPicker
          hasDueTime={Boolean(task.dueDate && task.dueTime && !task.isAllDay)}
          value={existingReminders}
          onChange={(reminders) => onPatch({ reminders })}
        />
        <RepeatPicker
          value={task.repeatRule}
          dueDate={task.dueDate}
          onChange={(repeatRule) => onPatch({ repeatRule })}
          onApplyRepeat={(patch) => onPatch(patch)}
        />
      </div>

      <div className="flex shrink-0 items-center gap-1">
        <Button
          variant="ghost"
          size="icon-sm"
          aria-label={t(task.isPinned ? 'tasks.detail.unpinAria' : 'tasks.detail.pinAria')}
          onClick={() => onPatch({ isPinned: !task.isPinned })}
          className={
            task.isPinned
              ? 'bg-[var(--accent-subtle)] text-[var(--accent-cobalt)] hover:bg-[var(--accent-subtle)] hover:text-[var(--accent-cobalt)]'
              : 'text-[var(--text-muted)]'
          }
        >
          <m.span
            initial={false}
            animate={{
              rotate: task.isPinned ? -45 : 0,
              scale: task.isPinned ? [1, 1.25, 1] : 1,
            }}
            transition={SPRING_BOUNCE}
            className="inline-flex"
          >
            <Pin className="h-3.5 w-3.5" />
          </m.span>
        </Button>
        {showCloseButton && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={t('tasks.detail.closeAria')}
            onClick={onClose}
            className="text-[var(--text-muted)]"
          >
            <X className="h-4 w-4" />
          </Button>
        )}
      </div>
    </div>
  );
}

function TaskDetailFooter({ task }: { task: TaskEntity }) {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5 text-[11px] text-[var(--text-muted)]">
      <span className="tabular-readout">
        {t('tasks.detail.createdAt', { time: formatTimestampCompact(task.createdAt) })}
      </span>
      <Button
        variant="ghost"
        size="sm"
        data-testid="detail-delete-btn"
        onClick={() => void softDeleteTaskWithUndo(task)}
        className="h-7 gap-1 px-2 text-[11px] text-[var(--status-danger)] hover:text-[var(--status-danger)]"
      >
        <Trash2 className="h-3.5 w-3.5" />
        {t('tasks.detail.moveToTrash')}
      </Button>
    </div>
  );
}

function TaskDetailEmptyState({ onCollapse }: { onCollapse: () => void }) {
  const { t } = useI18n();
  return (
    <div className="flex h-full flex-col">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2.5">
        <span className="text-[12px] font-medium text-[var(--text-muted)]">
          {t('tasks.detail.title')}
        </span>
        <Button
          variant="ghost"
          size="icon-sm"
          data-testid="detail-collapse-btn"
          aria-label={t('tasks.detail.collapseAria')}
          onClick={onCollapse}
          className="text-[var(--text-muted)]"
        >
          <ChevronRight className="h-4 w-4" />
        </Button>
      </div>

      <div
        data-testid="detail-empty-state"
        className="flex flex-1 flex-col items-center justify-center px-6 text-center select-none"
      >
        <m.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={SPRING_GENTLE}
          className="flex h-11 w-11 items-center justify-center rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] text-[var(--text-muted)]"
        >
          <FileText className="h-4 w-4" aria-hidden="true" />
        </m.div>
        <p className="mt-3 text-[13px] font-medium text-[var(--text-secondary)]">
          {t('tasks.detail.emptyHint')}
        </p>
        <div className="mt-4 flex flex-wrap items-center justify-center gap-1.5">
          {EMPTY_SHORTCUTS.map((item, idx) => (
            <span
              key={item.keycap}
              style={{ animationDelay: `${idx * 45}ms` }}
              className="enaga-keycap-pop tabular-readout inline-flex items-center gap-1 rounded-[var(--radius-xs)] border border-[var(--border-default)] bg-[var(--bg-sidebar)] px-2 py-1 text-[11px] text-[var(--text-secondary)] transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:-translate-y-0.5"
            >
              <kbd className="font-semibold text-[var(--text-primary)]">{item.keycap}</kbd>{' '}
              {t(item.labelKey)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function TaskDetailBody({
  task,
  onClose,
  showCloseButton,
}: {
  task: TaskEntity;
  onClose: () => void;
  showCloseButton: boolean;
}) {
  const { t } = useI18n();
  const lists = useLiveQuery(() => repos.listLists(), [], []);
  const tags = useLiveQuery(() => repos.listTags(), [], []);
  const settings = useLiveQuery(() => repos.getSettings(), []);
  const defaultReminders =
    settings?.defaultReminderOffsets !== undefined
      ? normalizeReminders(settings.defaultReminderOffsets)
      : [...DEFAULT_TIMED_REMINDERS];
  const conflicts = useLiveQuery(
    () => db.conflictRecords.where('taskId').equals(task.id).toArray(),
    [task.id],
    [],
  );
  const applyPatch = useCallback(
    (patch: UpdateTaskPatch) => {
      void repos.updateTask(task.id, patch).then(() => syncController.notifyLocalChange());
    },
    [task.id],
  );

  const { title, content, setTitle, setContent, flushNow, applyExternalContent } =
    useDebouncedTaskText(task, applyPatch);

  return (
    <div data-testid="task-detail-panel" className="flex h-full flex-col">
      <TaskDetailToolbar
        task={task}
        defaultReminders={defaultReminders}
        showCloseButton={showCloseButton}
        onPatch={applyPatch}
        onClose={onClose}
      />

      <ScrollShadowContainer shadowSize="sm" scrollClassName="space-y-4 px-4 py-4">
        <TaskConflictBanner
          conflicts={conflicts.filter((c) => !c.resolved)}
          taskId={task.id}
          onRestoredNote={applyExternalContent}
        />
        <Input
          type="text"
          aria-label={t('tasks.detail.titleAria')}
          data-testid="detail-title-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          onBlur={flushNow}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (isImeComposing(e)) return;
              e.currentTarget.blur();
            }
          }}
          className="h-auto border-transparent bg-transparent px-1 py-1 text-[17px] leading-6 font-semibold shadow-none focus-visible:border-[var(--border-default)] focus-visible:bg-[var(--bg-input)]"
        />
        <Textarea
          aria-label={t('tasks.detail.notesAria')}
          data-testid="detail-content-input"
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onBlur={flushNow}
          rows={4}
          placeholder={t('tasks.detail.notesPlaceholder')}
          className="resize-y"
        />
        <TaskListAndPrioritySelectors task={task} lists={lists} onPatch={applyPatch} />
        <SubtaskList
          taskId={task.id}
          subtasks={task.subtasks}
          onMutated={() => syncController.notifyLocalChange()}
        />
        <TaskTagPicker
          task={task}
          allTags={tags}
          onChangeTags={(nextTags) => applyPatch({ tags: nextTags })}
        />
      </ScrollShadowContainer>

      <TaskDetailFooter task={task} />
    </div>
  );
}

function DesktopDetailPane({
  task,
  collapsed,
  onCollapse,
  onExpand,
  onClearSelection,
}: {
  task: TaskEntity | undefined;
  collapsed: boolean;
  onCollapse: () => void;
  onExpand: () => void;
  onClearSelection: () => void;
}) {
  const { t } = useI18n();
  const { width, isDragging, handleProps } = usePaneResize();

  if (collapsed) {
    return (
      <aside
        aria-label={t('tasks.detail.title')}
        className="flex h-full w-9 shrink-0 flex-col items-center border-l border-[var(--border-subtle)] bg-[var(--bg-detail)] pt-2.5"
      >
        <Button
          variant="ghost"
          size="icon-sm"
          data-testid="detail-expand-btn"
          aria-label={t('tasks.detail.expandAria')}
          onClick={onExpand}
          className="text-[var(--text-muted)]"
        >
          <ChevronLeft className="h-4 w-4" />
        </Button>
      </aside>
    );
  }

  return (
    <aside
      aria-label={t('tasks.detail.title')}
      style={{ width: `${width}px` }}
      className="relative flex h-full shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-detail)]"
    >
      <div
        {...handleProps}
        data-testid="detail-resize-handle"
        title={t('tasks.detail.resizeTitle')}
        className={`absolute top-0 bottom-0 left-0 z-10 w-1.5 cursor-col-resize transition-colors duration-[var(--dur-instant)] hover:bg-[var(--accent-cobalt)]/40 ${
          isDragging ? 'bg-[var(--accent-cobalt)]/50' : ''
        }`}
      />
      <AnimatePresence mode="wait">
        {task ? (
          <m.div
            key={task.id}
            initial={{ opacity: 0.55, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0.4 }}
            transition={{ duration: 0.14 }}
            className="flex h-full min-h-0 flex-col"
          >
            <TaskDetailBody task={task} onClose={onClearSelection} showCloseButton />
          </m.div>
        ) : (
          <m.div
            key="detail-empty"
            initial={{ opacity: 0.55 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0.4 }}
            transition={{ duration: 0.14 }}
            className="flex h-full min-h-0 flex-col"
          >
            <TaskDetailEmptyState onCollapse={onCollapse} />
          </m.div>
        )}
      </AnimatePresence>
    </aside>
  );
}

/** Renders task details either as a mobile bottom sheet or a resizable desktop right pane. */
export function TaskDetailPanel({ asSheet = false }: { asSheet?: boolean | undefined }) {
  const { t } = useI18n();
  const activeSection = useAppStore((s) => s.activeSection);
  const selectedTaskId = useAppStore((s) => s.selectedTaskId);
  const setSelectedTaskId = useAppStore((s) => s.setSelectedTaskId);
  const [collapsed, setCollapsed] = useState(false);
  const [prevSelectedId, setPrevSelectedId] = useState(selectedTaskId);

  if (selectedTaskId !== prevSelectedId) {
    setPrevSelectedId(selectedTaskId);
    if (selectedTaskId && collapsed) {
      setCollapsed(false);
    }
  }

  const task = useLiveQuery(
    () => (selectedTaskId ? repos.getTask(selectedTaskId) : undefined),
    [selectedTaskId],
    undefined,
  );

  if (asSheet) {
    return (
      <BottomSheet
        open={Boolean(selectedTaskId && task)}
        onOpenChange={(open) => {
          if (!open) setSelectedTaskId(null);
        }}
        title={task?.title ?? t('tasks.detail.title')}
        testId="task-detail-sheet"
      >
        {task ? (
          <div className="max-h-[72dvh]">
            <TaskDetailBody
              key={task.id}
              task={task}
              onClose={() => setSelectedTaskId(null)}
              showCloseButton={false}
            />
          </div>
        ) : null}
      </BottomSheet>
    );
  }

  const activeTask = selectedTaskId && task ? task : undefined;
  if (activeSection !== 'tasks' && !activeTask) {
    return null;
  }

  return (
    <DesktopDetailPane
      task={activeTask}
      collapsed={activeSection === 'tasks' && collapsed}
      onCollapse={() => setCollapsed(true)}
      onExpand={() => setCollapsed(false)}
      onClearSelection={() => setSelectedTaskId(null)}
    />
  );
}
