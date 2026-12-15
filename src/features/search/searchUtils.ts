import {
  INBOX_LIST_ID,
  type ListEntity,
  type Priority,
  type TagEntity,
  type TaskEntity,
} from '../../core/types';
import { t, type ResolvedLocale } from '../../i18n';

export type SearchStatusFilter = 'all' | 'active' | 'completed';
export type SearchPriorityFilter = 'all' | Priority;

export interface SearchResultItem {
  readonly task: TaskEntity;
  readonly listName: string;
  readonly listColor: string | null;
  readonly matchedTags: readonly TagEntity[];
  readonly matchedIn: readonly string[];
  readonly score: number;
}

function buildListMap(lists: readonly ListEntity[]): Map<string, ListEntity> {
  const map = new Map<string, ListEntity>();
  for (const list of lists) {
    if (list.deletedAt === null) {
      map.set(list.id, list);
    }
  }
  return map;
}

function buildTagMap(tags: readonly TagEntity[]): Map<string, TagEntity> {
  const map = new Map<string, TagEntity>();
  for (const tag of tags) {
    if (tag.deletedAt === null) {
      map.set(tag.id, tag);
    }
  }
  return map;
}

function scoreTaskMatch(
  task: TaskEntity,
  listName: string,
  taskTags: readonly TagEntity[],
  terms: readonly string[],
  locale?: ResolvedLocale,
): { score: number; matchedIn: string[] } | null {
  const titleLower = task.title.toLowerCase();
  const contentLower = task.content.toLowerCase();
  const listLower = listName.toLowerCase();
  const activeSubtasks = task.subtasks
    .filter((sub) => sub.deletedAt === null)
    .map((sub) => sub.title.toLowerCase());
  const tagNames = taskTags.map((tag) => tag.name.toLowerCase());

  let totalScore = 0;
  const matchedSet = new Set<string>();

  for (const term of terms) {
    let termScore = 0;
    if (titleLower.includes(term)) {
      termScore += titleLower.startsWith(term) ? 120 : 80;
      matchedSet.add(t('search.match.title', undefined, locale));
    }
    if (tagNames.some((name) => name.includes(term))) {
      termScore += 50;
      matchedSet.add(t('search.match.tag', undefined, locale));
    }
    if (listLower.includes(term)) {
      termScore += 40;
      matchedSet.add(t('search.match.list', undefined, locale));
    }
    if (activeSubtasks.some((sub) => sub.includes(term))) {
      termScore += 35;
      matchedSet.add(t('search.match.subtask', undefined, locale));
    }
    if (contentLower.includes(term)) {
      termScore += 20;
      matchedSet.add(t('search.match.notes', undefined, locale));
    }
    if (termScore === 0) {
      return null;
    }
    totalScore += termScore;
  }

  return { score: totalScore, matchedIn: [...matchedSet] };
}

export function searchLocalTasks(
  tasks: readonly TaskEntity[],
  lists: readonly ListEntity[],
  tags: readonly TagEntity[],
  query: string,
  statusFilter: SearchStatusFilter,
  priorityFilter: SearchPriorityFilter,
  locale?: ResolvedLocale,
): SearchResultItem[] {
  const listMap = buildListMap(lists);
  const tagMap = buildTagMap(tags);
  const terms = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((term) => term.length > 0);

  const results: SearchResultItem[] = [];

  for (const task of tasks) {
    if (task.deletedAt !== null) continue;
    if (statusFilter !== 'all' && task.status !== statusFilter) continue;
    if (priorityFilter !== 'all' && task.priority !== priorityFilter) continue;

    const listEntity = task.listId === INBOX_LIST_ID ? undefined : listMap.get(task.listId);
    const listName =
      task.listId === INBOX_LIST_ID
        ? t('search.inbox', undefined, locale)
        : (listEntity?.name ?? t('search.uncategorized', undefined, locale));
    const listColor = listEntity?.color ?? null;
    const taskTags: TagEntity[] = [];
    for (const tagId of task.tags) {
      const found = tagMap.get(tagId);
      if (found) taskTags.push(found);
    }

    if (terms.length === 0) {
      results.push({
        task,
        listName,
        listColor,
        matchedTags: taskTags,
        matchedIn: [],
        score: task.status === 'active' ? 10 : 0,
      });
      continue;
    }

    const match = scoreTaskMatch(task, listName, taskTags, terms, locale);
    if (match) {
      results.push({
        task,
        listName,
        listColor,
        matchedTags: taskTags,
        matchedIn: match.matchedIn,
        score: match.score + (task.status === 'active' ? 15 : 0),
      });
    }
  }

  return results.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return b.task.updatedAt - a.task.updatedAt;
  });
}
