import { Suspense, lazy, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppLayout } from '../pages/AppLayout';
import { TasksPage } from '../pages/TasksPage';
import { ROUTES } from './paths';
import {
  loadCalendarPage,
  loadEisenhowerPage,
  loadHabitsPage,
  loadPomodoroPage,
} from './routePrefetch';

const LazyCalendarPage = lazy(loadCalendarPage);
const LazyEisenhowerPage = lazy(loadEisenhowerPage);
const LazyPomodoroPage = lazy(loadPomodoroPage);
const LazyHabitsPage = lazy(loadHabitsPage);

function RouteLoadingFallback() {
  return <div className="flex min-h-0 flex-1 flex-col bg-[var(--bg-canvas)]" aria-busy="true" />;
}

function withRouteSuspense(node: ReactNode): ReactNode {
  return <Suspense fallback={<RouteLoadingFallback />}>{node}</Suspense>;
}

export function AppRouter() {
  return (
    <BrowserRouter>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<Navigate to={ROUTES.TASKS_TODAY} replace />} />
          <Route path={ROUTES.TASKS_VIEW} element={<TasksPage />} />
          <Route path={ROUTES.LIST} element={<TasksPage />} />
          <Route path={ROUTES.TAG} element={<TasksPage />} />
          <Route path={ROUTES.CALENDAR} element={withRouteSuspense(<LazyCalendarPage />)} />
          <Route path={ROUTES.EISENHOWER} element={withRouteSuspense(<LazyEisenhowerPage />)} />
          <Route path={ROUTES.POMODORO} element={withRouteSuspense(<LazyPomodoroPage />)} />
          <Route path={ROUTES.HABITS} element={withRouteSuspense(<LazyHabitsPage />)} />
          <Route path="*" element={<Navigate to={ROUTES.TASKS_TODAY} replace />} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
}
