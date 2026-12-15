import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarDays,
  Flame,
  HelpCircle,
  LayoutGrid,
  Moon,
  Settings,
  Sun,
  Timer,
} from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import type { FolderEntity, ListEntity, TagEntity } from '../../core/types';
import { db, repos } from '../../db/singleton';
import { useI18n, type TranslationKey } from '../../i18n';
import { prefetchModal, prefetchSection } from '../../router/routePrefetch';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore, type AppSection } from '../../state/appStore';
import { toggleAndPersistTheme } from '../../ui/motion/themeTransition';
import { ScrollShadowContainer } from '../../ui/primitives/ScrollShadowContainer';
import { useTodayIso } from '../tasks/useTodayIso';
import { FolderDialog } from './FolderDialog';
import { ListDialog } from './ListDialog';
import { computeSidebarCounts } from './sidebarCounts';
import { SidebarListsTree } from './SidebarListsTree';
import { SidebarSmartLists } from './SidebarSmartLists';
import { SidebarSyncPill } from './SidebarSyncPill';
import { SidebarTagsSection } from './SidebarTagsSection';
import { TagDialog } from './TagDialog';

export interface SidebarContentProps {
  readonly onNavigate?: (() => void) | undefined;
  readonly isMobile?: boolean | undefined;
  readonly showRailFallbacks?: boolean | undefined;
}

function useSidebarDialogs() {
  const [listDialogOpen, setListDialogOpen] = useState(false);
  const [editingList, setEditingList] = useState<ListEntity | null>(null);
  const [folderDialogOpen, setFolderDialogOpen] = useState(false);
  const [editingFolder, setEditingFolder] = useState<FolderEntity | null>(null);
  const [tagDialogOpen, setTagDialogOpen] = useState(false);
  const [editingTag, setEditingTag] = useState<TagEntity | null>(null);

  return {
    listDialogOpen,
    setListDialogOpen,
    editingList,
    openCreateList: () => {
      setEditingList(null);
      setListDialogOpen(true);
    },
    openEditList: (list: ListEntity) => {
      setEditingList(list);
      setListDialogOpen(true);
    },
    folderDialogOpen,
    setFolderDialogOpen,
    editingFolder,
    openCreateFolder: () => {
      setEditingFolder(null);
      setFolderDialogOpen(true);
    },
    openEditFolder: (folder: FolderEntity) => {
      setEditingFolder(folder);
      setFolderDialogOpen(true);
    },
    tagDialogOpen,
    setTagDialogOpen,
    editingTag,
    openCreateTag: () => {
      setEditingTag(null);
      setTagDialogOpen(true);
    },
    openEditTag: (tag: TagEntity) => {
      setEditingTag(tag);
      setTagDialogOpen(true);
    },
  };
}

function SidebarFooterActions({
  conflictCount,
  onOpenGuide,
  onOpenSettings,
}: {
  readonly conflictCount: number;
  readonly onOpenGuide: () => void;
  readonly onOpenSettings: () => void;
}) {
  const { t } = useI18n();
  const resolvedTheme = useAppStore((state) => state.resolvedTheme);

  const handleToggleTheme = (event: MouseEvent<HTMLButtonElement>) => {
    toggleAndPersistTheme(event);
  };

  return (
    <div className="mt-2 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2.5">
      <button
        type="button"
        data-testid="sidebar-theme-toggle"
        onClick={handleToggleTheme}
        aria-label={
          resolvedTheme === 'dark' ? t('app.sidebarSwitchToLight') : t('app.sidebarSwitchToDark')
        }
        className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] px-2 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      >
        {resolvedTheme === 'dark' ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
        <span>{resolvedTheme === 'dark' ? t('app.lightShort') : t('app.darkShort')}</span>
      </button>

      <div className="flex items-center gap-0.5">
        <button
          type="button"
          data-testid="sidebar-guide-btn"
          onPointerEnter={() => prefetchModal('guide')}
          onTouchStart={() => prefetchModal('guide')}
          onClick={onOpenGuide}
          aria-label={t('app.openGuide')}
          className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-sm)] px-2 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <HelpCircle className="h-4 w-4" />
          <span>{t('app.guideShort')}</span>
        </button>

        <button
          type="button"
          data-testid="sidebar-settings-btn"
          onPointerEnter={() => prefetchModal('settings')}
          onTouchStart={() => prefetchModal('settings')}
          onClick={onOpenSettings}
          aria-label={t('app.openSettings')}
          className="inline-flex h-8 items-center gap-1.5 rounded-[var(--radius-sm)] px-2 text-[12px] font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <Settings className="h-4 w-4" />
          <span>{t('app.settings')}</span>
          {conflictCount > 0 ? (
            <span className="tabular-readout rounded-[var(--radius-pill)] bg-[var(--priority-high-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--status-danger)]">
              {conflictCount}
            </span>
          ) : null}
        </button>
      </div>
    </div>
  );
}

const V2_NAV_ITEMS: ReadonlyArray<{
  id: Exclude<AppSection, 'tasks'>;
  labelKey: TranslationKey;
  icon: typeof LayoutGrid;
}> = [
  { id: 'eisenhower', labelKey: 'nav.eisenhower', icon: LayoutGrid },
  { id: 'calendar', labelKey: 'nav.calendar', icon: CalendarDays },
  { id: 'pomodoro', labelKey: 'nav.pomodoro', icon: Timer },
  { id: 'habits', labelKey: 'nav.habits', icon: Flame },
];

