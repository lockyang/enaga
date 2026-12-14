import { useLiveQuery } from 'dexie-react-hooks';
import { Check, Search, X } from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useState, type KeyboardEvent } from 'react';
import { Input } from '../../components/ui/input';
import { INBOX_LIST_ID, type Priority } from '../../core/types';
import { db, repos } from '../../db/singleton';
import { isImeComposing } from '../../lib/ime';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore } from '../../state/appStore';
import { SPRING_BOUNCE, SPRING_TACTILE } from '../../ui/motion/presets';
import { RollingNumber } from '../../ui/motion/RollingNumber';
import { resolvePaletteColor } from '../../ui/palette';
import { ScrollShadowContainer } from '../../ui/primitives/ScrollShadowContainer';
import {
  searchLocalTasks,
  type SearchPriorityFilter,
  type SearchResultItem,
  type SearchStatusFilter,
} from './searchUtils';

interface SearchPanelProps {
  readonly autoFocus?: boolean | undefined;
  readonly isMobile?: boolean | undefined;
  readonly onClose?: (() => void) | undefined;
}

const STATUS_FILTERS: readonly { readonly value: SearchStatusFilter; readonly label: string }[] = [
  { value: 'all', label: '全部状态' },
  { value: 'active', label: '未完成' },
  { value: 'completed', label: '已完成' },
];

const PRIORITY_FILTERS: readonly {
  readonly value: SearchPriorityFilter;
  readonly label: string;
}[] = [
  { value: 'all', label: '全部优先级' },
  { value: 3, label: '高' },
  { value: 2, label: '中' },
  { value: 1, label: '低' },
  { value: 0, label: '无' },
];

function getPriorityBorderColor(priority: Priority): string {
  switch (priority) {
    case 3:
      return 'var(--priority-high)';
    case 2:
      return 'var(--priority-medium)';
    case 1:
      return 'var(--priority-low)';
    default:
      return 'var(--priority-none)';
  }
}

