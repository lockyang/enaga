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

const SORT_LABELS: Record<TaskSortBy, string> = {
  manual: '手动排序',
  dueDate: '截止日期',
  priority: '优先级',
  title: '标题',
};

function MobileHeaderActions() {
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
        aria-label="全局搜索"
      >
        <Search className="h-4 w-4" aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        data-testid="mobile-settings-btn"
        onClick={() => setSettingsOpen(true)}
        aria-label="设置与同步"
      >
        <Settings className="h-4 w-4" aria-hidden="true" />
      </Button>
    </>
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
  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3 md:px-6">
      <div className="flex min-w-0 items-center gap-2.5">
        {showSidebarToggle && onToggleSidebar && (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={onToggleSidebar}
            aria-label="切换导航栏"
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
        {showSort && (
          <Select value={sortBy} onValueChange={(value) => onChangeSort(value as TaskSortBy)}>
            <SelectTrigger
              aria-label="排序方式"
              data-testid="sort-select"
              className="h-7 w-auto min-w-[96px] gap-1.5 border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 text-[11px] font-medium text-[var(--text-primary)]"
            >
              <ArrowUpDown
                className="h-3 w-3 shrink-0 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <SelectValue />
            </SelectTrigger>
            <SelectContent align="end">
              {(Object.keys(SORT_LABELS) as TaskSortBy[]).map((key) => (
                <SelectItem key={key} value={key}>
                  {SORT_LABELS[key]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}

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
              aria-label={`切换到${resolvedTheme === 'light' ? '深色' : '浅色'}主题`}
              className="h-8 gap-1.5 px-2.5 text-[12px]"
            >
              <ThemeIconMorph resolvedTheme={resolvedTheme} iconClassName="h-3.5 w-3.5" />
              <span className="hidden capitalize sm:inline">{resolvedTheme}</span>
            </Button>
          </>
        )}
      </div>
    </header>
  );
}
