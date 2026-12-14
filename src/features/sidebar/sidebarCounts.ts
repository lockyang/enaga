import { INBOX_LIST_ID, type TaskEntity } from '../../core/types';

export interface SidebarCounts {
  readonly inbox: number;
  readonly today: number;
  readonly next7: number;
  readonly all: number;
  readonly completed: number;
  readonly trash: number;
  readonly byList: Record<string, number>;
  readonly byTag: Record<string, number>;
}

export function getLocalTodayIso(now: Date = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDaysIso(dateStr: string, days: number): string {
  const parts = dateStr.split('-');
  const utc = new Date(
    Date.UTC(Number(parts[0] ?? 0), Number(parts[1] ?? 1) - 1, Number(parts[2] ?? 1) + days),
  );
  return utc.toISOString().slice(0, 10);
}

export function computeSidebarCounts(
  tasks: readonly TaskEntity[],
  todayDate: string,
  showOverdueInToday = true,
): SidebarCounts {
  const next7EndDate = addDaysIso(todayDate, 6);
  let inbox = 0;
  let today = 0;
  let next7 = 0;
  let all = 0;
  let completed = 0;
  let trash = 0;
  const byList: Record<string, number> = {};
  const byTag: Record<string, number> = {};

  for (const task of tasks) {
    if (task.deletedAt !== null) {
      trash += 1;
      continue;
    }
    if (task.status === 'completed') {
      completed += 1;
      continue;
    }

    all += 1;
    if (task.listId === INBOX_LIST_ID) {
      inbox += 1;
    }
    byList[task.listId] = (byList[task.listId] ?? 0) + 1;

    for (const tagId of task.tags) {
      byTag[tagId] = (byTag[tagId] ?? 0) + 1;
    }

    if (task.dueDate !== null) {
      const isTodayMatch = showOverdueInToday
        ? task.dueDate <= todayDate
        : task.dueDate === todayDate;
      if (isTodayMatch) {
        today += 1;
      }
      if (task.dueDate >= todayDate && task.dueDate <= next7EndDate) {
        next7 += 1;
      }
    }
  }

  return { inbox, today, next7, all, completed, trash, byList, byTag };
}
