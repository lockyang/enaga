import { Archive, ArchiveRestore, Trash2 } from 'lucide-react';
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { generateKeyBetween } from '../../core/fractionalIndex';
import type { FolderEntity, ListEntity } from '../../core/types';
import { db, repos } from '../../db/singleton';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import { DEFAULT_PRESET_COLOR } from '../../ui/palette';
import { ColorPickerRow } from './ColorPickerRow';

interface ListDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly list: ListEntity | null;
  readonly folders: readonly FolderEntity[];
  readonly existingLists: readonly ListEntity[];
}

const NO_FOLDER_VALUE = '__none__';

const SORT_OPTIONS: readonly { readonly value: ListEntity['sortBy']; readonly label: string }[] = [
  { value: 'manual', label: '手动排序' },
  { value: 'dueDate', label: '按截止日期' },
  { value: 'priority', label: '按优先级' },
  { value: 'title', label: '按标题' },
];

async function saveListEntity(
  list: ListEntity | null,
  values: { name: string; color: string; folderId: string | null; sortBy: ListEntity['sortBy'] },
  existingLists: readonly ListEntity[],
): Promise<string | null> {
  if (list) {
    await repos.updateList(list.id, values);
    syncController.notifyLocalChange();
    return null;
  }
  const lastOrder = existingLists.at(-1)?.sortOrder ?? null;
  const created = await repos.createList({
    ...values,
    sortOrder: generateKeyBetween(lastOrder, null),
  });
  syncController.notifyLocalChange();
  return created.id;
}

async function softDeleteListAndTasks(listId: string): Promise<void> {
  const tasksInList = await db.tasks.where('listId').equals(listId).toArray();
  for (const task of tasksInList) {
    if (task.deletedAt === null) await repos.softDeleteTask(task.id);
  }
  await repos.softDeleteList(listId);
  syncController.notifyLocalChange();
}

function ListDialogActions({
  list,
  saving,
  canSubmit,
  onToggleArchive,
  onDelete,
}: {
  readonly list: ListEntity | null;
  readonly saving: boolean;
  readonly canSubmit: boolean;
  readonly onToggleArchive: () => void;
  readonly onDelete: () => void;
}) {
  return (
    <div className="mt-2 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
      {list ? (
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onToggleArchive}
            disabled={saving}
            className="h-8 gap-1.5 text-[12px] text-[var(--text-secondary)]"
          >
            {list.archived ? (
              <>
                <ArchiveRestore className="h-3.5 w-3.5" aria-hidden="true" />
                <span>取消归档</span>
              </>
            ) : (
              <>
                <Archive className="h-3.5 w-3.5" aria-hidden="true" />
                <span>归档</span>
              </>
            )}
          </Button>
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
        </div>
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
          {list ? '保存' : '创建'}
        </Button>
      </div>
    </div>
  );
}

function ListDialogFields({
  name,
  color,
  folderId,
  sortBy,
  folders,
  onNameChange,
  onColorChange,
  onFolderChange,
  onSortByChange,
}: {
  readonly name: string;
  readonly color: string;
  readonly folderId: string | null;
  readonly sortBy: ListEntity['sortBy'];
  readonly folders: readonly FolderEntity[];
  readonly onNameChange: (value: string) => void;
  readonly onColorChange: (value: string) => void;
  readonly onFolderChange: (value: string | null) => void;
  readonly onSortByChange: (value: ListEntity['sortBy']) => void;
}) {
  return (
    <>
      <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
        <span>清单名称</span>
        <Input
          type="text"
          autoFocus
          required
          maxLength={60}
          value={name}
          onChange={(e) => onNameChange(e.target.value)}
          placeholder="例如：工作项目、购物清单"
          className="h-9 text-[14px]"
        />
      </label>

      <div className="flex flex-col gap-1.5">
        <span className="text-[12px] font-medium text-[var(--text-secondary)]">主题颜色</span>
        <ColorPickerRow value={color} onChange={onColorChange} />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">所属文件夹</span>
          <Select
            value={folderId ?? NO_FOLDER_VALUE}
            onValueChange={(value) => onFolderChange(value === NO_FOLDER_VALUE ? null : value)}
          >
            <SelectTrigger aria-label="所属文件夹" className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_FOLDER_VALUE}>无文件夹</SelectItem>
              {folders.map((folder) => (
                <SelectItem key={folder.id} value={folder.id}>
                  {folder.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex flex-col gap-1.5">
          <span className="text-[12px] font-medium text-[var(--text-secondary)]">默认排序</span>
          <Select
            value={sortBy}
            onValueChange={(value) => onSortByChange(value as ListEntity['sortBy'])}
          >
            <SelectTrigger aria-label="默认排序" className="h-9">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {SORT_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>
    </>
  );
}

function ListDialogForm({
  list,
  folders,
  existingLists,
  onClose,
}: {
  readonly list: ListEntity | null;
  readonly folders: readonly FolderEntity[];
  readonly existingLists: readonly ListEntity[];
  readonly onClose: () => void;
}) {
  const { route, openSmartView, openList } = useAppNavigation();
  const activeListId = route.activeListId;
  const showToast = useAppStore((state) => state.showToast);

  const [name, setName] = useState(list?.name ?? '');
  const [color, setColor] = useState(list?.color ?? DEFAULT_PRESET_COLOR.light);
  const [folderId, setFolderId] = useState<string | null>(list?.folderId ?? null);
  const [sortBy, setSortBy] = useState<ListEntity['sortBy']>(list?.sortBy ?? 'manual');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      const createdId = await saveListEntity(
        list,
        { name: trimmed, color, folderId, sortBy },
        existingLists,
      );
      if (createdId) openList(createdId);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleToggleArchive = async () => {
    if (!list || saving) return;
    setSaving(true);
    try {
      const nextArchived = !list.archived;
      await repos.updateList(list.id, { archived: nextArchived });
      if (nextArchived && activeListId === list.id) openSmartView('today');
      syncController.notifyLocalChange();
      showToast({
        message: nextArchived ? `已归档清单「${list.name}」` : `已恢复清单「${list.name}」`,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!list || saving) return;
    setSaving(true);
    try {
      await softDeleteListAndTasks(list.id);
      if (activeListId === list.id) openSmartView('today');
      showToast({ message: `已删除清单「${list.name}」` });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <ListDialogFields
        name={name}
        color={color}
        folderId={folderId}
        sortBy={sortBy}
        folders={folders}
        onNameChange={setName}
        onColorChange={setColor}
        onFolderChange={setFolderId}
        onSortByChange={setSortBy}
      />
      <ListDialogActions
        list={list}
        saving={saving}
        canSubmit={!saving && name.trim().length > 0}
        onToggleArchive={() => void handleToggleArchive()}
        onDelete={() => void handleDelete()}
      />
    </form>
  );
}

export function ListDialog({ open, onOpenChange, list, folders, existingLists }: ListDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="max-w-md">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-[16px]">{list ? '编辑清单' : '新建清单'}</DialogTitle>
        </DialogHeader>

        {open ? (
          <ListDialogForm
            key={list?.id ?? 'new'}
            list={list}
            folders={folders}
            existingLists={existingLists}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
