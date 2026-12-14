import {
  closestCenter,
  defaultDropAnimationSideEffects,
  pointerWithin,
  type CollisionDetection,
  type DropAnimation,
  type Modifier,
} from '@dnd-kit/core';
import { generateKeyBetween } from '../../core/fractionalIndex';
import type { TaskEntity } from '../../core/types';
import type { TaskGroup } from './taskQueries';

export const GROUP_DROPPABLE_PREFIX = 'group:';

export function toGroupDroppableId(groupId: string): string {
  return `${GROUP_DROPPABLE_PREFIX}${groupId}`;
}

export function fromGroupDroppableId(droppableId: string): string | null {
  return droppableId.startsWith(GROUP_DROPPABLE_PREFIX)
    ? droppableId.slice(GROUP_DROPPABLE_PREFIX.length)
    : null;
}

export const restrictToVerticalAxis: Modifier = ({ transform }) => ({
  ...transform,
  x: 0,
});

export const TASK_DROP_ANIMATION: DropAnimation = {
  duration: 180,
  easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: '0.3' } },
  }),
};

export const detectTaskListCollision: CollisionDetection = (args) => {
  const groupContainers = args.droppableContainers.filter(
    (container) => fromGroupDroppableId(String(container.id)) !== null,
  );
  const taskContainers = args.droppableContainers.filter(
    (container) => fromGroupDroppableId(String(container.id)) === null,
  );

  const groupHits = pointerWithin({ ...args, droppableContainers: groupContainers });
  const firstGroupHit = groupHits[0];
  if (firstGroupHit) {
    const targetGroupId = fromGroupDroppableId(String(firstGroupHit.id));
    if (targetGroupId !== null) {
      const scopedTasks = taskContainers.filter((container) => {
        const sortable = container.data.current?.sortable as { containerId?: string } | undefined;
        return sortable?.containerId === targetGroupId;
      });
      if (scopedTasks.length > 0) {
        return closestCenter({ ...args, droppableContainers: scopedTasks });
      }
      return [firstGroupHit];
    }
  }

  const fallbackTasks = closestCenter({ ...args, droppableContainers: taskContainers });
  if (fallbackTasks.length > 0) return fallbackTasks;
  return closestCenter(args);
};

export function clampIndexToPinnedPartition(
  tasksWithoutActive: readonly TaskEntity[],
  isPinned: boolean,
  desiredIndex: number,
): number {
  const pinnedCount = tasksWithoutActive.filter((t) => t.isPinned).length;
  const minIndex = isPinned ? 0 : pinnedCount;
  const maxIndex = isPinned ? pinnedCount : tasksWithoutActive.length;
  return Math.min(Math.max(desiredIndex, minIndex), maxIndex);
}

interface TaskLocation {
  groupIndex: number;
  taskIndex: number;
  task: TaskEntity;
}

function findTaskLocation(groups: readonly TaskGroup[], taskId: string): TaskLocation | null {
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex += 1) {
    const group = groups[groupIndex];
    if (!group) continue;
    const taskIndex = group.tasks.findIndex((t) => t.id === taskId);
    if (taskIndex >= 0) {
      const task = group.tasks[taskIndex];
      if (task) return { groupIndex, taskIndex, task };
    }
  }
  return null;
}

