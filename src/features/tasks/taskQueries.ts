import { INBOX_LIST_ID, type ListEntity, type TagEntity, type TaskEntity } from '../../core/types';
import type { SmartViewType } from '../../db/repositories';
import { getLocale, t, type ResolvedLocale } from '../../i18n';
import { addDaysIso, getNext7DaysGroupLabel } from './taskDateUtils';

export type TaskSortBy = 'manual' | 'dueDate' | 'priority' | 'title';

export interface TaskGroup {
  id: string;
  title: string;
  tasks: TaskEntity[];
  isOverdue?: boolean;
  dropPatch?: Partial<Pick<TaskEntity, 'dueDate' | 'listId'>>;
}

export interface TaskViewQuery {
  activeView: SmartViewType;
  activeListId: string | null;
  activeTagId: string | null;
  todayIso: string;
  showOverdueInToday: boolean;
  sortBy: TaskSortBy;
}

function compareStrings(a: string, b: string): number {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

export function sortTasks(
  tasks: readonly TaskEntity[],
  sortBy: TaskSortBy,
  locale?: ResolvedLocale,
): TaskEntity[] {
  const collatorLocale = (locale ?? getLocale()) === 'zh-CN' ? 'zh-Hans-CN' : 'en';
  return tasks.toSorted((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (sortBy === 'priority' && a.priority !== b.priority) {
      return b.priority - a.priority;
    }
    if (sortBy === 'dueDate' && a.dueDate !== b.dueDate) {
      if (a.dueDate === null) return 1;
      if (b.dueDate === null) return -1;
      return compareStrings(a.dueDate, b.dueDate);
    }
    if (sortBy === 'title') {
      const titleCmp = a.title.localeCompare(b.title, collatorLocale);
      if (titleCmp !== 0) return titleCmp;
    }
    const orderCmp = compareStrings(a.sortOrder, b.sortOrder);
    return orderCmp !== 0 ? orderCmp : a.createdAt - b.createdAt;
  });
}

export function getViewTitle(
  query: Pick<TaskViewQuery, 'activeView' | 'activeListId' | 'activeTagId'>,
  lists: readonly ListEntity[],
  tags: readonly TagEntity[],
  locale?: ResolvedLocale,
): string {
  if (query.activeListId) {
    if (query.activeListId === INBOX_LIST_ID) return t('tasks.view.inbox', undefined, locale);
    return (
      lists.find((list) => list.id === query.activeListId)?.name ??
      t('tasks.view.listFallback', undefined, locale)
    );
  }
  if (query.activeTagId) {
    const tag = tags.find((t) => t.id === query.activeTagId);
    return tag ? `#${tag.name}` : t('tasks.view.tagFallback', undefined, locale);
  }
  switch (query.activeView) {
    case 'inbox':
      return t('tasks.view.inbox', undefined, locale);
    case 'today':
      return t('tasks.view.today', undefined, locale);
    case 'next7':
      return t('tasks.view.next7', undefined, locale);
    case 'all':
      return t('tasks.view.all', undefined, locale);
    case 'completed':
      return t('tasks.view.completed', undefined, locale);
    case 'trash':
      return t('tasks.view.trash', undefined, locale);
  }
}

function filterTasksForView(allTasks: readonly TaskEntity[], query: TaskViewQuery): TaskEntity[] {
  const { activeView, activeListId, activeTagId, todayIso, showOverdueInToday } = query;
  const next7End = addDaysIso(todayIso, 6);

  if (activeListId) {
    return allTasks.filter(
      (t) => t.deletedAt === null && t.status === 'active' && t.listId === activeListId,
    );
  }
  if (activeTagId) {
    return allTasks.filter(
      (t) => t.deletedAt === null && t.status === 'active' && t.tags.includes(activeTagId),
    );
  }
  if (activeView === 'trash') {
    return allTasks.filter((t) => t.deletedAt !== null);
  }
  if (activeView === 'completed') {
    return allTasks.filter((t) => t.deletedAt === null && t.status === 'completed');
  }
  const active = allTasks.filter((t) => t.deletedAt === null && t.status === 'active');
  if (activeView === 'inbox') {
    return active.filter((t) => t.listId === INBOX_LIST_ID);
  }
  if (activeView === 'today') {
    return active.filter(
      (t) =>
        t.dueDate !== null && (showOverdueInToday ? t.dueDate <= todayIso : t.dueDate === todayIso),
    );
  }
  if (activeView === 'next7') {
    return active.filter(
      (t) => t.dueDate !== null && t.dueDate >= todayIso && t.dueDate <= next7End,
    );
  }
  return active;
}

export function buildTaskGroups(
  allTasks: readonly TaskEntity[],
  lists: readonly ListEntity[],
  query: TaskViewQuery,
  locale?: ResolvedLocale,
): { groups: TaskGroup[]; flatTasks: TaskEntity[] } {
  const filtered = filterTasksForView(allTasks, query);

  if (!query.activeListId && !query.activeTagId && query.activeView === 'trash') {
    const sorted = filtered.toSorted((a, b) => (b.deletedAt ?? 0) - (a.deletedAt ?? 0));
    return {
      groups: [{ id: 'trash', title: t('tasks.group.deleted', undefined, locale), tasks: sorted }],
      flatTasks: sorted,
    };
  }

  if (!query.activeListId && !query.activeTagId && query.activeView === 'completed') {
    const sorted = filtered.toSorted(
      (a, b) => (b.completedAt ?? b.updatedAt) - (a.completedAt ?? a.updatedAt),
    );
    return {
      groups: [
        { id: 'completed', title: t('tasks.group.completed90d', undefined, locale), tasks: sorted },
      ],
      flatTasks: sorted,
    };
  }

  const sorted = sortTasks(filtered, query.sortBy, locale);

  if (!query.activeListId && !query.activeTagId && query.activeView === 'today') {
    const overdue = sorted.filter((t) => t.dueDate !== null && t.dueDate < query.todayIso);
    const today = sorted.filter((t) => t.dueDate === query.todayIso);
    const groups: TaskGroup[] = [];
    if (overdue.length > 0) {
      groups.push({
        id: 'overdue',
        title: t('due.overdue', undefined, locale),
        tasks: overdue,
        isOverdue: true,
      });
    }
    groups.push({
      id: 'today',
      title: t('due.today', undefined, locale),
      tasks: today,
      dropPatch: { dueDate: query.todayIso },
    });
    return { groups, flatTasks: [...overdue, ...today] };
  }

  if (!query.activeListId && !query.activeTagId && query.activeView === 'next7') {
    const map = new Map<string, TaskEntity[]>();
    for (let i = 0; i < 7; i += 1) {
      map.set(addDaysIso(query.todayIso, i), []);
    }
    for (const task of sorted) {
      if (!task.dueDate) continue;
      const bucket = map.get(task.dueDate) ?? [];
      bucket.push(task);
      map.set(task.dueDate, bucket);
    }
    const groups: TaskGroup[] = [];
    for (const [dateStr, tasks] of map.entries()) {
      if (tasks.length > 0 || dateStr === query.todayIso) {
        groups.push({
          id: `day-${dateStr}`,
          title: getNext7DaysGroupLabel(dateStr, query.todayIso, locale),
          tasks,
          dropPatch: { dueDate: dateStr },
        });
      }
    }
    return { groups, flatTasks: groups.flatMap((g) => g.tasks) };
  }

  if (!query.activeListId && !query.activeTagId && query.activeView === 'all') {
    const listMap = new Map(lists.map((l) => [l.id, l.name]));
    const byList = new Map<string, TaskEntity[]>();
    for (const task of sorted) {
      const bucket = byList.get(task.listId) ?? [];
      bucket.push(task);
      byList.set(task.listId, bucket);
    }
    const groups: TaskGroup[] = [];
    for (const [listId, tasks] of byList.entries()) {
      const title =
        listId === INBOX_LIST_ID
          ? t('tasks.view.inbox', undefined, locale)
          : (listMap.get(listId) ?? t('tasks.group.otherList', undefined, locale));
      groups.push({ id: `list-${listId}`, title, tasks, dropPatch: { listId } });
    }
    return { groups, flatTasks: groups.flatMap((g) => g.tasks) };
  }

  return {
    groups: [{ id: 'default', title: '', tasks: sorted }],
    flatTasks: sorted,
  };
}
