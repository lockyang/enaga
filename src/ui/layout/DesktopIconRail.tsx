import { useLiveQuery } from 'dexie-react-hooks';
import {
  AlertCircle,
  CalendarCheck2,
  CalendarDays,
  CheckCircle2,
  Cloud,
  Flame,
  HelpCircle,
  LayoutGrid,
  RefreshCw,
  Search,
  Settings,
  Timer,
  type LucideIcon,
} from 'lucide-react';
import { m } from 'motion/react';
import { useEffect, useState, type MouseEvent } from 'react';
import { Button } from '../../components/ui/button';
import { Separator } from '../../components/ui/separator';
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from '../../components/ui/tooltip';
import { repos } from '../../db/singleton';
import { useI18n, type TranslationKey } from '../../i18n';
import { prefetchModal, prefetchSection } from '../../router/routePrefetch';
import { useAppNavigation } from '../../router/useAppNavigation';
import { useAppStore, type AppSection } from '../../state/appStore';
import { syncController } from '../../sync/syncRuntime';
import type { SyncStateSnapshot, SyncStatus } from '../../sync/syncTypes';
import { SPRING_BOUNCE, SPRING_SNAPPY, SPRING_TACTILE } from '../motion/presets';
import { RollingNumber } from '../motion/RollingNumber';
import { ThemeIconMorph } from '../motion/ThemeIconMorph';
import { toggleAndPersistTheme } from '../motion/themeTransition';

interface RailModuleItem {
  readonly id: AppSection;
  readonly labelKey: TranslationKey;
  readonly icon: LucideIcon;
}

const RAIL_MODULES: readonly RailModuleItem[] = [
  { id: 'tasks', labelKey: 'nav.tasks', icon: CalendarCheck2 },
  { id: 'calendar', labelKey: 'nav.calendar', icon: CalendarDays },
  { id: 'eisenhower', labelKey: 'nav.eisenhower', icon: LayoutGrid },
  { id: 'pomodoro', labelKey: 'nav.pomodoro', icon: Timer },
  { id: 'habits', labelKey: 'nav.habits', icon: Flame },
];

function getStatusDotClass(status: SyncStatus): string {
  switch (status) {
    case 'synced':
      return 'bg-[var(--status-success)]';
    case 'syncing':
      return 'bg-[var(--accent-cobalt)]';
    case 'offline':
      return 'bg-[var(--status-warning)]';
    case 'auth_required':
    case 'error':
      return 'bg-[var(--status-danger)]';
    default:
      return 'bg-[var(--text-muted)]';
  }
}

function getUserTooltipLabel(
  syncState: SyncStateSnapshot,
  t: (key: TranslationKey) => string,
): string {
  if (syncState.user?.email) return syncState.user.email;
  if (syncState.status === 'auth_required') return t('app.reconnectDrive');
  return t('app.connectDrive');
}

function getUserInitial(syncState: SyncStateSnapshot): string | null {
  const source = syncState.user?.name?.trim() || syncState.user?.email?.trim();
  if (!source) return null;
  return source.charAt(0).toUpperCase();
}

function useSyncedCheckPop(status: SyncStatus, lastSyncAt: number | null): boolean {
  const [expiredToken, setExpiredToken] = useState<string | null>(null);
  const activeToken = status === 'synced' ? `${lastSyncAt ?? 'none'}` : null;

  useEffect(() => {
    if (!activeToken) return;
    const timer = window.setTimeout(() => {
      setExpiredToken(activeToken);
    }, 1600);
    return () => window.clearTimeout(timer);
  }, [activeToken]);

  return activeToken !== null && expiredToken !== activeToken;
}

function RailUserAvatar({
  syncState,
  onOpenSettings,
}: {
  readonly syncState: SyncStateSnapshot;
  readonly onOpenSettings: () => void;
}) {
  const { t } = useI18n();
  const { status, user } = syncState;
  const isUnauth = status === 'unauthenticated' || status === 'auth_required';
  const initial = getUserInitial(syncState);
  const tooltipLabel = getUserTooltipLabel(syncState, t);

  const handleClick = () => {
    if (isUnauth && !user) {
      syncController.beginLogin();
      return;
    }
    onOpenSettings();
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          data-testid="rail-user-btn"
          aria-label={tooltipLabel}
          onClick={handleClick}
          className="relative flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-default)] bg-[var(--bg-elevated)] text-[12px] font-semibold text-[var(--text-primary)] transition-[border-color,background-color,transform] duration-[var(--dur-fast)] ease-[var(--ease-spring)] hover:scale-105 hover:border-[var(--border-strong)] hover:bg-[var(--bg-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] active:scale-95"
        >
          {initial ? (
            <span>{initial}</span>
          ) : status === 'auth_required' || status === 'error' ? (
            <AlertCircle className="h-4 w-4 text-[var(--status-danger)]" />
          ) : (
            <Cloud className="h-4 w-4 text-[var(--text-secondary)]" />
          )}
          <span
            aria-hidden="true"
            className={`absolute -right-0.5 -bottom-0.5 h-2 w-2 rounded-full ring-2 ring-[var(--bg-sidebar)] ${getStatusDotClass(status)} ${status === 'syncing' ? 'enaga-pulse-dot' : ''}`}
          />
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">{tooltipLabel}</TooltipContent>
    </Tooltip>
  );
}

