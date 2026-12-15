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
import type { FolderEntity, ListEntity } from '../../core/types';
import { repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';

interface FolderDialogProps {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly folder: FolderEntity | null;
  readonly existingFolders: readonly FolderEntity[];
  readonly lists: readonly ListEntity[];
}

async function saveFolderEntity(
  folder: FolderEntity | null,
  name: string,
  existingFolders: readonly FolderEntity[],
): Promise<void> {
  if (folder) {
    await repos.updateFolder(folder.id, { name });
  } else {
    const lastOrder = existingFolders.at(-1)?.sortOrder ?? null;
    await repos.createFolder({ name, sortOrder: generateKeyBetween(lastOrder, null) });
  }
  syncController.notifyLocalChange();
}

async function deleteFolderEntity(
  folder: FolderEntity,
  lists: readonly ListEntity[],
): Promise<void> {
  for (const list of lists) {
    if (list.folderId === folder.id) {
      await repos.updateList(list.id, { folderId: null });
    }
  }
  await repos.softDeleteFolder(folder.id);
  syncController.notifyLocalChange();
}

function FolderDialogActions({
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
  const { t } = useI18n();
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
          <span>{t('common.delete')}</span>
        </Button>
      ) : (
        <span />
      )}

      <div className="flex items-center gap-2">
        <DialogClose asChild>
          <Button type="button" variant="ghost" className="text-[13px]">
            {t('common.cancel')}
          </Button>
        </DialogClose>
        <Button type="submit" disabled={!canSubmit} className="px-3.5 text-[13px]">
          {isEditing ? t('common.save') : t('common.create')}
        </Button>
      </div>
    </div>
  );
}

function FolderDialogForm({
  folder,
  existingFolders,
  lists,
  onClose,
}: {
  readonly folder: FolderEntity | null;
  readonly existingFolders: readonly FolderEntity[];
  readonly lists: readonly ListEntity[];
  readonly onClose: () => void;
}) {
  const { t } = useI18n();
  const showToast = useAppStore((state) => state.showToast);
  const [name, setName] = useState(folder?.name ?? '');
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed || saving) return;
    setSaving(true);
    try {
      await saveFolderEntity(folder, trimmed, existingFolders);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!folder || saving) return;
    setSaving(true);
    try {
      await deleteFolderEntity(folder, lists);
      showToast({ message: t('sidebar.folderDeleted', { name: folder.name }) });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={(e) => void handleSubmit(e)} className="flex flex-col gap-4">
      <label className="flex flex-col gap-1.5 text-[12px] font-medium text-[var(--text-secondary)]">
        <span>{t('sidebar.folderName')}</span>
        <Input
          type="text"
          autoFocus
          required
          maxLength={50}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder={t('sidebar.folderNamePlaceholder')}
          className="h-9 text-[14px]"
        />
      </label>

      <FolderDialogActions
        isEditing={folder !== null}
        saving={saving}
        canSubmit={!saving && name.trim().length > 0}
        onDelete={() => void handleDelete()}
      />
    </form>
  );
}

export function FolderDialog({
  open,
  onOpenChange,
  folder,
  existingFolders,
  lists,
}: FolderDialogProps) {
  const { t } = useI18n();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="max-w-sm">
        <DialogHeader className="mb-4">
          <DialogTitle className="text-[16px]">
            {folder ? t('sidebar.editFolder') : t('sidebar.createFolder')}
          </DialogTitle>
        </DialogHeader>

        {open ? (
          <FolderDialogForm
            key={folder?.id ?? 'new'}
            folder={folder}
            existingFolders={existingFolders}
            lists={lists}
            onClose={() => onOpenChange(false)}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
