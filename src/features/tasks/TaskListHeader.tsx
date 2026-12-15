import { ArrowUpDown, Menu, PanelLeft, Search, Settings } from 'lucide-react';
import { m } from 'motion/react';
import type { MouseEvent } from 'react';
import { Button } from '../../components/ui/button';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '../../components/ui/select';
import { useI18n } from '../../i18n';
import { useAppStore, type ResolvedTheme } from '../../state/appStore';
import { EASE_ENTER } from '../../ui/motion/presets';
import { RollingNumber } from '../../ui/motion/RollingNumber';
import { ThemeIconMorph } from '../../ui/motion/ThemeIconMorph';
import type { TaskSortBy } from './taskQueries';

interface TaskListHeaderProps {
  title: string;
  activeCount: number;
  sortBy: TaskSortBy;
  showSort: boolean;
  resolvedTheme: ResolvedTheme;
  onChangeSort: (sortBy: TaskSortBy) => void;
  onToggleTheme: (event?: MouseEvent<HTMLButtonElement>) => void;
  onToggleSidebar?: (() => void) | undefined;
  showSidebarToggle?: boolean | undefined;
  isMobile?: boolean | undefined;
}

const SORT_LABEL_KEYS: Record<
  TaskSortBy,
  'tasks.sort.manual' | 'tasks.sort.dueDate' | 'tasks.sort.priority' | 'tasks.sort.title'
> = {
  manual: 'tasks.sort.manual',
  dueDate: 'tasks.sort.dueDate',
  priority: 'tasks.sort.priority',
  title: 'tasks.sort.title',
};

function MobileHeaderActions() {
  const { t } = useI18n();
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        data-testid="mobile-search-btn"
        onClick={() => setSearchOpen(true)}
        aria-label={t('tasks.header.searchAria')}
      >
        <Search className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        data-testid="mobile-settings-btn"
        onClick={() => setSettingsOpen(true)}
        aria-label={t('tasks.header.settingsAria')}
      >
        <Settings className="h-4 w-4" aria-hidden="true" />
      </Button>
    </>
  );
}

function TaskListSortSelect({
  sortBy,
  onChangeSort,
}: {
  sortBy: TaskSortBy;
  onChangeSort: (sortBy: TaskSortBy) => void;
}) {
  const { t } = useI18n();
  return (
    <Select value={sortBy} onValueChange={(value) => onChangeSort(value as TaskSortBy)}>
      <SelectTrigger
        aria-label={t('tasks.header.sortAria')}
        data-testid="sort-select"
        className="h-7 w-auto min-w-[96px] gap-1.5 border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 text-[11px] font-medium text-[var(--text-primary)]"
      >
        <ArrowUpDown className="h-3 w-3 shrink-0 text-[var(--text-muted)]" aria-hidden="true" />
        <SelectValue />
      </SelectTrigger>
      <SelectContent align="end">
        {(Object.keys(SORT_LABEL_KEYS) as TaskSortBy[]).map((key) => (
          <SelectItem key={key} value={key}>
            {t(SORT_LABEL_KEYS[key])}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

export function TaskListHeader({
  title,
  activeCount,
  sortBy,
  showSort,
  resolvedTheme,
  onChangeSort,
  onToggleTheme,
  onToggleSidebar,
  showSidebarToggle = false,
  isMobile = false,
}: TaskListHeaderProps) {
  const { t } = useI18n();
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 md:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        {showSidebarToggle && onToggleSidebar && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleSidebar}
            aria-label={t('tasks.header.toggleSidebarAria')}
            data-testid="sidebar-toggle"
            className="shrink-0"
          >
            {isMobile ? (
              <Menu className="h-4 w-4" aria-hidden="true" />
            ) : (
              <PanelLeft className="h-4 w-4" aria-hidden="true" />
            )}
          </Button>
        )}

        <m.h1
          key={title}
          initial={{ opacity: 0.4, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: EASE_ENTER }}
          className="truncate text-[18px] leading-6 font-semibold tracking-[-0.02em] text-[var(--text-primary)] md:text-[20px] md:leading-7"
        >
          {title}
        </m.h1>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        {showSort && <TaskListSortSelect sortBy={sortBy} onChangeSort={onChangeSort} />}

        <div className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 py-1">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--accent-ice)]" />
          <RollingNumber
            value={activeCount}
            testId="tabular-counter"
            className="text-[12px] font-medium text-[var(--text-primary)]"
          />
        </div>

        {isMobile && (
          <>
            <MobileHeaderActions />
            <Button
              type="button"
              variant="secondary"
              size="sm"
              data-testid="theme-toggle"
              onClick={onToggleTheme}
              aria-label={t(
                resolvedTheme === 'light'
                  ? 'tasks.header.switchToDarkAria'
                  : 'tasks.header.switchToLightAria',
              )}
              className="h-8 gap-1.5 px-2.5 text-[12px]"
            >
              <ThemeIconMorph resolvedTheme={resolvedTheme} iconClassName="h-3.5 w-3.5" />
              <span className="hidden capitalize sm:inline">
                {t(
                  resolvedTheme === 'light' ? 'tasks.header.themeLight' : 'tasks.header.themeDark',
                )}
              </span>
            </Button>
          </>
        )}
      </div>
    </header>
  );
}