export function moveTaskInGroups(
  groups: readonly TaskGroup[],
  activeId: string,
  overId: string,
  isBelowOverItem: boolean,
): TaskGroup[] {
  const source = findTaskLocation(groups, activeId);
  if (!source) return [...groups];

  const targetGroupIdFromDrop = fromGroupDroppableId(overId);
  let targetGroupIndex = -1;
  let desiredInsertIndex = 0;

  if (targetGroupIdFromDrop !== null) {
    targetGroupIndex = groups.findIndex((g) => g.id === targetGroupIdFromDrop);
    if (targetGroupIndex < 0 || targetGroupIndex === source.groupIndex) {
      return groups as TaskGroup[];
    }
    const targetGroup = groups[targetGroupIndex];
    if (!targetGroup || !targetGroup.dropPatch) {
      return groups as TaskGroup[];
    }
    desiredInsertIndex = targetGroup.tasks.length;
  } else {
    const overLoc = findTaskLocation(groups, overId);
    if (!overLoc) return groups as TaskGroup[];
    if (overLoc.groupIndex === source.groupIndex) {
      return groups as TaskGroup[];
    }
    targetGroupIndex = overLoc.groupIndex;
    const targetGroup = groups[targetGroupIndex];
    if (!targetGroup || !targetGroup.dropPatch) {
      return groups as TaskGroup[];
    }
    desiredInsertIndex = isBelowOverItem ? overLoc.taskIndex + 1 : overLoc.taskIndex;
  }

  return groups.map((group, index) => {
    if (index === source.groupIndex) {
      return {
        ...group,
        tasks: group.tasks.filter((t) => t.id !== activeId),
      };
    }
    if (index === targetGroupIndex) {
      const insertAt = clampIndexToPinnedPartition(
        group.tasks,
        source.task.isPinned,
        desiredInsertIndex,
      );
      const nextTasks = [...group.tasks];
      nextTasks.splice(insertAt, 0, source.task);
      return {
        ...group,
        tasks: nextTasks,
      };
    }
    return group;
  });
}

export interface TaskDropPatch {
  sortOrder: string;
  dueDate?: string | null | undefined;
  listId?: string | undefined;
}

export interface TaskDropUpdateResult {
  taskId: string;
  patch: TaskDropPatch;
  nextGroups: TaskGroup[];
}

export function computeTaskDropUpdate(
  originGroups: readonly TaskGroup[],
  draftGroups: readonly TaskGroup[],
  activeId: string,
  overId: string | null,
): TaskDropUpdateResult | null {
  if (!overId) return null;

  const origLoc = findTaskLocation(originGroups, activeId);
  if (!origLoc) return null;
  const origGroup = originGroups[origLoc.groupIndex];
  if (!origGroup) return null;

  const workingGroups = moveTaskInGroups(draftGroups, activeId, overId, false);
  const movedDuringDrop = workingGroups !== draftGroups;
  const currentLoc = findTaskLocation(workingGroups, activeId);
  if (!currentLoc) return null;
  const currentGroup = workingGroups[currentLoc.groupIndex];
  if (!currentGroup) return null;

  let desiredIndex = currentLoc.taskIndex;
  if (!movedDuringDrop && overId !== activeId && fromGroupDroppableId(overId) === null) {
    const overIndex = currentGroup.tasks.findIndex((t) => t.id === overId);
    if (overIndex >= 0) {
      desiredIndex = overIndex;
    }
  }

  const remaining = currentGroup.tasks.filter((t) => t.id !== activeId);
  const finalIndex = clampIndexToPinnedPartition(remaining, currentLoc.task.isPinned, desiredIndex);

  if (currentGroup.id === origGroup.id && finalIndex === origLoc.taskIndex) {
    return null;
  }

  const samePin = remaining.filter((t) => t.isPinned === currentLoc.task.isPinned);
  const pinnedCount = remaining.filter((t) => t.isPinned).length;
  const partitionIndex = currentLoc.task.isPinned ? finalIndex : finalIndex - pinnedCount;
  const prevOrder = partitionIndex > 0 ? (samePin[partitionIndex - 1]?.sortOrder ?? null) : null;
  const nextOrder =
    partitionIndex < samePin.length ? (samePin[partitionIndex]?.sortOrder ?? null) : null;
  const sortOrder = generateKeyBetween(prevOrder, nextOrder);

  const patch: TaskDropPatch = {
    sortOrder,
    ...(currentGroup.id !== origGroup.id && currentGroup.dropPatch ? currentGroup.dropPatch : {}),
  };

  const updatedTask: TaskEntity = {
    ...currentLoc.task,
    sortOrder: patch.sortOrder,
    ...(patch.dueDate !== undefined ? { dueDate: patch.dueDate } : {}),
    ...(patch.listId !== undefined ? { listId: patch.listId } : {}),
  };

  const nextGroups = workingGroups.map((group, index) => {
    if (index !== currentLoc.groupIndex) return group;
    const nextTasks = [...remaining];
    nextTasks.splice(finalIndex, 0, updatedTask);
    return { ...group, tasks: nextTasks };
  });

  return { taskId: activeId, patch, nextGroups };
}
