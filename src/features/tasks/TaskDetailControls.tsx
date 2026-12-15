import { AlertTriangle, Flag, FolderInput, Plus, Tag, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useState } from 'react';
import { Button } from '../../components/ui/button';
import { Input } from '../../components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import {
  INBOX_LIST_ID,
  type ConflictRecordEntity,
  type ListEntity,
  type Priority,
  type TagEntity,
  type TaskEntity,
} from '../../core/types';
import { repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { isImeComposing } from '../../lib/ime';
import { syncController } from '../../sync/syncRuntime';
import { SPRING_BOUNCE, SPRING_SNAPPY, SPRING_TACTILE } from '../../ui/motion/presets';
import { DEFAULT_PRESET_COLOR, resolvePaletteColor } from '../../ui/palette';

const PRIORITY_OPTIONS: ReadonlyArray<{
  value: Priority;
  labelKey: 'nlp.priority.high' | 'nlp.priority.medium' | 'nlp.priority.low' | 'nlp.priority.none';
  colorClass: string;
}> = [
  { value: 3, labelKey: 'nlp.priority.high', colorClass: 'text-[var(--priority-high)]' },
  { value: 2, labelKey: 'nlp.priority.medium', colorClass: 'text-[var(--priority-medium)]' },
  { value: 1, labelKey: 'nlp.priority.low', colorClass: 'text-[var(--priority-low)]' },
  { value: 0, labelKey: 'nlp.priority.none', colorClass: 'text-[var(--text-muted)]' },
];

export function TaskConflictBanner({
  conflicts,
  taskId,
  onRestoredNote,
}: {
  conflicts: readonly ConflictRecordEntity[];
  taskId: string;
  onRestoredNote: (note: string) => void;
}) {
  const { t } = useI18n();
  if (conflicts.length === 0) return null;
  const conflict = conflicts[0]!;

  const handleRestore = async () => {
    await repos.updateTask(taskId, { content: conflict.discardedValue });
    await repos.resolveConflict(conflict.id);
    onRestoredNote(conflict.discardedValue);
    syncController.notifyLocalChange();
  };

  const handleDismiss = async () => {
    await repos.resolveConflict(conflict.id);
  };

  return (
    <m.div
      initial={{ opacity: 0, y: -6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={SPRING_SNAPPY}
      data-testid="task-conflict-banner"
      className="rounded-[var(--radius-md)] border border-[var(--status-danger)] bg-[var(--priority-high-tint)] p-3 text-[12px]"
    >
      <div className="flex items-center gap-1.5 font-medium text-[var(--status-danger)]">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
        <span>{t('tasks.conflict.detected')}</span>
      </div>
      <p className="mt-1.5 line-clamp-3 rounded-[var(--radius-xs)] bg-[var(--bg-canvas)] p-2 text-[var(--text-secondary)]">
        {conflict.discardedValue || t('tasks.conflict.emptyNote')}
      </p>
      <div className="mt-2 flex items-center gap-2">
        <Button size="sm" onClick={() => void handleRestore()} className="h-6 px-2.5 text-[11px]">
          {t('tasks.conflict.restore')}
        </Button>
        <Button
          variant="outline"
          size="sm"
          onClick={() => void handleDismiss()}
          className="h-6 bg-[var(--bg-canvas)] px-2.5 text-[11px] text-[var(--text-secondary)]"
        >
          {t('tasks.conflict.dismiss')}
        </Button>
      </div>
    </m.div>
  );
}

export function TaskListAndPrioritySelectors({
  task,
  lists,
  onPatch,
}: {
  task: TaskEntity;
  lists: readonly ListEntity[];
  onPatch: (patch: { listId?: string; priority?: Priority }) => void;
}) {
  const { t } = useI18n();
  const currentColorClass =
    PRIORITY_OPTIONS.find((p) => p.value === task.priority)?.colorClass ??
    'text-[var(--text-muted)]';

  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        value={String(task.priority)}
        onValueChange={(val) => onPatch({ priority: Number(val) as Priority })}
      >
        <SelectTrigger
          aria-label={t('tasks.detail.priorityAria')}
          data-testid="detail-priority-select"
          className="h-7 w-auto min-w-[104px] gap-1.5 bg-[var(--bg-canvas)] px-2 text-[12px]"
        >
          <span className="flex items-center gap-1.5">
            <Flag className={`h-3.5 w-3.5 shrink-0 ${currentColorClass}`} aria-hidden="true" />
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          {PRIORITY_OPTIONS.map((opt) => (
            <SelectItem key={opt.value} value={String(opt.value)} className="text-[12px]">
              {t(opt.labelKey)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={task.listId} onValueChange={(listId) => onPatch({ listId })}>
        <SelectTrigger
          aria-label={t('tasks.detail.listAria')}
          data-testid="detail-list-select"
          className="h-7 w-auto max-w-[170px] min-w-[104px] gap-1.5 bg-[var(--bg-canvas)] px-2 text-[12px]"
        >
          <span className="flex items-center gap-1.5 truncate">
            <FolderInput
              className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
              aria-hidden="true"
            />
            <SelectValue />
          </span>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={INBOX_LIST_ID} className="text-[12px]">
            {t('tasks.view.inbox')}
          </SelectItem>
          {lists
            .filter((l) => !l.archived && l.id !== INBOX_LIST_ID)
            .map((list) => (
              <SelectItem key={list.id} value={list.id} className="text-[12px]">
                {list.name}
              </SelectItem>
            ))}
        </SelectContent>
      </Select>
    </div>
  );
}

function TaskTagChip({
  tag,
  active,
  onToggle,
}: {
  tag: TagEntity;
  active: boolean;
  onToggle: () => void;
}) {
  return (
    <m.button
      type="button"
      whileTap={{ scale: 0.93 }}
      transition={SPRING_TACTILE}
      onClick={onToggle}
      className={`inline-flex items-center gap-1 rounded-[var(--radius-sm)] px-2 py-0.5 text-[11px] font-medium transition-colors ${
        active
          ? 'bg-[var(--accent-subtle)] text-[var(--accent-cobalt)]'
          : 'bg-[var(--bg-hover)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
      }`}
    >
      <span
        aria-hidden="true"
        className="h-1.5 w-1.5 rounded-full"
        style={{ backgroundColor: resolvePaletteColor(tag.color) }}
      />
      #{tag.name}
      <AnimatePresence initial={false}>
        {active && (
          <m.span
            key="remove"
            initial={{ scale: 0.4, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.4, opacity: 0 }}
            transition={SPRING_BOUNCE}
            className="inline-flex"
          >
            <X className="h-2.5 w-2.5" />
          </m.span>
        )}
      </AnimatePresence>
    </m.button>
  );
}

export function TaskTagPicker({
  task,
  allTags,
  onChangeTags,
}: {
  task: TaskEntity;
  allTags: readonly TagEntity[];
  onChangeTags: (tags: string[]) => void;
}) {
  const { t } = useI18n();
  const [newTagName, setNewTagName] = useState('');
  const selectedSet = new Set(task.tags);

  const toggleTag = (tagId: string) => {
    const next = new Set(selectedSet);
    if (next.has(tagId)) next.delete(tagId);
    else next.add(tagId);
    onChangeTags([...next]);
  };

  const handleCreateTag = async () => {
    const trimmed = newTagName.trim();
    if (!trimmed) return;
    setNewTagName('');
    const existing = allTags.find((t) => t.name.toLowerCase() === trimmed.toLowerCase());
    if (existing) {
      if (!selectedSet.has(existing.id)) onChangeTags([...task.tags, existing.id]);
      return;
    }
    const created = await repos.createTag({ name: trimmed, color: DEFAULT_PRESET_COLOR.light });
    onChangeTags([...task.tags, created.id]);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
        <Tag className="h-3.5 w-3.5" />
        <span>{t('tasks.detail.tagsHeading')}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {allTags.map((tag) => (
          <TaskTagChip
            key={tag.id}
            tag={tag}
            active={selectedSet.has(tag.id)}
            onToggle={() => toggleTag(tag.id)}
          />
        ))}
      </div>
      <div className="relative flex items-center">
        <Plus
          className="pointer-events-none absolute left-2.5 h-3.5 w-3.5 text-[var(--text-muted)]"
          aria-hidden="true"
        />
        <Input
          type="text"
          aria-label={t('tasks.detail.tagInputLabel')}
          enterKeyHint="done"
          value={newTagName}
          onChange={(e) => setNewTagName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              if (isImeComposing(e)) return;
              e.preventDefault();
              void handleCreateTag();
            }
          }}
          placeholder={t('tasks.detail.tagInputPlaceholder')}
          className="h-7 border-transparent pl-7 text-[12px]"
        />
      </div>
    </div>
  );
}
