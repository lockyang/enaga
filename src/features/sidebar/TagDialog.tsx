import { Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Button } from '../../components/ui/button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '../../components/ui/dialog';
import { Input } from '../../components/ui/input';
import { generateKeyBetween } from '../../core/fractionalIndex';
import type { TagEntity } from '../../core/types';
import { db, repos } from '../../db/singleton';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import { DEFAULT_PRESET_COLOR } from '../../ui/palette';
import { ColorPickerRow } from './ColorPickerRow';

interface TagDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly tag: TagEntity | null;
  readonly existingTags: readonly TagEntity[];
}

async function saveTagEntity(
  tag: TagEntity | null,
  name: string,
  color: string,
  existingTags: readonly TagEntity[],
): Promise<string | null> {
  if (tag) {
    await repos.updateTag(tag.id, { name, color });
    syncController.notifyLocalChange();
    return null;
  }
  const lastOrder = existingTags.at(-1)?.sortOrder ?? null;
  const created = await repos.createTag({
    name,
    color,
    sortOrder: generateKeyBetween(lastOrder, null),
  });
  syncController.notifyLocalChange();
  return created.id;
}

async function deleteTagEntity(tagId: string): Promise<void> {
  const taggedTasks = await db.tasks.where('tags').equals(tagId).toArray();
  for (const task of taggedTasks) {
    await repos.updateTask(task.id, { tags: task.tags.filter((id) => id !== tagId) });
  }
  await repos.softDeleteTag(tagId);
  syncController.notifyLocalChange();
}

function TagDialogActions({
  isEditing,
  saving,
  canSubmit,
  onDelete,
}: {
  readonly isEditing: boolean;
  readonly saving: boolean;
  readonly canSubmit: boolean;
  readonly onDelete: () => void;
}) {
  return (
    <div className="mt-1 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
      {isEditing ? (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onDelete}
          disabled={saving}
          className="h-8 gap-1.5 text-[12px] text-[var(--status-danger)] hover:bg-[var(--priority-high-bg)] hover:text-[var(--status-danger)]"
        >
          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>删除</span>
        </Button>
      ) : (
        <span />
      )}

      <div className="flex items-center gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost" className="text-[13px]">
            取消
          </Button>
        </DialogClose>
        <Button type="submit" disabled={!canSubmit} className="px-3.5 text-[13px]">
          {isEditing ? '保存' : '创建'}
        </Button>
      </div>
    </div>
  );
}

function TagDialogForm({
  tag,
  existingTags,
  onClose,
}: {
  readonly tag: TagEntity | null;
  readonly existingTags: readonly TagEntity[];
  readonly onClose: () => void;
}) {
  const { route, openSmartView, openTag } = useAppNavigation();
  const activeTagId = route.activeTagId;
  const showToast = useAppStore((state) => state.showToast);

  const [name, setName] = useState(tag?.name ?? '');
  const [color, setColor] = useState(tag?.color ?? DEFAULT_PRESET_COLOR.light);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const cleaned = name.trim().replace(/^#+/, '');
    if (!cleaned || saving) return;
    setSaving(true);
    try {
      const createdId = await saveTagEntity(tag, cleaned, color, existingTags);
      if (createdId) openTag(createdId);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!tag || saving) return;
    setSaving(true);
    try {
      await deleteTagEntity(tag.id);
      if (activeTagId === tag.id) openSmartView('today');
      showToast({ message: `已删除标签 #${tag.name}` });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
        <span>标签名称</span>
        <Input
          type="text"
          autoFocus
          required
          maxLength={40}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="例如：工作、买菜"
          className="h-9 text-[14px]"
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">标签颜色</span>
        <ColorPickerRow value={color} onChange={setColor} />
      </div>

      <TagDialogActions
        isEditing={tag !== null}
        saving={saving}
        canSubmit={!saving && name.trim().replace(/^#+/, '').length > 0}
        onDelete={() => void handleDelete()}
      />
    </form>
  );
}

export function TagDialog({ open, onOpenChange, tag, existingTags }: TagDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="max-w-sm">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-[16px]">{tag ? '编辑标签' : '新建标签'}</DialogTitle>
        </DialogHeader>

        {open ? (
          <TagDialogForm
            key={tag?.id ?? 'new'}
            tag={tag}
            existingTags={existingTags}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