function SearchInputHeader({
  query,
  autoFocus,
  isMobile,
  onQueryChange,
  onClear,
  onKeyDown,
}: {
  readonly query: string;
  readonly autoFocus: boolean;
  readonly isMobile: boolean;
  readonly onQueryChange: (value: string) => void;
  readonly onClear: () => void;
  readonly onKeyDown: (event: KeyboardEvent<HTMLInputElement>) => void;
}) {
  return (
    <div className="flex items-center gap-2.5 border-b border-[var(--border-subtle)] px-4 py-3 focus-within:ring-2 focus-within:ring-inset focus-within:ring-[var(--accent-ring)]">
      <Search className="h-4 w-4 shrink-0 text-[var(--accent-cobalt)]" />
      <Input
        variant="bare"
        type="search"
        aria-label="搜索任务"
        enterKeyHint="search"
        autoFocus={autoFocus}
        data-testid="search-input"
        value={query}
        onChange={(e) => onQueryChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder="搜索任务标题、备注、子任务、#标签或清单…"
        className="text-[14px]"
      />
      <AnimatePresence>
        {query.length > 0 ? (
          <m.button
            key="search-clear"
            type="button"
            aria-label="清空搜索"
            initial={{ opacity: 0, scale: 0.7 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.7 }}
            whileTap={{ scale: 0.9 }}
            transition={SPRING_BOUNCE}
            onClick={onClear}
            className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-3.5 w-3.5" />
          </m.button>
        ) : null}
      </AnimatePresence>
      {!isMobile ? (
        <kbd className="tabular-readout hidden rounded-[var(--radius-xs)] border border-[var(--border-default)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)] sm:inline-block">
          ESC
        </kbd>
      ) : null}
    </div>
  );
}

function SearchFilterBar({
  statusFilter,
  priorityFilter,
  resultCount,
  onStatusChange,
  onPriorityChange,
}: {
  readonly statusFilter: SearchStatusFilter;
  readonly priorityFilter: SearchPriorityFilter;
  readonly resultCount: number;
  readonly onStatusChange: (next: SearchStatusFilter) => void;
  readonly onPriorityChange: (next: SearchPriorityFilter) => void;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2">
      <div className="flex flex-wrap items-center gap-1.5">
        {STATUS_FILTERS.map((item) => {
          const active = statusFilter === item.value;
          return (
            <button
              key={item.value}
              type="button"
              data-testid={`search-status-${item.value}`}
              onClick={() => onStatusChange(item.value)}
              className={`relative h-6 rounded-[var(--radius-pill)] px-2.5 text-[11px] font-medium transition-colors duration-[var(--dur-instant)] ${
                active
                  ? 'text-[var(--accent-cobalt)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {active ? (
                <m.span
                  layoutId="search-status-pill"
                  transition={SPRING_TACTILE}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[var(--radius-pill)] bg-[var(--accent-subtle)]"
                />
              ) : null}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}

        <span aria-hidden="true" className="mx-0.5 h-3.5 w-px bg-[var(--border-subtle)]" />

        {PRIORITY_FILTERS.map((item) => {
          const active = priorityFilter === item.value;
          return (
            <button
              key={String(item.value)}
              type="button"
              data-testid={`search-priority-${String(item.value)}`}
              onClick={() => onPriorityChange(item.value)}
              className={`relative h-6 rounded-[var(--radius-pill)] px-2 text-[11px] font-medium transition-colors duration-[var(--dur-instant)] ${
                active
                  ? 'text-[var(--accent-cobalt)]'
                  : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
              }`}
            >
              {active ? (
                <m.span
                  layoutId="search-priority-pill"
                  transition={SPRING_TACTILE}
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 rounded-[var(--radius-pill)] bg-[var(--accent-subtle)]"
                />
              ) : null}
              <span className="relative z-10">{item.label}</span>
            </button>
          );
        })}
      </div>

      <span className="tabular-readout text-[11px] font-medium text-[var(--text-muted)]">
        <RollingNumber value={resultCount} /> 条结果
      </span>
    </div>
  );
}

function SearchResultRow({
  item,
  highlighted,
  resolvedTheme,
  onSelect,
}: {
  readonly item: SearchResultItem;
  readonly highlighted: boolean;
  readonly resolvedTheme: 'light' | 'dark';
  readonly onSelect: () => void;
}) {
  const { task, listName, listColor, matchedTags, matchedIn } = item;
  const isCompleted = task.status === 'completed';

  return (
    <button
      type="button"
      data-testid={`search-result-${task.id}`}
      onClick={onSelect}
      className={`relative flex w-full items-center gap-3 overflow-hidden border-b border-[var(--border-subtle)] px-4 py-2.5 text-left transition-colors duration-[var(--dur-instant)] ${
        highlighted ? '' : 'hover:bg-[var(--bg-hover)]'
      }`}
    >
      {highlighted ? (
        <m.span
          layoutId="search-active-highlight"
          transition={SPRING_TACTILE}
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[var(--bg-selected)]"
        />
      ) : null}

      <span
        aria-hidden="true"
        style={{ borderColor: getPriorityBorderColor(task.priority) }}
        className={`relative z-10 flex h-4 w-4 shrink-0 items-center justify-center rounded-[var(--radius-xs)] border-[1.5px] ${
          isCompleted
            ? 'bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)]'
            : 'bg-transparent'
        }`}
      >
        {isCompleted ? <Check className="h-3 w-3" strokeWidth={2.5} /> : null}
      </span>

      <div className="relative z-10 min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <span
            className={`truncate text-[14px] ${
              isCompleted
                ? 'text-[var(--text-disabled)] line-through'
                : 'text-[var(--text-primary)]'
            }`}
          >
            {task.title}
          </span>
          {matchedIn.length > 0 ? (
            <span className="shrink-0 rounded-[var(--radius-xs)] bg-[var(--bg-hover)] px-1.5 py-0.5 text-[10px] text-[var(--text-muted)]">
              {matchedIn.join('·')}
            </span>
          ) : null}
        </div>

        <div className="mt-0.5 flex flex-wrap items-center gap-2 text-[11px] text-[var(--text-secondary)]">
          <span className="inline-flex items-center gap-1">
            <span
              aria-hidden="true"
              style={{
                backgroundColor: listColor
                  ? resolvePaletteColor(listColor, resolvedTheme)
                  : 'var(--text-muted)',
              }}
              className="h-1.5 w-1.5 rounded-full"
            />
            <span>{listName}</span>
          </span>

          {matchedTags.map((tag) => (
            <span key={tag.id} className="text-[var(--text-muted)]">
              #{tag.name}
            </span>
          ))}
        </div>
      </div>

      {task.dueDate ? (
        <span className="tabular-readout relative z-10 shrink-0 text-[11px] font-medium text-[var(--text-muted)]">
          {task.dueDate}
          {task.dueTime ? ` ${task.dueTime}` : ''}
        </span>
      ) : null}
    </button>
  );
}

export function SearchPanel({ autoFocus = false, isMobile = false, onClose }: SearchPanelProps) {
  const resolvedTheme = useAppStore((state) => state.resolvedTheme);
  const { openSmartView, openList } = useAppNavigation();

  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<SearchStatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<SearchPriorityFilter>('all');
  const [activeIndex, setActiveIndex] = useState(0);

  const tasks = useLiveQuery(() => db.tasks.toArray(), [], []);
  const lists = useLiveQuery(() => repos.listLists(), [], []);
  const tags = useLiveQuery(() => repos.listTags(), [], []);

  const results = searchLocalTasks(tasks, lists, tags, query, statusFilter, priorityFilter);
  const clampedIndex = results.length === 0 ? -1 : Math.min(activeIndex, results.length - 1);

  const jumpToResult = (item: SearchResultItem) => {
    const { task } = item;
    if (task.status === 'completed') openSmartView('completed', task.id);
    else if (task.listId === INBOX_LIST_ID) openSmartView('inbox', task.id);
    else openList(task.listId, task.id);
    onClose?.();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (isImeComposing(event)) return;
    if (results.length === 0) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % results.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + results.length) % results.length);
    } else if (event.key === 'Enter' && clampedIndex >= 0) {
      const selected = results[clampedIndex];
      if (selected) {
        event.preventDefault();
        jumpToResult(selected);
      }
    }
  };

  return (
    <search
      data-testid="search-panel"
      aria-label="任务搜索"
      className="flex h-full flex-col bg-[var(--bg-elevated)]"
    >
      <SearchInputHeader
        query={query}
        autoFocus={autoFocus}
        isMobile={isMobile}
        onQueryChange={(value) => {
          setQuery(value);
          setActiveIndex(0);
        }}
        onClear={() => setQuery('')}
        onKeyDown={handleKeyDown}
      />

      <SearchFilterBar
        statusFilter={statusFilter}
        priorityFilter={priorityFilter}
        resultCount={results.length}
        onStatusChange={(next) => {
          setStatusFilter(next);
          setActiveIndex(0);
        }}
        onPriorityChange={(next) => {
          setPriorityFilter(next);
          setActiveIndex(0);
        }}
      />

      <ScrollShadowContainer shadowSize="sm">
        {results.length === 0 ? (
          <div className="flex flex-col items-center justify-center px-4 py-12 text-center">
            <p className="text-[13px] font-medium text-[var(--text-secondary)]">未找到匹配的任务</p>
            <p className="mt-1 text-[12px] text-[var(--text-muted)]">
              支持按标题、备注、子任务、标签或清单名称即时检索
            </p>
          </div>
        ) : (
          results.map((item, idx) => (
            <SearchResultRow
              key={item.task.id}
              item={item}
              highlighted={!isMobile && idx === clampedIndex}
              resolvedTheme={resolvedTheme}
              onSelect={() => jumpToResult(item)}
            />
          ))
        )}
      </ScrollShadowContainer>
    </search>
  );
}
