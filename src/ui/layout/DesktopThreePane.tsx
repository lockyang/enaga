import { useCallback, useMemo } from 'react';
import type { TaskEntity } from '../../core/types';
import { SidebarContent } from '../../features/sidebar/SidebarContent';
import { TaskDetailPanel } from '../../features/tasks/TaskDetailPanel';
import { useI18n } from '../../i18n';
import type { AppLayoutOutletContext } from '../../router/layoutContext';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore } from '../../state/appStore';
import { SwipeableDrawer } from '../gestures/SwipeableDrawer';
import { AnimatedRouteOutlet } from '../motion/AnimatedRouteOutlet';
import { DesktopIconRail } from './DesktopIconRail';

interface DesktopThreePaneProps {
  isTablet: boolean;
  quickAddInputRef: React.RefObject<HTMLInputElement | null>;
  onVisibleTasksChange: (tasks: TaskEntity[]) => void;
}

function TabletNavDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n();
  return (
    <SwipeableDrawer
      open={open}
      onClose={onClose}
      ariaLabel={t('nav.tabletDrawerAria')}
      widthPx={250}
      asideClassName="relative z-10 h-full w-[250px] border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]"
    >
      <SidebarContent showRailFallbacks onNavigate={onClose} />
    </SwipeableDrawer>
  );
}

export function DesktopThreePane({
  isTablet,
  quickAddInputRef,
  onVisibleTasksChange,
}: DesktopThreePaneProps) {
  const { t } = useI18n();
  const { route } = useAppNavigation();
  const sidebarOpen = useAppStore((s) => s.sidebarOpen);
  const toggleSidebar = useAppStore((s) => s.toggleSidebar);
  const mobileDrawerOpen = useAppStore((s) => s.mobileDrawerOpen);
  const setMobileDrawerOpen = useAppStore((s) => s.setMobileDrawerOpen);

  const showListSidebar = route.section === 'tasks' && sidebarOpen;

  const handleToggleNav = useCallback(() => {
    if (isTablet) setMobileDrawerOpen(!mobileDrawerOpen);
    else toggleSidebar();
  }, [isTablet, mobileDrawerOpen, setMobileDrawerOpen, toggleSidebar]);

  const outletContext = useMemo<AppLayoutOutletContext>(
    () => ({
      isMobile: false,
      isTablet,
      showSidebarToggle: true,
      onToggleSidebar: handleToggleNav,
      quickAddInputRef,
      onVisibleTasksChange,
    }),
    [handleToggleNav, isTablet, onVisibleTasksChange, quickAddInputRef],
  );

  return (
    <div className="flex min-h-0 flex-1 overflow-hidden">
      {!isTablet && <DesktopIconRail />}

      {!isTablet && (
        <aside
          aria-label={t('nav.desktopSidebarAria')}
          inert={!showListSidebar}
          className={`shrink-0 overflow-hidden border-[var(--border-subtle)] bg-[var(--bg-sidebar)] motion-safe:transition-[width] motion-safe:duration-[220ms] motion-safe:ease-[var(--ease-standard)] ${
            showListSidebar ? 'w-[230px] border-r' : 'w-0 border-r-0'
          }`}
        >
          <div
            className={`h-full w-[230px] motion-safe:transition-[opacity,transform] motion-safe:duration-[200ms] motion-safe:ease-[var(--ease-enter)] ${
              showListSidebar ? 'translate-x-0 opacity-100' : '-translate-x-2 opacity-0'
            }`}
          >
            <SidebarContent />
          </div>
        </aside>
      )}

      <TabletNavDrawer
        open={isTablet && mobileDrawerOpen}
        onClose={() => setMobileDrawerOpen(false)}
      />

      <main className="flex min-w-[360px] flex-1 flex-col overflow-hidden bg-[var(--bg-canvas)]">
        <AnimatedRouteOutlet
          mode="desktop"
          transitionKey={route.section}
          outletContext={outletContext}
        />
      </main>

      <TaskDetailPanel />
    </div>
  );
}
