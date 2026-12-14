import { useCallback, useMemo } from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router';
import type { SmartViewType } from '../db/taskRepository';
import { useAppStore, type AppSection, type MobileTab } from '../state/appStore';
import {
  ROUTES,
  isTaskModulePath,
  listPath,
  parseAppRoute,
  sectionPath,
  smartViewPath,
  tagPath,
} from './paths';

const TASK_QUERY_PARAM = 'task';
let rememberedTaskPath: string = ROUTES.TASKS_TODAY;

export function rememberTaskModulePath(pathname: string): void {
  if (isTaskModulePath(pathname)) {
    rememberedTaskPath = pathname;
  }
}

export function getRememberedTaskPath(): string {
  return rememberedTaskPath;
}

function buildTargetWithTask(pathname: string, taskId?: string | null): string {
  if (!taskId) return pathname;
  const params = new URLSearchParams();
  params.set(TASK_QUERY_PARAM, taskId);
  return `${pathname}?${params.toString()}`;
}

function syncTaskNavigationStore(
  activeView: SmartViewType,
  activeListId: string | null,
  activeTagId: string | null,
): void {
  useAppStore.setState({
    activeSection: 'tasks',
    mobileTab: 'today',
    activeView,
    activeListId,
    activeTagId,
    mobileDrawerOpen: false,
  });
}

export function useAppNavigation() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const route = useMemo(() => parseAppRoute(location.pathname), [location.pathname]);
  const selectedTaskId = searchParams.get(TASK_QUERY_PARAM);

  const closeMobileDrawer = useCallback(() => {
    useAppStore.getState().setMobileDrawerOpen(false);
  }, []);

  const openSmartView = useCallback(
    (view: SmartViewType, taskId?: string | null) => {
      const targetPath = smartViewPath(view);
      rememberedTaskPath = targetPath;
      syncTaskNavigationStore(view, null, null);
      void navigate(buildTargetWithTask(targetPath, taskId));
    },
    [navigate],
  );

  const openList = useCallback(
    (listId: string, taskId?: string | null) => {
      const targetPath = listPath(listId);
      rememberedTaskPath = targetPath;
      syncTaskNavigationStore('all', listId, null);
      void navigate(buildTargetWithTask(targetPath, taskId));
    },
    [navigate],
  );

  const openTag = useCallback(
    (tagId: string, taskId?: string | null) => {
      const targetPath = tagPath(tagId);
      rememberedTaskPath = targetPath;
      syncTaskNavigationStore('all', null, tagId);
      void navigate(buildTargetWithTask(targetPath, taskId));
    },
    [navigate],
  );

  const openSection = useCallback(
    (section: AppSection) => {
      closeMobileDrawer();
      void navigate(sectionPath(section, rememberedTaskPath));
    },
    [closeMobileDrawer, navigate],
  );

  const openMobileTab = useCallback(
    (tab: MobileTab) => {
      closeMobileDrawer();
      if (tab === 'today') {
        if (route.section === 'eisenhower') {
          void navigate(ROUTES.EISENHOWER);
        } else {
          void navigate(rememberedTaskPath);
        }
        return;
      }
      void navigate(sectionPath(tab, rememberedTaskPath));
    },
    [closeMobileDrawer, navigate, route.section],
  );

  const selectTask = useCallback(
    (taskId: string | null, options?: { replace?: boolean | undefined }) => {
      const current = searchParams.get(TASK_QUERY_PARAM);
      if (current === taskId) return;
      const next = new URLSearchParams(searchParams);
      if (taskId) next.set(TASK_QUERY_PARAM, taskId);
      else next.delete(TASK_QUERY_PARAM);
      const replace = options?.replace ?? (taskId === null || current !== null);
      setSearchParams(next, { replace });
    },
    [searchParams, setSearchParams],
  );

  return {
    route,
    pathname: location.pathname,
    selectedTaskId,
    openSmartView,
    openList,
    openTag,
    openSection,
    openMobileTab,
    selectTask,
  };
}