function RailPrimaryNav({
  activeSection,
  onSelectSection,
}: {
  readonly activeSection: AppSection;
  readonly onSelectSection: (section: AppSection) => void;
}) {
  const { t } = useI18n();
  return (
    <nav aria-label={t('nav.moduleSwitchAria')} className="flex flex-col items-center gap-1">
      {RAIL_MODULES.map((item) => {
        const Icon = item.icon;
        const active = activeSection === item.id;
        const isV2 = item.id !== 'tasks';
        const label = t(item.labelKey);

        return (
          <Tooltip key={item.id}>
            <TooltipTrigger asChild>
              <button
                type="button"
                data-testid={isV2 ? `nav-v2-${item.id}` : `rail-nav-${item.id}`}
                aria-label={label}
                aria-current={active ? 'page' : undefined}
                onPointerEnter={() => prefetchSection(item.id)}
                onFocus={() => prefetchSection(item.id)}
                onClick={() => onSelectSection(item.id)}
                className={`relative flex h-9 w-9 items-center justify-center rounded-[var(--radius-md)] transition-colors duration-[var(--dur-instant)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-ring)] ${
                  active
                    ? 'bg-[var(--bg-selected)] text-[var(--accent-cobalt)]'
                    : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                }`}
              >
                {active ? (
                  <m.span
                    layoutId="rail-active-indicator"
                    transition={SPRING_SNAPPY}
                    aria-hidden="true"
                    className="pointer-events-none absolute top-2 -left-2 h-5 w-[3px] rounded-r-full bg-[var(--accent-cobalt)]"
                  />
                ) : null}

                {isV2 ? (
                  <m.span
                    data-testid={`rail-nav-${item.id}`}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    transition={SPRING_TACTILE}
                    className="flex h-full w-full items-center justify-center"
                  >
                    <Icon className="h-[18px] w-[18px]" />
                  </m.span>
                ) : (
                  <m.span
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                    transition={SPRING_TACTILE}
                    className="flex h-full w-full items-center justify-center"
                  >
                    <Icon className="h-[18px] w-[18px]" />
                  </m.span>
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent side="right">{label}</TooltipContent>
          </Tooltip>
        );
      })}
    </nav>
  );
}

function RailSyncButton({ syncState }: { readonly syncState: SyncStateSnapshot }) {
  const { t } = useI18n();
  const showSyncedCheck = useSyncedCheckPop(syncState.status, syncState.lastSyncAt);
  const isUnauth = syncState.status === 'unauthenticated' || syncState.status === 'auth_required';

  const handleSyncClick = () => {
    if (isUnauth) {
      syncController.beginLogin();
      return;
    }
    void syncController.syncNow('manual');
  };

  const syncLabel =
    syncState.status === 'syncing'
      ? t('app.syncing')
      : syncState.pendingCount > 0
        ? t('app.syncNowCount', { count: syncState.pendingCount })
        : t('app.syncNow');

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          data-testid="rail-sync-btn"
          aria-label={t('app.syncNow')}
          disabled={syncState.status === 'syncing'}
          onClick={handleSyncClick}
          className="group relative h-9 w-9 rounded-[var(--radius-md)]"
        >
          {syncState.status === 'syncing' ? (
            <RefreshCw
              style={{ animation: 'spin 1200ms linear infinite' }}
              className="h-[18px] w-[18px] text-[var(--accent-cobalt)]"
            />
          ) : showSyncedCheck ? (
            <CheckCircle2 className="enaga-sync-check-pop h-[18px] w-[18px] text-[var(--status-success)]" />
          ) : (
            <RefreshCw className="h-[18px] w-[18px] transition-transform duration-[var(--dur-normal)] ease-[var(--ease-spring)] group-hover:rotate-90" />
          )}
          {syncState.pendingCount > 0 && syncState.status !== 'syncing' ? (
            <span
              aria-hidden="true"
              className="enaga-pulse-dot absolute top-1.5 right-1.5 h-1.5 w-1.5 rounded-full bg-[var(--accent-cobalt)]"
            />
          ) : null}
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">{syncLabel}</TooltipContent>
    </Tooltip>
  );
}

function RailThemeButton() {
  const { t } = useI18n();
  const resolvedTheme = useAppStore((s) => s.resolvedTheme);

  const handleToggleTheme = (event: MouseEvent<HTMLButtonElement>) => {
    toggleAndPersistTheme(event);
  };

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant="ghost"
          size="icon"
          data-testid="theme-toggle"
          aria-label={resolvedTheme === 'light' ? t('app.switchToDark') : t('app.switchToLight')}
          onClick={handleToggleTheme}
          className="h-9 w-9 rounded-[var(--radius-md)]"
        >
          <ThemeIconMorph resolvedTheme={resolvedTheme} iconClassName="h-[18px] w-[18px]" />
        </Button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {resolvedTheme === 'dark' ? t('app.lightTheme') : t('app.darkTheme')}
      </TooltipContent>
    </Tooltip>
  );
}

