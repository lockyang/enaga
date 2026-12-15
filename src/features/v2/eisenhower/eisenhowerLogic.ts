import type { Priority, TaskEntity } from '../../../core/types';
import type { TranslationKey } from '../../../i18n';
import { addDaysIso, diffDaysIso } from '../../tasks/taskDateUtils';

export type QuadrantId = 'q1' | 'q2' | 'q3' | 'q4';

export interface QuadrantFilter {
  listId?: string | null | undefined;
  tagId?: string | null | undefined;
  urgentWindowDays?: number | undefined;
}

export interface QuadrantMeta {
  readonly id: QuadrantId;
  readonly code: string;
  readonly titleKey: TranslationKey;
  readonly subtitleKey: TranslationKey;
  readonly dotColor: string;
  readonly badgeBg: string;
  readonly badgeText: string;
}

export const QUADRANT_META: readonly QuadrantMeta[] = [
  {
    id: 'q1',
    code: 'I',
    titleKey: 'eisenhower.q1.title',
    subtitleKey: 'eisenhower.q1.subtitle',
    dotColor: 'var(--priority-high)',
    badgeBg: 'var(--priority-high-bg)',
    badgeText: 'var(--priority-high)',
  },
  {
    id: 'q2',
    code: 'II',
    titleKey: 'eisenhower.q2.title',
    subtitleKey: 'eisenhower.q2.subtitle',
    dotColor: 'var(--priority-medium)',
    badgeBg: 'var(--priority-medium-bg)',
    badgeText: 'var(--priority-medium)',
  },
  {
    id: 'q3',
    code: 'III',
    titleKey: 'eisenhower.q3.title',
    subtitleKey: 'eisenhower.q3.subtitle',
    dotColor: 'var(--priority-low)',
    badgeBg: 'var(--priority-low-bg)',
    badgeText: 'var(--priority-low)',
  },
  {
    id: 'q4',
    code: 'IV',
    titleKey: 'eisenhower.q4.title',
    subtitleKey: 'eisenhower.q4.subtitle',
    dotColor: 'var(--priority-none)',
    badgeBg: 'var(--priority-none-bg)',
    badgeText: 'var(--text-secondary)',
  },
] as const;

export function isQuadrantId(value: string): value is QuadrantId {
  return value === 'q1' || value === 'q2' || value === 'q3' || value === 'q4';
}

export function classifyTaskQuadrant(
  task: TaskEntity,
  todayIso: string,
  urgentWindowDays = 2,
): QuadrantId {
  const isImportant = task.priority >= 2;
  const isUrgent = task.dueDate !== null && diffDaysIso(todayIso, task.dueDate) <= urgentWindowDays;

  if (isImportant && isUrgent) return 'q1';
  if (isImportant) return 'q2';
  if (isUrgent) return 'q3';
  return 'q4';
}

function resolveNonUrgentDueDate(
  dueDate: string | null,
  todayIso: string,
  urgentWindowDays: number,
): string | null {
  if (dueDate === null) return null;
  if (diffDaysIso(todayIso, dueDate) <= urgentWindowDays) {
    return addDaysIso(todayIso, Math.max(7, urgentWindowDays + 1));
  }
  return dueDate;
}

export function computeQuadrantDropPatch(
  targetQuadrant: QuadrantId,
  todayIso: string,
  currentTask: TaskEntity,
  urgentWindowDays = 2,
): { priority: Priority; dueDate: string | null } {
  switch (targetQuadrant) {
    case 'q1':
      return {
        priority: currentTask.priority >= 2 ? currentTask.priority : 3,
        dueDate: todayIso,
      };
    case 'q2':
      return {
        priority: currentTask.priority >= 2 ? currentTask.priority : 2,
        dueDate: resolveNonUrgentDueDate(currentTask.dueDate, todayIso, urgentWindowDays),
      };
    case 'q3':
      return {
        priority: currentTask.priority >= 2 ? 1 : currentTask.priority,
        dueDate: todayIso,
      };
    case 'q4':
      return {
        priority: 0,
        dueDate: resolveNonUrgentDueDate(currentTask.dueDate, todayIso, urgentWindowDays),
      };
  }
}

function compareQuadrantTasks(a: TaskEntity, b: TaskEntity): number {
  if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
  if (a.priority !== b.priority) return b.priority - a.priority;
  if (a.dueDate !== b.dueDate) {
    if (a.dueDate === null) return 1;
    if (b.dueDate === null) return -1;
    return a.dueDate < b.dueDate ? -1 : 1;
  }
  if (a.sortOrder !== b.sortOrder) return a.sortOrder < b.sortOrder ? -1 : 1;
  return a.createdAt - b.createdAt;
}

export function groupTasksByQuadrant(
  tasks: readonly TaskEntity[],
  todayIso: string,
  filter?: QuadrantFilter,
): Record<QuadrantId, TaskEntity[]> {
  const grouped: Record<QuadrantId, TaskEntity[]> = {
    q1: [],
    q2: [],
    q3: [],
    q4: [],
  };

  const listId = filter?.listId ?? null;
  const tagId = filter?.tagId ?? null;
  const urgentWindowDays = filter?.urgentWindowDays ?? 2;

  for (const task of tasks) {
    if (task.deletedAt !== null || task.status !== 'active') continue;
    if (listId && task.listId !== listId) continue;
    if (tagId && !task.tags.includes(tagId)) continue;
    const quadrant = classifyTaskQuadrant(task, todayIso, urgentWindowDays);
    grouped[quadrant].push(task);
  }

  grouped.q1.sort(compareQuadrantTasks);
  grouped.q2.sort(compareQuadrantTasks);
  grouped.q3.sort(compareQuadrantTasks);
  grouped.q4.sort(compareQuadrantTasks);

  return grouped;
}
