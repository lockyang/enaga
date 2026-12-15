import { ChevronRight, Folder, FolderPlus, Pencil, Plus } from 'lucide-react';
import { m } from 'motion/react';
import { useState } from 'react';
import type { FolderEntity, ListEntity } from '../../core/types';
import { repos } from '../../db/singleton';
import { useI18n } from '../../i18n';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import { SPRING_SNAPPY } from '../../ui/motion/presets';
import { RollingNumber } from '../../ui/motion/RollingNumber';
import { resolvePaletteColor } from '../../ui/palette';

interface SidebarListsTreeProps {
  readonly folders: readonly FolderEntity[];
  readonly lists: readonly ListEntity[];
  readonly listCounts: Readonly<Record<string, number>>;
  readonly onCreateList: () => void;
  readonly onEditList: (list: ListEntity) => void;
  readonly onCreateFolder: () => void;
  readonly onEditFolder: (folder: FolderEntity) => void;
  readonly onSelect?: (() => void) | undefined;
}

function ListItemRow({
  list,
  count,
  isActive,
  resolvedTheme,
  indented,
  onOpen,
  onEdit,
}: {
  readonly list: ListEntity;
  readonly count: number;
  readonly isActive: boolean;
  readonly resolvedTheme: 'light' | 'dark';
  readonly indented: boolean;
  readonly onOpen: () => void;
  readonly onEdit: () => void;
}) {
  const { t } = useI18n();
  return (
    <div
      className={`group relative flex h-8 items-center justify-between rounded-[var(--radius-sm)] pr-1.5 transition-[background-color,color,transform] duration-[var(--dur-instant)] active:scale-[0.98] ${
        indented ? 'pl-6' : 'pl-2.5'
      } ${
        isActive
          ? 'text-[var(--text-primary)]'
          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
      }`}
    >
      {isActive ? (
        <m.span
          layoutId="sidebar-active-pill"
          transition={SPRING_SNAPPY}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-[var(--radius-sm)] bg-[var(--bg-selected)]"
        />
      ) : null}

      <button
        type="button"
        data-testid={`custom-list-${list.id}`}
        aria-current={isActive ? 'page' : undefined}
        onClick={onOpen}
        className="relative z-10 flex min-w-0 flex-1 items-center gap-2.5 text-left text-[13px] font-medium"
      >
        <span
          aria-hidden="true"
          style={{ backgroundColor: resolvePaletteColor(list.color, resolvedTheme) }}
          className="h-1.5 w-1.5 shrink-0 rounded-full transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] group-hover:scale-125"
        />
        <span className="truncate">{list.name}</span>
      </button>

      <div className="relative z-10 flex items-center gap-1">
        <button
          type="button"
          aria-label={t('sidebar.editListAria', { name: list.name })}
          onClick={onEdit}
          className="hidden h-5 w-5 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-transform duration-[var(--dur-instant)] group-hover:flex hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)] active:scale-90"
        >
          <Pencil className="h-3 w-3" />
        </button>
        <RollingNumber
          value={count}
          className="min-w-[16px] justify-end text-right text-[11px] font-medium text-[var(--text-muted)]"
        />
      </div>
    </div>
  );
}

