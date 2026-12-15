import { useLiveQuery } from 'dexie-react-hooks';
import {
  CalendarCheck2,
  CalendarDays,
  ClipboardPaste,
  Flame,
  Menu,
  Plus,
  Search,
  Settings,
  Timer,
} from 'lucide-react';
import { AnimatePresence, m } from 'motion/react';
import { useCallback, useMemo, useRef } from 'react';
import { DEFAULT_PM_THRESHOLD_HOUR, DEFAULT_SETTINGS_ID, type TaskEntity } from '../../core/types';
import { db, repos } from '../../db/singleton';
import { SidebarContent } from '../../features/sidebar/SidebarContent';
import { triggerInteractiveClipboardScan } from '../../features/tasks/clipboardActions';
import { QuickAddSheet } from '../../features/tasks/QuickAddSheet';
import { TaskDetailPanel } from '../../features/tasks/TaskDetailPanel';
import { useI18n, type TranslationKey } from '../../i18n';
import type { AppLayoutOutletContext } from '../../router/layoutContext';
import { prefetchModal, prefetchSection } from '../../router/routePrefetch';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore, type MobileTab } from '../../state/appStore';
import { SwipeableDrawer } from '../gestures/SwipeableDrawer';
import { AnimatedRouteOutlet } from '../motion/AnimatedRouteOutlet';
import { SPRING_BOUNCE, SPRING_CHECK, SPRING_TACTILE } from '../motion/presets';
import { RollingNumber } from '../motion/RollingNumber';
import { ThemeIconMorph } from '../motion/ThemeIconMorph';
import { toggleAndPersistTheme } from '../motion/themeTransition';

interface MobileShellProps {
  onVisibleTasksChange: (tasks: TaskEntity[]) => void;
}

const MOBILE_TABS: ReadonlyArray<{
  id: MobileTab;
  labelKey: TranslationKey;
  icon: typeof CalendarCheck2;
}> = [
  { id: 'today', labelKey: 'nav.tasks', icon: CalendarCheck2 },
  { id: 'calendar', labelKey: 'nav.calendar', icon: CalendarDays },
  { id: 'pomodoro', labelKey: 'nav.pomodoroShort', icon: Timer },
  { id: 'habits', labelKey: 'nav.habitsShort', icon: Flame },
];

const TAB_TITLE_KEYS: Record<Exclude<MobileTab, 'today'>, TranslationKey> = {
  calendar: 'nav.calendar',
  pomodoro: 'nav.pomodoro',
  habits: 'nav.habits',
};

function MobileSubTabHeader({
  title,
  activeCount,
  onOpenDrawer,
}: {
  title: string;
  activeCount: number;
  onOpenDrawer: () => void;
}) {
  const { t } = useI18n();
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);

  return (
    <header className="flex shrink-0 items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={onOpenDrawer}
          aria-label={t('nav.openDrawer')}
          data-testid="sidebar-toggle"
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
        >
          <Menu className="h-4 w-4" />
        </button>
        <h1 className="text-[18px] leading-6 font-semibold tracking-[-0.02em] text-[var(--text-primary)]">
          {title}
        </h1>
      </div>

      <div className="flex items-center gap-1.5">
        <div className="flex items-center gap-1.5 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 py-1">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-[var(--accent-ice)]" />
          <RollingNumber
            value={activeCount}
            testId="tabular-counter"
            className="text-[12px] font-medium text-[var(--text-primary)]"
          />
        </div>

        <button
          type="button"
          data-testid="mobile-search-btn"
          onPointerEnter={() => prefetchModal('search')}
          onTouchStart={() => prefetchModal('search')}
          onClick={() => setSearchOpen(true)}
          aria-label={t('app.search')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)] active:scale-90 motion-safe:transition-[background-color,transform] motion-reduce:transition-colors"
        >
          <Search className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-testid="mobile-settings-btn"
          onPointerEnter={() => prefetchModal('settings')}
          onTouchStart={() => prefetchModal('settings')}
          onClick={() => setSettingsOpen(true)}
          aria-label={t('app.settingsAndSync')}
          className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-sm)] text-[var(--text-secondary)] transition-colors duration-[var(--dur-instant)] hover:bg-[var(--bg-hover)] active:scale-90 motion-safe:transition-[background-color,transform] motion-reduce:transition-colors"
        >
          <Settings className="h-4 w-4" />
        </button>

        <button
          type="button"
          data-testid="theme-toggle"
          onClick={(e) => toggleAndPersistTheme(e)}
          aria-label={resolvedTheme === 'light' ? t('app.switchToDark') : t('app.switchToLight')}
          className="inline-flex h-8 items-center gap-1 rounded-[var(--radius-sm)] border border-[var(--border-default)] bg-[var(--bg-elevated)] px-2 text-[12px] font-medium text-[var(--text-primary)] active:scale-90 motion-safe:transition-transform motion-safe:duration-[var(--dur-instant)]"
        >
          <ThemeIconMorph resolvedTheme={resolvedTheme} iconClassName="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}

