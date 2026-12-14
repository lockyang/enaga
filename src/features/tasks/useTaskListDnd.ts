import type { DragEndEvent, DragOverEvent, DragStartEvent } from '@dnd-kit/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { TaskEntity } from '../../core/types';
import { repos } from '../../db/singleton';
import { syncController } from '../../sync/syncRuntime';
import { computeTaskDropUpdate, moveTaskInGroups, type TaskDropUpdateResult } from './taskDnd';
import type { TaskGroup } from './taskQueries';

function findTaskInGroups(groups: readonly TaskGroup[], taskId: string): TaskEntity | null {
  for (const group of groups) {
    const found = group.tasks.find((task) => task.id === taskId);
    if (found) return found;
  }
  return null;
}

function findGroupIdForTask(groups: readonly TaskGroup[], taskId: string): string | null {
  for (const group of groups) {
    if (group.tasks.some((task) => task.id === taskId)) return group.id;
  }
  return null;
}

function persistTaskDrop(
  result: TaskDropUpdateResult,
  onRevert: () => void,
  scheduleClear: () => void,
): void {
  void repos
    .updateTask(result.taskId, result.patch)
    .then(() => {
      syncController.notifyLocalChange();
    })
    .catch(() => {
      onRevert();
    })
    .finally(() => {
      scheduleClear();
    });
}

function useFallbackTimer(onFire: () => void) {
  const timerRef = useRef<number | null>(null);

  const clear = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const schedule = useCallback(() => {
    clear();
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      onFire();
    }, 180);
  }, [clear, onFire]);

  useEffect(() => clear, [clear]);

  return useMemo(() => ({ clear, schedule }), [clear, schedule]);
}

function useDndDraftState(groups: readonly TaskGroup[], activeTaskId: string | null) {
  const [draftGroups, setDraftGroups] = useState<TaskGroup[] | null>(null);
  const originGroupsRef = useRef<readonly TaskGroup[]>(groups);
  const groupsAtEndRef = useRef<readonly TaskGroup[]>(groups);
  const draftGroupsRef = useRef<TaskGroup[] | null>(null);

  const updateDraftGroups = useCallback((next: TaskGroup[] | null) => {
    draftGroupsRef.current = next;
    setDraftGroups(next);
  }, []);

  const clearDraftOnly = useCallback(() => updateDraftGroups(null), [updateDraftGroups]);
  const timer = useFallbackTimer(clearDraftOnly);

  const beginDragDraft = useCallback(
    (initialGroups: readonly TaskGroup[]) => {
      timer.clear();
      originGroupsRef.current = initialGroups;
      updateDraftGroups(initialGroups.map((group) => ({ ...group, tasks: [...group.tasks] })));
    },
    [timer, updateDraftGroups],
  );

  const commitDragDrop = useCallback(
    (currentGroups: readonly TaskGroup[], activeId: string, overId: string | null) => {
      groupsAtEndRef.current = currentGroups;
      const latestDraft = draftGroupsRef.current ?? currentGroups;
      const result = computeTaskDropUpdate(originGroupsRef.current, latestDraft, activeId, overId);
      updateDraftGroups(result ? result.nextGroups : null);
      return result;
    },
    [updateDraftGroups],
  );

  const applyDragMove = useCallback(
    (currentGroups: readonly TaskGroup[], activeId: string, overId: string, isBelow: boolean) => {
      const current = draftGroupsRef.current ?? currentGroups;
      const next = moveTaskInGroups(current, activeId, overId, isBelow);
      if (next !== current) updateDraftGroups(next);
    },
    [updateDraftGroups],
  );

  const clearDraft = useCallback(() => {
    timer.clear();
    updateDraftGroups(null);
  }, [timer, updateDraftGroups]);

  const hasDraft = draftGroups !== null;
  useEffect(() => {
    if (activeTaskId === null && hasDraft && groups !== groupsAtEndRef.current) {
      clearDraft();
    }
  }, [activeTaskId, clearDraft, groups, hasDraft]);

  return useMemo(
    () => ({
      draftGroups,
      beginDragDraft,
      applyDragMove,
      commitDragDrop,
      clearDraft,
      revertDraft: clearDraftOnly,
      scheduleFallbackClear: timer.schedule,
    }),
    [
      applyDragMove,
      beginDragDraft,
      clearDraft,
      clearDraftOnly,
      commitDragDrop,
      draftGroups,
      timer.schedule,
    ],
  );
}

export function useTaskListDnd(groups: readonly TaskGroup[]) {
  const [activeTaskId, setActiveTaskId] = useState<string | null>(null);
  const [sourceGroupId, setSourceGroupId] = useState<string | null>(null);
  const draft = useDndDraftState(groups, activeTaskId);

  const handleDragStart = useCallback(
    (event: DragStartEvent) => {
      const id = String(event.active.id);
      draft.beginDragDraft(groups);
      setActiveTaskId(id);
      setSourceGroupId(findGroupIdForTask(groups, id));
    },
    [draft, groups],
  );

  const handleDragOver = useCallback(
    (event: DragOverEvent) => {
      const { active, over } = event;
      if (!over) return;
      const activeId = String(active.id);
      const overId = String(over.id);
      if (activeId === overId) return;

      const translated = active.rect.current.translated;
      const isBelowOverItem =
        translated !== null && translated.top > over.rect.top + over.rect.height / 2;

      draft.applyDragMove(groups, activeId, overId, isBelowOverItem);
    },
    [draft, groups],
  );

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      const activeId = String(event.active.id);
      const overId = event.over ? String(event.over.id) : null;

      setActiveTaskId(null);
      setSourceGroupId(null);

      const result = draft.commitDragDrop(groups, activeId, overId);
      if (result) {
        persistTaskDrop(result, draft.revertDraft, draft.scheduleFallbackClear);
      }
    },
    [draft, groups],
  );

  const handleDragCancel = useCallback(() => {
    draft.clearDraft();
    setActiveTaskId(null);
    setSourceGroupId(null);
  }, [draft]);

  const displayedGroups = draft.draftGroups ?? groups;
  const activeTask = useMemo(
    () => (activeTaskId ? findTaskInGroups(displayedGroups, activeTaskId) : null),
    [activeTaskId, displayedGroups],
  );

  return {
    activeTaskId,
    activeTask,
    sourceGroupId,
    displayedGroups,
    handleDragStart,
    handleDragOver,
    handleDragEnd,
    handleDragCancel,
  };
}