function RailUtilityBar({
  syncState,
  conflictCount,
  onOpenSearch,
  onOpenGuide,
  onOpenSettings,
}: {
  readonly syncState: SyncStateSnapshot;
  readonly conflictCount: number;
  readonly onOpenSearch: () => void;
  readonly onOpenGuide: () => void;
  readonly onOpenSettings: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="flex flex-col items-center gap-1">
      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            data-testid="rail-search-btn"
            aria-label={t('app.search')}
            onPointerEnter={() => prefetchModal('search')}
            onFocus={() => prefetchModal('search')}
            onClick={onOpenSearch}
            className="group h-9 w-9 rounded-[var(--radius-md)]"
          >
            <Search className="h-[18px] w-[18px] transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] group-hover:scale-110" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right" shortcut="⌘K">
          {t('app.search')}
        </TooltipContent>
      </Tooltip>

      <RailSyncButton syncState={syncState} />
      <RailThemeButton />

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            data-testid="rail-guide-btn"
            aria-label={t('app.guideAndShortcuts')}
            onPointerEnter={() => prefetchModal('guide')}
            onFocus={() => prefetchModal('guide')}
            onClick={onOpenGuide}
            className="group h-9 w-9 rounded-[var(--radius-md)]"
          >
            <HelpCircle className="h-[18px] w-[18px] transition-transform duration-[var(--dur-fast)] ease-[var(--ease-spring)] group-hover:scale-110" />
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right" shortcut="?">
          {t('app.guide')}
        </TooltipContent>
      </Tooltip>

      <Tooltip>
        <TooltipTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            data-testid="rail-settings-btn"
            aria-label={t('app.openSettings')}
            onPointerEnter={() => prefetchModal('settings')}
            onFocus={() => prefetchModal('settings')}
            onClick={onOpenSettings}
            className="group relative h-9 w-9 rounded-[var(--radius-md)]"
          >
            <Settings className="h-[18px] w-[18px] transition-transform duration-[var(--dur-normal)] ease-[var(--ease-spring)] group-hover:rotate-45" />
            {conflictCount > 0 ? (
              <m.span
                initial={{ scale: 0.5, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={SPRING_BOUNCE}
                data-testid="rail-conflict-badge"
                className="tabular-readout absolute -top-0.5 -right-0.5 flex h-4 min-w-4 items-center justify-center rounded-[var(--radius-pill)] bg-[var(--status-danger)] px-1 text-[10px] font-semibold text-[var(--accent-on-primary)]"
              >
                <RollingNumber value={conflictCount} />
              </m.span>
            ) : null}
          </Button>
        </TooltipTrigger>
        <TooltipContent side="right" shortcut="⌘,">
          {t('app.settings')}
        </TooltipContent>
      </Tooltip>
    </div>
  );
}

/** Narrow 52px desktop icon rail hosting primary modules, sync feedback, search, theme, and settings. */
export function DesktopIconRail() {
  const { t } = useI18n();
  const { route, openSection } = useAppNavigation();
  const setSearchOpen = useAppStore((s) => s.setSearchOpen);
  const setSettingsOpen = useAppStore((s) => s.setSettingsOpen);
  const openGuide = useAppStore((s) => s.openGuide);
  const syncState = useAppStore((s) => s.syncState);
  const conflicts = useLiveQuery(() => repos.listConflicts(true), [], []);

  return (
    <TooltipProvider delayDuration={250}>
      <aside
        aria-label={t('nav.mainRailAria')}
        data-testid="desktop-icon-rail"
        className="flex w-[52px] shrink-0 flex-col items-center justify-between border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] py-3 select-none"
      >
        <div className="flex flex-col items-center gap-2.5">
          <RailUserAvatar syncState={syncState} onOpenSettings={() => setSettingsOpen(true)} />
          <Separator className="w-6" />
          <RailPrimaryNav activeSection={route.section} onSelectSection={openSection} />
        </div>

        <RailUtilityBar
          syncState={syncState}
          conflictCount={conflicts.length}
          onOpenSearch={() => setSearchOpen(true)}
          onOpenGuide={() => openGuide()}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      </aside>
    </TooltipProvider>
  );
}