function MobileBottomNav({
  mobileTab,
  onSelectTab,
}: {
  mobileTab: MobileTab;
  onSelectTab: (tab: MobileTab) => void;
}) {
  const { t } = useI18n();
  return (
    <nav
      aria-label={t('nav.mobileBottomNavAria')}
      className="safe-area-bottom z-20 grid shrink-0 grid-cols-4 border-t border-[var(--border-subtle)] bg-[var(--bg-sidebar)] px-2 pt-1.5 pb-1.5"
    >
      {MOBILE_TABS.map((tab) => {
        const Icon = tab.icon;
        const active = mobileTab === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            data-testid={`mobile-tab-${tab.id}`}
            aria-current={active ? 'page' : undefined}
            onPointerEnter={() => prefetchSection(tab.id === 'today' ? 'tasks' : tab.id)}
            onTouchStart={() => prefetchSection(tab.id === 'today' ? 'tasks' : tab.id)}
            onClick={() => onSelectTab(tab.id)}
            className={`relative flex flex-col items-center gap-0.5 py-1 text-[11px] font-medium transition-colors duration-[var(--dur-instant)] active:scale-95 motion-safe:transition-[color,transform] motion-reduce:transition-colors ${
              active ? 'text-[var(--accent-cobalt)]' : 'text-[var(--text-muted)]'
            }`}
          >
            {active ? (
              <m.span
                layoutId="mobile-tab-indicator"
                transition={SPRING_TACTILE}
                aria-hidden="true"
                className="pointer-events-none absolute -top-1.5 left-1/2 h-[2.5px] w-7 -translate-x-1/2 rounded-b-full bg-[var(--accent-cobalt)]"
              />
            ) : null}
            <m.span
              animate={{ scale: active ? [0.85, 1.14, 1] : 1, y: active ? -1 : 0 }}
              transition={SPRING_CHECK}
              className="inline-flex"
            >
              <Icon className="h-4 w-4" />
            </m.span>
            <span>{t(tab.labelKey)}</span>
          </button>
        );
      })}
    </nav>
  );
}

function MobileDrawer({
  open,
  onClose,
  onNavigate,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: () => void;
}) {
  const { t } = useI18n();
  return (
    <SwipeableDrawer
      open={open}
      onClose={onClose}
      ariaLabel={t('nav.mobileDrawerAria')}
      testId="mobile-drawer"
      widthPx={264}
      asideClassName="safe-area-top safe-area-bottom relative z-10 h-full w-[264px] border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]"
    >
      <SidebarContent isMobile onNavigate={onNavigate} />
    </SwipeableDrawer>
  );
}

