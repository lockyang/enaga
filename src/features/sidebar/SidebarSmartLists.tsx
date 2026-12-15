import {
  Calendar,
  CalendarDays,
  CheckCircle2,
  Inbox,
  Layers,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { m } from 'motion/react';
import type { SmartViewType } from '../../db/taskRepository';
import { useI18n, type TranslationKey } from '../../i18n';
import { useAppNavigation } from '../../router/useAppNavigation';
import { SPRING_SNAPPY } from '../../ui/motion/presets';
import { RollingNumber } from '../../ui/motion/RollingNumber';
import type { SidebarCounts } from './sidebarCounts';

interface SmartListMeta {
  readonly id: SmartViewType;
  readonly labelKey: TranslationKey;
  readonly icon: LucideIcon;
  readonly showZero: boolean;
}

const SMART_LIST_ITEMS: readonly SmartListMeta[] = [
  { id: 'inbox', labelKey: 'nav.inbox', icon: Inbox, showZero: true },
  { id: 'today', labelKey: 'nav.today', icon: Calendar, showZero: true },
  { id: 'next7', labelKey: 'nav.next7', icon: CalendarDays, showZero: true },
  { id: 'all', labelKey: 'nav.all', icon: Layers, showZero: true },
  { id: 'completed', labelKey: 'nav.completed', icon: CheckCircle2, showZero: false },
  { id: 'trash', labelKey: 'nav.trash', icon: Trash2, showZero: false },
];

interface SidebarSmartListsProps {
  readonly counts: SidebarCounts;
  readonly onSelect?: (() => void) | undefined;
}

export function SidebarSmartLists({ counts, onSelect }: SidebarSmartListsProps) {
  const { t } = useI18n();
  const { route, openSmartView } = useAppNavigation();

  const handleSelect = (view: SmartViewType) => {
    openSmartView(view);
    onSelect?.();
  };

  return (
    <nav aria-label={t('nav.smartListsAria')} className="flex flex-col gap-0.5">
      {SMART_LIST_ITEMS.map((item) => {
        const Icon = item.icon;
        const isActive =
          route.section === 'tasks' &&
          route.activeListId === null &&
          route.activeTagId === null &&
          route.activeView === item.id;
        const count = counts[item.id];
        const showCount = item.showZero || count > 0;

        return (
          <button
            key={item.id}
            type="button"
            data-testid={`smart-list-${item.id}`}
            aria-current={isActive ? 'page' : undefined}
            onClick={() => handleSelect(item.id)}
            className={
              isActive
                ? 'group relative flex h-8 w-full items-center justify-between rounded-[var(--radius-sm)] px-2.5 text-[13px] font-medium text-[var(--text-primary)] transition-transform duration-[var(--dur-instant)] active:scale-[0.98]'
                : 'group relative flex h-8 w-full items-center justify-between rounded-[var(--radius-sm)] px-2.5 text-[13px] text-[var(--text-secondary)] transition-[background-color,color,transform] duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)] active:scale-[0.98]'
            }
          >
            {isActive ? (
              <m.span
                layoutId="sidebar-active-pill"
                transition={SPRING_SNAPPY}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[var(--radius-sm)] bg-[var(--bg-selected)]"
              />
            ) : null}

            <span className="relative z-10 flex min-w-0 items-center gap-2.5">
              <Icon
                className={
                  isActive
                    ? 'h-4 w-4 shrink-0 text-[var(--accent-cobalt)] transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] group-hover:scale-110'
                    : 'h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] group-hover:scale-110'
                }
              />
              <span className="truncate">{t(item.labelKey)}</span>
            </span>

            {showCount ? (
              <RollingNumber
                value={count}
                testId={`smart-list-count-${item.id}`}
                className={
                  isActive
                    ? 'relative z-10 text-[11px] font-medium text-[var(--accent-cobalt)]'
                    : 'relative z-10 text-[11px] font-medium text-[var(--text-muted)]'
                }
              />
            ) : null}
          </button>
        );
      })}
    </nav>
  );
}
