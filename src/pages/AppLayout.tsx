import { useLiveQuery } from 'dexie-react-hooks';
import { AlertCircle } from 'lucide-react';
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import { rememberHandledClipboard } from '../core/clipboardSchedule';
import { DEFAULT_SETTINGS_ID, type TaskEntity } from '../core/types';
import { db, repos } from '../db/singleton';
import { useI18n } from '../i18n';
import { ClipboardScheduleBanner } from '../features/tasks/ClipboardScheduleBanner';
import { useClipboardScheduleTrigger } from '../features/tasks/useClipboardScheduleTrigger';
import {
  loadSearchModal,
  loadSettingsModal,
  loadUserGuideModal,
  prefetchV2RoutesOnIdle,
} from '../router/routePrefetch';
import {
  completeTaskWithRepeatAndUndo,
  rescheduleTaskDate,
  softDeleteTaskWithUndo,
} from '../features/tasks/taskActions';
import { addDaysIso, getTodayIso } from '../features/tasks/taskDateUtils';
import { getRouteDocumentTitle, parseAppRoute } from '../router/paths';
import { startPushReminderBridge } from '../pwa/pushSyncBridge';
import { rememberTaskModulePath, useAppNavigation } from '../router/useAppNavigation';
import { useAppStore } from '../state/appStore';
import { syncController } from '../sync/syncRuntime';
import { DesktopThreePane } from '../ui/layout/DesktopThreePane';
import { MobileShell } from '../ui/layout/MobileShell';
import { useKeyboardShortcuts } from '../ui/layout/useKeyboardShortcuts';
import { useSingleTabLock } from '../ui/layout/useSingleTabLock';
import { ToastHost } from '../ui/primitives/ToastHost';

const LazySearchModal = lazy(loadSearchModal);
const LazySettingsModal = lazy(loadSettingsModal);
const LazyUserGuideModal = lazy(loadUserGuideModal);

type ViewportMode = 'mobile' | 'tablet' | 'desktop';

function detectViewportMode(): ViewportMode {
  if (typeof window === 'undefined') return 'desktop';
  if (window.innerWidth < 768) return 'mobile';
  if (window.innerWidth < 1024) return 'tablet';
  return 'desktop';
}

function useViewportMode(): ViewportMode {
  const [mode, setMode] = useState<ViewportMode>(detectViewportMode);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncMode = () => setMode(detectViewportMode());
    if (typeof window.matchMedia !== 'function') {
      window.addEventListener('resize', syncMode);
      return () => window.removeEventListener('resize', syncMode);
    }
    const mobileQuery = window.matchMedia('(max-width: 767px)');
    const tabletQuery = window.matchMedia('(max-width: 1023px)');
    mobileQuery.addEventListener('change', syncMode);
    tabletQuery.addEventListener('change', syncMode);
    return () => {
      mobileQuery.removeEventListener('change', syncMode);
      tabletQuery.removeEventListener('change', syncMode);
    };
  }, []);

  return mode;
}

function LazyGlobalModals() {
  const searchOpen = useAppStore((s) => s.searchOpen);
  const settingsOpen = useAppStore((s) => s.settingsOpen);
  const guideOpen = useAppStore((s) => s.guideOpen);
  const [searchMounted, setSearchMounted] = useState(searchOpen);
  const [settingsMounted, setSettingsMounted] = useState(settingsOpen);
  const [guideMounted, setGuideMounted] = useState(guideOpen);

  if (searchOpen && !searchMounted) setSearchMounted(true);
  if (settingsOpen && !settingsMounted) setSettingsMounted(true);
  if (guideOpen && !guideMounted) setGuideMounted(true);

  return (
    <>
      {searchMounted && (
        <Suspense fallback={null}>
          <LazySearchModal />
        </Suspense>
      )}
      {settingsMounted && (
        <Suspense fallback={null}>
          <LazySettingsModal />
        </Suspense>
      )}
      {guideMounted && (
        <Suspense fallback={null}>
          <LazyUserGuideModal />
        </Suspense>
      )}
    </>
  );
}

function SingleTabBanner({ onClaim }: { onClaim: () => void }) {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      data-testid="single-tab-banner"
      className="flex shrink-0 items-center justify-between gap-3 border-b border-[var(--status-warning)] bg-[var(--priority-medium-tint)] px-4 py-2 text-[12px] text-[var(--text-primary)]"
    >
      <div className="flex items-center gap-2">
        <AlertCircle className="h-4 w-4 shrink-0 text-[var(--status-warning)]" />
        <span>{t('app.singleTabWarning')}</span>
      </div>
      <button
        type="button"
        onClick={onClaim}
        className="shrink-0 rounded-[var(--radius-xs)] bg-[var(--accent-cobalt)] px-2.5 py-1 text-[11px] font-medium text-[var(--accent-on-primary)]"
      >
        {t('app.singleTabContinue')}
      </button>
    </div>
  );
}