function SidebarV2Section({ onNavigate }: { readonly onNavigate?: (() => void) | undefined }) {
  const { t } = useI18n();
  const { route, openSection } = useAppNavigation();

  const handleSelect = (section: Exclude<AppSection, 'tasks'>) => {
    openSection(section);
    onNavigate?.();
  };

  return (
    <section
      aria-label={t('nav.productivityViewsAria')}
      className="mt-3 border-t border-[var(--border-subtle)] pt-2.5"
    >
      <div className="mb-1 px-2 text-[11px] font-medium text-[var(--text-muted)]">
        {t('nav.views')}
      </div>
      <div className="flex flex-col gap-0.5">
        {V2_NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = route.section === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`nav-v2-${item.id}`}
              onPointerEnter={() => prefetchSection(item.id)}
              onTouchStart={() => prefetchSection(item.id)}
              onClick={() => handleSelect(item.id)}
              className={`flex h-8 w-full items-center gap-2 rounded-[var(--radius-sm)] px-2 text-[13px] transition-colors ${
                active
                  ? 'bg-[var(--bg-selected)] font-medium text-[var(--accent-cobalt)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{t(item.labelKey)}</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}

function SidebarBrandHeader() {
  return (
    <div className="mb-2 flex items-center gap-2 px-2 pt-0.5">
      <img src="/icons/favicon.svg" alt="Enaga" className="h-5 w-5 shrink-0" />
      <span className="text-[14px] font-semibold tracking-tight text-[var(--text-primary)]">
        Enaga
      </span>
    </div>
  );
}

function SidebarLegalFooter() {
  const { t } = useI18n();
  return (
    <div className="mt-2 flex items-center gap-2 px-2 pt-1 text-[11px] text-[var(--text-muted)]">
      <span>Enaga</span>
      <span aria-hidden="true">·</span>
      <a
        href="/privacy"
        target="_blank"
        rel="noopener noreferrer"
        title={t('app.privacyPolicy')}
        className="hover:text-[var(--text-primary)] hover:underline"
      >
        {t('app.privacyPolicy')}
      </a>
      <span aria-hidden="true">·</span>
      <a
        href="/terms"
        target="_blank"
        rel="noopener noreferrer"
        title={t('app.termsOfService')}
        className="hover:text-[var(--text-primary)] hover:underline"
      >
        {t('app.termsOfService')}
      </a>
    </div>
  );
}

export function SidebarContent({
  onNavigate,
  isMobile = false,
  showRailFallbacks = false,
}: SidebarContentProps) {
  const setSettingsOpen = useAppStore((state) => state.setSettingsOpen);
  const openGuide = useAppStore((state) => state.openGuide);
  const setMobileDrawerOpen = useAppStore((state) => state.setMobileDrawerOpen);
  const dialogs = useSidebarDialogs();
  const showSecondaryNav = isMobile || showRailFallbacks;

  const tasks = useLiveQuery(() => db.tasks.toArray(), [], []);
  const lists = useLiveQuery(() => repos.listLists(), [], []);
  const folders = useLiveQuery(() => repos.listFolders(), [], []);
  const tags = useLiveQuery(() => repos.listTags(), [], []);
  const settings = useLiveQuery(() => repos.getSettings(), []);
  const conflicts = useLiveQuery(() => repos.listConflicts(true), [], []);

  const todayIso = useTodayIso();
  const counts = computeSidebarCounts(tasks, todayIso, settings?.showOverdueInToday ?? true);

  const handleOpenSettings = () => {
    if (isMobile) setMobileDrawerOpen(false);
    setSettingsOpen(true);
    onNavigate?.();
  };

  const handleOpenGuide = () => {
    if (isMobile) setMobileDrawerOpen(false);
    openGuide();
    onNavigate?.();
  };

  return (
    <div
      data-testid="sidebar-content"
      className="flex h-full flex-col bg-[var(--bg-sidebar)] px-2.5 py-3 text-[var(--text-primary)]"
    >
      <SidebarBrandHeader />
      <SidebarSyncPill onOpenSettings={handleOpenSettings} />

      <ScrollShadowContainer shadowSize="sm" scrollClassName="pr-0.5">
        <SidebarSmartLists counts={counts} onSelect={onNavigate} />
        {showSecondaryNav ? <SidebarV2Section onNavigate={onNavigate} /> : null}
        <SidebarListsTree
          folders={folders}
          lists={lists}
          listCounts={counts.byList}
          onCreateList={dialogs.openCreateList}
          onEditList={dialogs.openEditList}
          onCreateFolder={dialogs.openCreateFolder}
          onEditFolder={dialogs.openEditFolder}
          onSelect={onNavigate}
        />
        <SidebarTagsSection
          tags={tags}
          tagCounts={counts.byTag}
          onCreateTag={dialogs.openCreateTag}
          onEditTag={dialogs.openEditTag}
          onSelect={onNavigate}
        />
      </ScrollShadowContainer>

      {showSecondaryNav ? (
        <SidebarFooterActions
          conflictCount={conflicts.length}
          onOpenGuide={handleOpenGuide}
          onOpenSettings={handleOpenSettings}
        />
      ) : null}

      <SidebarLegalFooter />

      <ListDialog
        open={dialogs.listDialogOpen}
        onOpenChange={dialogs.setListDialogOpen}
        list={dialogs.editingList}
        folders={folders}
        existingLists={lists}
      />
      <FolderDialog
        open={dialogs.folderDialogOpen}
        onOpenChange={dialogs.setFolderDialogOpen}
        folder={dialogs.editingFolder}
        existingFolders={folders}
        lists={lists}
      />
      <TagDialog
        open={dialogs.tagDialogOpen}
        onOpenChange={dialogs.setTagDialogOpen}
        tag={dialogs.editingTag}
        existingTags={tags}
      />
    </div>
  );
}