function MobileFloatingActions({
  visible,
  onQuickAdd,
}: {
  readonly visible: boolean;
  readonly onQuickAdd: () => void;
}) {
  const { t } = useI18n();
  return (
    <AnimatePresence>
      {visible && (
        <m.button
          key="mobile-clipboard"
          type="button"
          data-testid="mobile-clipboard-btn"
          aria-label={t('app.scanClipboard')}
          initial={{ scale: 0.7, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0.7, opacity: 0 }}
          whileTap={{ scale: 0.9 }}
          transition={SPRING_BOUNCE}
          onClick={() => void triggerInteractiveClipboardScan(true)}
          style={{ boxShadow: 'var(--shadow-elevated)' }}
          className="fixed right-5 bottom-[calc(8.25rem+env(safe-area-inset-bottom,0px))] z-30 flex h-10 w-10 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[var(--text-primary)]"
        >
          <ClipboardPaste className="h-4 w-4" aria-hidden="true" />
        </m.button>
      )}
      {visible && (
        <m.button
          key="mobile-fab"
          type="button"
          data-testid="mobile-fab"
          aria-label={t('app.quickAddTask')}
          initial={{ scale: 0.7, opacity: 0, rotate: -35 }}
          animate={{ scale: 1, opacity: 1, rotate: 0 }}
          exit={{ scale: 0.7, opacity: 0, rotate: 35 }}
          whileTap={{ scale: 0.9 }}
          transition={SPRING_BOUNCE}
          onClick={onQuickAdd}
          style={{ boxShadow: 'var(--shadow-elevated)' }}
          className="fixed right-4 bottom-[calc(4.5rem+env(safe-area-inset-bottom,0px))] z-30 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--accent-cobalt)] text-[var(--accent-on-primary)]"
        >
          <Plus className="h-5 w-5" />
        </m.button>
      )}
    </AnimatePresence>
  );
}

export function MobileShell({ onVisibleTasksChange }: MobileShellProps) {
  const { t } = useI18n();
  const { route, openMobileTab } = useAppNavigation();
  const mobileDrawerOpen = useAppStore((s) => s.mobileDrawerOpen);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);
  const setQuickAddOpen = useAppStore((s) => s.setQuickAddOpen);
  const quickAddInputRef = useRef<HTMLInputElement | null>(null);

  const lists = useLiveQuery(() => repos.listLists(), [], []);
  const tags = useLiveQuery(() => repos.listTags(), [], []);
  const settings = useLiveQuery(() => db.settings.get(DEFAULT_SETTINGS_ID), [], undefined);
  const activeCount = useLiveQuery(
    () => db.tasks.filter((t) => t.deletedAt === null && t.status === 'active').count(),
    [],
    0,
  );

  const handleOpenDrawer = useCallback(() => {
    setMobileDrawerOpen(true);
  }, [setMobileDrawerOpen]);

  const outletContext = useMemo<AppLayoutOutletContext>(
    () => ({
      isMobile: true,
      isTablet: false,
      showSidebarToggle: true,
      onToggleSidebar: handleOpenDrawer,
      quickAddInputRef,
      onVisibleTasksChange,
    }),
    [handleOpenDrawer, onVisibleTasksChange],
  );

  const { mobileTab, section: activeSection } = route;
  const mobileTransitionKey = activeSection === 'eisenhower' ? 'eisenhower' : mobileTab;

  return (
    <div className="safe-area-top flex h-full min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]">
      {(mobileTab !== 'today' || activeSection === 'eisenhower') && (
        <MobileSubTabHeader
          title={mobileTab === 'today' ? t('nav.eisenhower') : t(TAB_TITLE_KEYS[mobileTab])}
          activeCount={activeCount}
          onOpenDrawer={handleOpenDrawer}
        />
      )}

      <main className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <AnimatedRouteOutlet
          mode="mobile"
          transitionKey={mobileTransitionKey}
          outletContext={outletContext}
        />
      </main>

      <MobileFloatingActions
        visible={mobileTab === 'today' || mobileTab === 'calendar'}
        onQuickAdd={() => setQuickAddOpen(true)}
      />

      <MobileBottomNav mobileTab={mobileTab} onSelectTab={openMobileTab} />

      <MobileDrawer
        open={mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
        onNavigate={() => setMobileDrawerOpen(false)}
      />

      <QuickAddSheet
        defaultListId={settings?.defaultListId ?? 'inbox'}
        pmThresholdHour={settings?.pmThresholdHour ?? DEFAULT_PM_THRESHOLD_HOUR}
        lists={lists}
        tags={tags}
        firstSortOrder={null}
      />
      <TaskDetailPanel asSheet />
    </div>
  );
}