function useServiceWorkerNavigation() {
  const navigate = useNavigate();

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    const onMessage = (event: MessageEvent<unknown>) => {
      const data = event.data as { type?: unknown; url?: unknown } | null;
      if (!data || typeof data !== 'object') return;
      if (
        data.type === 'ENAGA_NAVIGATE' &&
        typeof data.url === 'string' &&
        data.url.startsWith('/')
      ) {
        void navigate(data.url);
      }
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => {
      navigator.serviceWorker.removeEventListener('message', onMessage);
    };
  }, [navigate]);
}

interface LaunchParams {
  readonly targetURL?: string | null;
}

interface LaunchQueue {
  setConsumer(consumer: (params: LaunchParams) => void): void;
}

const LAUNCH_DENIED_PREFIXES = ['/api/', '/oauth/', '/.well-known/'];
const LAUNCH_DENIED_EXACT = new Set(['/mcp', '/privacy', '/privacy.html', '/terms', '/terms.html']);

function usePwaLaunchQueue() {
  const navigate = useNavigate();

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const launchQueue = (window as Window & { launchQueue?: LaunchQueue }).launchQueue;
    if (!launchQueue || typeof launchQueue.setConsumer !== 'function') return;

    launchQueue.setConsumer((params) => {
      if (!params.targetURL) return;
      let parsed: URL;
      try {
        parsed = new URL(params.targetURL, window.location.origin);
      } catch {
        return;
      }
      if (parsed.origin !== window.location.origin) return;
      if (
        LAUNCH_DENIED_PREFIXES.some((prefix) => parsed.pathname.startsWith(prefix)) ||
        LAUNCH_DENIED_EXACT.has(parsed.pathname)
      ) {
        return;
      }
      if (parsed.pathname === '/' && !parsed.search && !parsed.hash) {
        return;
      }
      const relativeUrl = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      const currentRelativeUrl = `${window.location.pathname}${window.location.search}${window.location.hash}`;
      if (relativeUrl !== currentRelativeUrl) {
        void navigate(relativeUrl);
      }
    });
  }, [navigate]);
}

function useAppLifecycle() {
  const liveLanguage = useLiveQuery(
    async () => (await db.settings.get(DEFAULT_SETTINGS_ID))?.language,
    [],
    undefined,
  );
  const prevLiveLanguageRef = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!liveLanguage) return;
    if (prevLiveLanguageRef.current === undefined) {
      prevLiveLanguageRef.current = liveLanguage;
      return;
    }
    if (liveLanguage !== prevLiveLanguageRef.current) {
      prevLiveLanguageRef.current = liveLanguage;
      useAppStore.getState().setLanguagePreference(liveLanguage);
    }
  }, [liveLanguage]);

  useEffect(() => {
    let active = true;
    const unsubscribe = syncController.subscribe((snapshot) => {
      if (active) useAppStore.getState().setSyncState(snapshot);
    });
    useAppStore.getState().setSyncState(syncController.getState());
    const stopPushBridge = startPushReminderBridge();
    const stopIdlePrefetch = prefetchV2RoutesOnIdle();

    void repos.ensureInitialized().then(({ settings }) => {
      if (!active) return;
      useAppStore.getState().setThemePreference(settings.theme);
      if (settings.language) {
        prevLiveLanguageRef.current = settings.language;
        useAppStore.getState().setLanguagePreference(settings.language);
      }
      syncController.start();
    });

    const handleLanguageChange = () => {
      useAppStore.getState().refreshSystemLocale();
    };
    if (typeof window !== 'undefined') {
      window.addEventListener('languagechange', handleLanguageChange);
    }

    return () => {
      active = false;
      unsubscribe();
      stopPushBridge();
      stopIdlePrefetch();
      syncController.stop();
      if (typeof window !== 'undefined') {
        window.removeEventListener('languagechange', handleLanguageChange);
      }
    };
  }, []);
}

function useRouteStoreSync() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const urlTaskId = searchParams.get('task');
  const resolvedLocale = useAppStore((s) => s.resolvedLocale);

  useLayoutEffect(() => {
    rememberTaskModulePath(location.pathname);
    const parsed = parseAppRoute(location.pathname);
    useAppStore.setState({
      activeSection: parsed.section,
      activeView: parsed.activeView,
      activeListId: parsed.activeListId,
      activeTagId: parsed.activeTagId,
      mobileTab: parsed.mobileTab,
      selectedTaskId: urlTaskId,
    });
    if (typeof document !== 'undefined') {
      document.title = getRouteDocumentTitle(parsed, resolvedLocale);
    }
  }, [location.pathname, resolvedLocale, urlTaskId]);

  useEffect(() => {
    return useAppStore.subscribe((state, prev) => {
      if (state.selectedTaskId === prev.selectedTaskId) return;
      const currentUrlTask = new URLSearchParams(window.location.search).get('task');
      if (state.selectedTaskId === currentUrlTask) return;
      const next = new URLSearchParams(window.location.search);
      if (state.selectedTaskId) next.set('task', state.selectedTaskId);
      else next.delete('task');
      setSearchParams(next, { replace: state.selectedTaskId === null || currentUrlTask !== null });
    });
  }, [setSearchParams]);
}