function FolderBranch({
  folder,
  folderLists,
  listCounts,
  activeListId,
  activeTagId,
  resolvedTheme,
  onToggle,
  onEditFolder,
  onOpenList,
  onEditList,
}: {
  readonly folder: FolderEntity;
  readonly folderLists: readonly ListEntity[];
  readonly listCounts: Readonly<Record<string, number>>;
  readonly activeListId: string | null;
  readonly activeTagId: string | null;
  readonly resolvedTheme: 'light' | 'dark';
  readonly onToggle: () => void;
  readonly onEditFolder: () => void;
  readonly onOpenList: (listId: string) => void;
  readonly onEditList: (list: ListEntity) => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col">
      <div className="group flex h-8 items-center justify-between rounded-[var(--radius-sm)] px-2 text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]">
        <button
          type="button"
          aria-expanded={!folder.collapsed}
          onClick={onToggle}
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-[13px] font-medium"
        >
          <ChevronRight
            style={{
              transform: folder.collapsed ? 'rotate(0deg)' : 'rotate(90deg)',
              transition: 'transform 160ms var(--ease-standard)',
            }}
            className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]"
          />
          <Folder className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
          <span className="truncate">{folder.name}</span>
        </button>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label={t('sidebar.editFolderAria', { name: folder.name })}
            onClick={onEditFolder}
            className="hidden h-5 w-5 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] group-hover:flex hover:bg-[var(--bg-canvas)] hover:text-[var(--text-primary)]"
          >
            <Pencil className="h-3 w-3" />
          </button>
          <span className="tabular-readout text-[11px] font-medium text-[var(--text-muted)]">
            {folderLists.length}
          </span>
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateRows: folder.collapsed ? '0fr' : '1fr',
          transition: 'grid-template-rows 200ms var(--ease-standard)',
        }}
      >
        <div className="overflow-hidden">
          {folderLists.map((list) => (
            <ListItemRow
              key={list.id}
              list={list}
              count={listCounts[list.id] ?? 0}
              isActive={activeTagId === null && activeListId === list.id}
              resolvedTheme={resolvedTheme}
              indented
              onOpen={() => onOpenList(list.id)}
              onEdit={() => onEditList(list)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function ListsTreeHeader({
  onCreateFolder,
  onCreateList,
}: {
  readonly onCreateFolder: () => void;
  readonly onCreateList: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="mb-1 flex items-center justify-between px-2">
      <span className="text-[11px] font-medium tracking-wide text-[var(--text-muted)]">
        {t('nav.lists')}
      </span>
      <div className="flex items-center gap-0.5">
        <button
          type="button"
          data-testid="create-folder-btn"
          aria-label={t('sidebar.createFolder')}
          title={t('sidebar.createFolder')}
          onClick={onCreateFolder}
          className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-[background-color,color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-90"
        >
          <FolderPlus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          data-testid="create-list-btn"
          aria-label={t('sidebar.createList')}
          title={t('sidebar.createList')}
          onClick={onCreateList}
          className="group flex h-6 w-6 items-center justify-center rounded-[var(--radius-xs)] text-[var(--text-muted)] transition-[background-color,color,transform] duration-[var(--dur-instant)] ease-[var(--ease-spring)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-90"
        >
          <Plus className="h-3.5 w-3.5 transition-transform duration-[var(--dur-normal)] ease-[var(--ease-spring)] group-hover:rotate-90" />
        </button>
      </div>
    </div>
  );
}

function ArchivedListsSection({
  archivedLists,
  listCounts,
  activeListId,
  activeTagId,
  resolvedTheme,
  onOpenList,
  onEditList,
}: {
  readonly archivedLists: readonly ListEntity[];
  readonly listCounts: Readonly<Record<string, number>>;
  readonly activeListId: string | null;
  readonly activeTagId: string | null;
  readonly resolvedTheme: 'light' | 'dark';
  readonly onOpenList: (listId: string) => void;
  readonly onEditList: (list: ListEntity) => void;
}) {
  const { t } = useI18n();
  const [showArchived, setShowArchived] = useState(false);
  if (archivedLists.length === 0) return null;

  return (
    <div className="mt-1">
      <button
        type="button"
        onClick={() => setShowArchived((prev) => !prev)}
        className="flex h-7 w-full items-center justify-between px-2.5 text-[11px] font-medium text-[var(--text-muted)] transition-colors hover:text-[var(--text-secondary)]"
      >
        <span className="flex items-center gap-1">
          <ChevronRight
            style={{
              transform: showArchived ? 'rotate(90deg)' : 'rotate(0deg)',
              transition: 'transform 160ms var(--ease-standard)',
            }}
            className="h-3 w-3 shrink-0"
          />
          <span>{t('sidebar.archivedLists')}</span>
        </span>
        <RollingNumber value={archivedLists.length} />
      </button>
      <div
        style={{
          display: 'grid',
          gridTemplateRows: showArchived ? '1fr' : '0fr',
          transition: 'grid-template-rows 200ms var(--ease-standard)',
        }}
      >
        <div className="overflow-hidden">
          {archivedLists.map((list) => (
            <ListItemRow
              key={list.id}
              list={list}
              count={listCounts[list.id] ?? 0}
              isActive={activeTagId === null && activeListId === list.id}
              resolvedTheme={resolvedTheme}
              indented={false}
              onOpen={() => onOpenList(list.id)}
              onEdit={() => onEditList(list)}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

export function SidebarListsTree({
  folders,
  lists,
  listCounts,
  onCreateList,
  onEditList,
  onCreateFolder,
  onEditFolder,
  onSelect,
}: SidebarListsTreeProps) {
  const { t } = useI18n();
  const { route, openList } = useAppNavigation();
  const resolvedTheme = useAppStore((state) => state.resolvedTheme);

  const visibleActiveListId = route.section === 'tasks' ? route.activeListId : null;
  const visibleActiveTagId = route.section === 'tasks' ? route.activeTagId : null;

  const activeLists = lists.filter((item) => !item.archived);
  const archivedLists = lists.filter((item) => item.archived);
  const folderIds = new Set(folders.map((folder) => folder.id));
  const rootLists = activeLists.filter(
    (item) => item.folderId === null || !folderIds.has(item.folderId),
  );

  const handleOpenList = (listId: string) => {
    openList(listId);
    onSelect?.();
  };

  const handleToggleFolder = (folder: FolderEntity) => {
    void repos.updateFolder(folder.id, { collapsed: !folder.collapsed }).then(() => {
      syncController.notifyLocalChange();
    });
  };

  return (
    <section aria-label={t('sidebar.customListsAria')} className="mt-4">
      <ListsTreeHeader onCreateFolder={onCreateFolder} onCreateList={onCreateList} />

      <div className="flex flex-col gap-0.5">
        {folders.map((folder) => (
          <FolderBranch
            key={folder.id}
            folder={folder}
            folderLists={activeLists.filter((item) => item.folderId === folder.id)}
            listCounts={listCounts}
            activeListId={visibleActiveListId}
            activeTagId={visibleActiveTagId}
            resolvedTheme={resolvedTheme}
            onToggle={() => handleToggleFolder(folder)}
            onEditFolder={() => onEditFolder(folder)}
            onOpenList={handleOpenList}
            onEditList={onEditList}
          />
        ))}

        {rootLists.map((list) => (
          <ListItemRow
            key={list.id}
            list={list}
            count={listCounts[list.id] ?? 0}
            isActive={visibleActiveTagId === null && visibleActiveListId === list.id}
            resolvedTheme={resolvedTheme}
            indented={false}
            onOpen={() => handleOpenList(list.id)}
            onEdit={() => onEditList(list)}
          />
        ))}

        {activeLists.length === 0 && folders.length === 0 ? (
          <p className="px-2.5 py-1.5 text-[12px] text-[var(--text-muted)]">
            {t('sidebar.noCustomLists')}
          </p>
        ) : null}

        <ArchivedListsSection
          archivedLists={archivedLists}
          listCounts={listCounts}
          activeListId={visibleActiveListId}
          activeTagId={visibleActiveTagId}
          resolvedTheme={resolvedTheme}
          onOpenList={handleOpenList}
          onEditList={onEditList}
        />
      </div>
    </section>
  );
}