function useTaskKeyboardNavigation(
  viewport: ViewportMode,
  quickAddInputRef: React.RefObject<HTMLInputElement | null>,
  visibleTasksRef: React.RefObject<TaskEntity[]>,
) {
  const { selectTask } = useAppNavigation();

  useKeyboardShortcuts({
    onFocusQuickAdd: () => {
      if (viewport === 'mobile') useAppStore.getState().setQuickAddOpen(true);
      else quickAddInputRef.current?.focus();
    },
    onOpenSearch: () => useAppStore.getState().setSearchOpen(true),
    onOpenSettings: () => useAppStore.getState().setSettingsOpen(true),
    onOpenGuide: () => useAppStore.getState().openGuide(),
    onMoveSelection: (direction) => {
      const tasks = visibleTasksRef.current;
      if (tasks.length === 0) return;
      const currentId = useAppStore.getState().selectedTaskId;
      const idx = currentId ? tasks.findIndex((t) => t.id === currentId) : -1;
      const nextIdx =
        direction === 'down' ? Math.min(tasks.length - 1, idx + 1) : idx <= 0 ? 0 : idx - 1;
      const target = tasks[nextIdx];
      if (target) selectTask(target.id);
    },
    onToggleComplete: () => {
      const selectedId = useAppStore.getState().selectedTaskId;
      const task = visibleTasksRef.current.find((t) => t.id === selectedId);
      if (task) void completeTaskWithRepeatAndUndo(task);
    },
    onSetPriority: (priority) => {
      const selectedId = useAppStore.getState().selectedTaskId;
      if (selectedId) {
        void repos
          .updateTask(selectedId, { priority })
          .then(() => syncController.notifyLocalChange());
      }
    },
    onReschedule: (target) => {
      const selectedId = useAppStore.getState().selectedTaskId;
      if (!selectedId) return;
      const todayIso = getTodayIso();
      const dueDate = target === 'today' ? todayIso : addDaysIso(todayIso, 1);
      void rescheduleTaskDate(selectedId, dueDate);
    },
    onDeleteSelected: () => {
      const selectedId = useAppStore.getState().selectedTaskId;
      const task = visibleTasksRef.current.find((t) => t.id === selectedId);
      if (task) void softDeleteTaskWithUndo(task);
    },
    onEscape: () => {
      const store = useAppStore.getState();
      if (store.searchOpen) store.setSearchOpen(false);
      else if (store.settingsOpen) store.setSettingsOpen(false);
      else if (store.guideOpen) store.setGuideOpen(false);
      else if (store.quickAddOpen) store.setQuickAddOpen(false);
      else if (store.clipboardCandidate) {
        rememberHandledClipboard(store.clipboardCandidate.fingerprint);
        store.setClipboardCandidate(null);
      } else if (store.selectedTaskId) selectTask(null, { replace: true });
    },
  });
}

export function AppLayout() {
  const viewport = useViewportMode();
  const quickAddInputRef = useRef<HTMLInputElement | null>(null);
  const visibleTasksRef = useRef<TaskEntity[]>([]);
  const { isBlocked, claimLock } = useSingleTabLock();

  useRouteStoreSync();
  useServiceWorkerNavigation();
  usePwaLaunchQueue();
  useClipboardScheduleTrigger(viewport === 'mobile');
  useAppLifecycle();
  useTaskKeyboardNavigation(viewport, quickAddInputRef, visibleTasksRef);

  const handleVisibleTasksChange = useCallback((tasks: TaskEntity[]) => {
    visibleTasksRef.current = tasks;
  }, []);

  return (
    <div
      data-testid="app-shell"
      className="safe-area-x flex h-[100dvh] w-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]"
    >
      {isBlocked && <SingleTabBanner onClaim={claimLock} />}

      {viewport === 'mobile' ? (
        <MobileShell onVisibleTasksChange={handleVisibleTasksChange} />
      ) : (
        <DesktopThreePane
          isTablet={viewport === 'tablet'}
          quickAddInputRef={quickAddInputRef}
          onVisibleTasksChange={handleVisibleTasksChange}
        />
      )}

      <LazyGlobalModals />
      <ClipboardScheduleBanner isMobile={viewport === 'mobile'} />
      <ToastHost />
    </div>
  );
}
