import {
  INBOX_LIST_ID,
  type DriveActiveSnapshot,
  type HabitEntity,
  type HabitLogEntity,
  type ListEntity,
  type TagEntity,
  type TaskEntity,
} from '../../src/core/types';
import type { DriveClient } from '../../src/sync/syncTypes';
import type { Env } from '../types';
import { addDaysIso, formatDateInTimeZone, inferUserTimeZone } from './dateTime';
import { mutateUserSnapshot, readUserSnapshot, syncPushRemindersBestEffort } from './driveBridge';
import type { McpAuthContext } from './oauthTypes';
import {
  completeTaskInSnapshot,
  createListInSnapshot,
  createTaskInSnapshot,
  deleteTaskInSnapshot,
  logHabitInSnapshot,
  manageSubtaskInSnapshot,
  updateTaskInSnapshot,
  type CreateTaskParams,
  type ManageSubtaskParams,
  type UpdateTaskParams,
} from './taskMutations';

export interface ToolExecutionContext {
  auth: McpAuthContext;
  env: Env;
  origin: string;
  driveClient: DriveClient;
  now?: number | undefined;
}

interface LookupMaps {
  listNames: Map<string, string>;
  tagNames: Map<string, string>;
}

function buildLookupMaps(snapshot: DriveActiveSnapshot): LookupMaps {
  const listNames = new Map<string, string>([[INBOX_LIST_ID, 'Inbox']]);
  for (const list of snapshot.lists) {
    if (list.deletedAt === null) {
      listNames.set(list.id, list.name);
    }
  }
  const tagNames = new Map<string, string>();
  for (const tag of snapshot.tags) {
    if (tag.deletedAt === null) {
      tagNames.set(tag.id, tag.name);
    }
  }
  return { listNames, tagNames };
}

function sortTasksForAgent(tasks: readonly TaskEntity[]): TaskEntity[] {
  return [...tasks].sort((a, b) => {
    if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
    if (a.dueDate !== b.dueDate) {
      if (a.dueDate === null) return 1;
      if (b.dueDate === null) return -1;
      return a.dueDate.localeCompare(b.dueDate);
    }
    if (a.dueTime !== b.dueTime) {
      if (a.dueTime === null) return 1;
      if (b.dueTime === null) return -1;
      return a.dueTime.localeCompare(b.dueTime);
    }
    if (a.priority !== b.priority) return b.priority - a.priority;
    return a.sortOrder.localeCompare(b.sortOrder);
  });
}

function sanitizeTask(task: TaskEntity, lookups?: LookupMaps) {
  return {
    id: task.id,
    listId: task.listId,
    listName:
      lookups?.listNames.get(task.listId) ??
      (task.listId === INBOX_LIST_ID ? 'Inbox' : task.listId),
    title: task.title,
    content: task.content,
    status: task.status,
    completedAt: task.completedAt,
    priority: task.priority,
    startDate: task.startDate,
    dueDate: task.dueDate,
    dueTime: task.dueTime,
    isAllDay: task.isAllDay,
    timeZone: task.timeZone,
    repeatRule: task.repeatRule,
    tags: task.tags,
    tagNames: task.tags.map((id) => lookups?.tagNames.get(id) ?? id),
    reminders: task.reminders ?? [],
    subtasks: task.subtasks
      .filter((s) => s.deletedAt === null)
      .map((s) => ({
        id: s.id,
        title: s.title,
        completed: s.completed,
        sortOrder: s.sortOrder,
      })),
    sortOrder: task.sortOrder,
    isPinned: task.isPinned,
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
    deletedAt: task.deletedAt,
  };
}

function sanitizeList(list: ListEntity) {
  return {
    id: list.id,
    name: list.name,
    folderId: list.folderId,
    color: list.color,
    icon: list.icon,
    sortOrder: list.sortOrder,
    sortBy: list.sortBy,
    archived: list.archived,
  };
}

function sanitizeTag(tag: TagEntity) {
  return {
    id: tag.id,
    name: tag.name,
    color: tag.color,
    sortOrder: tag.sortOrder,
  };
}

function sanitizeHabit(habit: HabitEntity) {
  return {
    id: habit.id,
    name: habit.name,
    icon: habit.icon,
    color: habit.color,
    frequency: habit.frequency,
    targetDays: habit.targetDays,
    targetCountPerWeek: habit.targetCountPerWeek,
    archived: habit.archived,
  };
}

function sanitizeHabitLog(log: HabitLogEntity) {
  return {
    id: log.id,
    habitId: log.habitId,
    date: log.date,
    status: log.status,
    note: log.note,
  };
}

export function getAgendaFromSnapshot(
  snapshot: DriveActiveSnapshot,
  dateIso: string,
  timeZone = 'UTC',
) {
  const lookups = buildLookupMaps(snapshot);
  const next7Iso = addDaysIso(dateIso, 7);
  const active = snapshot.tasks.filter((t) => t.deletedAt === null && t.status === 'active');
  const overdue = sortTasksForAgent(
    active.filter((t) => t.dueDate !== null && t.dueDate < dateIso),
  ).map((t) => sanitizeTask(t, lookups));
  const dueToday = sortTasksForAgent(active.filter((t) => t.dueDate === dateIso)).map((t) =>
    sanitizeTask(t, lookups),
  );
  const upcomingCount = active.filter(
    (t) => t.dueDate !== null && t.dueDate > dateIso && t.dueDate <= next7Iso,
  ).length;
  const inboxCount = active.filter((t) => t.listId === INBOX_LIST_ID).length;
  const activeHabits = snapshot.habits.filter((h) => h.deletedAt === null && !h.archived);
  const todayLogs = new Map(
    snapshot.habitLogs
      .filter((l) => l.deletedAt === null && l.date === dateIso)
      .map((l) => [l.habitId, l.status]),
  );

  return {
    date: dateIso,
    timeZone,
    overdueCount: overdue.length,
    dueTodayCount: dueToday.length,
    upcomingCount,
    inboxCount,
    overdue,
    dueToday,
    habits: activeHabits.map((h) => ({
      ...sanitizeHabit(h),
      todayStatus: todayLogs.get(h.id) ?? null,
    })),
  };
}

export function listTasksFromSnapshot(
  snapshot: DriveActiveSnapshot,
  args: Record<string, unknown>,
  now: number,
) {
  const lookups = buildLookupMaps(snapshot);
  const timeZone = inferUserTimeZone(
    snapshot,
    typeof args.timeZone === 'string' ? args.timeZone : undefined,
  );
  const dateIso =
    typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date)
      ? args.date
      : formatDateInTimeZone(now, timeZone);
  const view = typeof args.view === 'string' ? args.view : 'all';
  const next7Iso = addDaysIso(dateIso, 7);

  let tasks = snapshot.tasks.filter((t) => {
    if (view === 'trash') return t.deletedAt !== null;
    if (t.deletedAt !== null) return false;
    if (view === 'completed') return t.status === 'completed';
    if (t.status !== 'active') return false;
    if (view === 'inbox') return t.listId === INBOX_LIST_ID;
    if (view === 'today') return t.dueDate !== null && t.dueDate <= dateIso;
    if (view === 'next7') return t.dueDate !== null && t.dueDate <= next7Iso;
    return true;
  });

  if (typeof args.listId === 'string' && args.listId.trim()) {
    const lid = args.listId.trim();
    tasks = tasks.filter((t) => t.listId === lid);
  } else if (typeof args.listName === 'string' && args.listName.trim()) {
    const q = args.listName.trim().toLowerCase();
    if (q === 'inbox' || q === '收集箱') {
      tasks = tasks.filter((t) => t.listId === INBOX_LIST_ID);
    } else {
      const matchedList = snapshot.lists.find(
        (l) => l.deletedAt === null && l.name.trim().toLowerCase() === q,
      );
      tasks = matchedList ? tasks.filter((t) => t.listId === matchedList.id) : [];
    }
  }
  if (typeof args.priority === 'number') {
    tasks = tasks.filter((t) => t.priority === args.priority);
  }
  if (typeof args.tag === 'string' && args.tag.trim()) {
    const q = args.tag.trim().toLowerCase();
    const matchedTag = snapshot.tags.find(
      (tg) => tg.deletedAt === null && (tg.id === args.tag || tg.name.trim().toLowerCase() === q),
    );
    const targetId = matchedTag ? matchedTag.id : args.tag.trim();
    tasks = tasks.filter((t) => t.tags.includes(targetId));
  }
  if (typeof args.query === 'string' && args.query.trim()) {
    const needle = args.query.trim().toLowerCase();
    tasks = tasks.filter(
      (t) => t.title.toLowerCase().includes(needle) || t.content.toLowerCase().includes(needle),
    );
  }

  const sorted = sortTasksForAgent(tasks);
  const limit =
    typeof args.limit === 'number' && Number.isInteger(args.limit) && args.limit > 0
      ? Math.min(args.limit, 200)
      : 100;
  return {
    total: sorted.length,
    date: dateIso,
    timeZone,
    tasks: sorted.slice(0, limit).map((t) => sanitizeTask(t, lookups)),
  };
}

async function executeReadTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
  now: number,
): Promise<unknown> {
  const { snapshot } = await readUserSnapshot(ctx.driveClient, now);
  const timeZone = inferUserTimeZone(
    snapshot,
    typeof args.timeZone === 'string' ? args.timeZone : undefined,
  );
  const resolveDate = () =>
    typeof args.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(args.date)
      ? args.date
      : formatDateInTimeZone(now, timeZone);

  switch (name) {
    case 'get_agenda':
      return getAgendaFromSnapshot(snapshot, resolveDate(), timeZone);
    case 'list_tasks':
      return listTasksFromSnapshot(snapshot, args, now);
    case 'get_task': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) throw new Error('taskId is required');
      const task = snapshot.tasks.find((t) => t.id === taskId);
      if (!task) throw new Error(`Task not found: ${taskId}`);
      return { task: sanitizeTask(task, buildLookupMaps(snapshot)) };
    }
    case 'list_lists':
      return {
        lists: [
          {
            id: INBOX_LIST_ID,
            name: 'Inbox',
            folderId: null,
            color: '#3f74b8',
            icon: 'inbox',
            sortOrder: '0',
            sortBy: 'manual',
            archived: false,
          },
          ...snapshot.lists.filter((l) => l.deletedAt === null).map(sanitizeList),
        ],
        folders: snapshot.folders
          .filter((f) => f.deletedAt === null)
          .map((f) => ({ id: f.id, name: f.name, sortOrder: f.sortOrder })),
      };
    case 'list_tags':
      return { tags: snapshot.tags.filter((t) => t.deletedAt === null).map(sanitizeTag) };
    case 'list_habits': {
      const dateIso = resolveDate();
      const logs = snapshot.habitLogs.filter((l) => l.deletedAt === null);
      const todayLogs = new Map(
        logs.filter((l) => l.date === dateIso).map((l) => [l.habitId, l.status]),
      );
      return {
        date: dateIso,
        timeZone,
        habits: snapshot.habits
          .filter((h) => h.deletedAt === null)
          .map((h) => ({ ...sanitizeHabit(h), todayStatus: todayLogs.get(h.id) ?? null })),
        recentLogs: logs.slice(-50).map(sanitizeHabitLog),
      };
    }
    default:
      return undefined;
  }
}

async function mutateTaskAndSyncPush<T>(
  ctx: ToolExecutionContext,
  now: number,
  mutator: Parameters<typeof mutateUserSnapshot<T>>[0]['mutator'],
): Promise<{ snapshot: DriveActiveSnapshot; result: T }> {
  const { snapshot, result } = await mutateUserSnapshot({
    driveClient: ctx.driveClient,
    now,
    mutator,
  });
  await syncPushRemindersBestEffort(ctx.env, ctx.auth.user.email, ctx.origin, snapshot.tasks, now);
  return { snapshot, result };
}

async function executeWriteTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
  now: number,
): Promise<unknown> {
  switch (name) {
    case 'create_task': {
      const { snapshot, result } = await mutateTaskAndSyncPush(ctx, now, (snap, stamp) =>
        createTaskInSnapshot(snap, args as unknown as CreateTaskParams, stamp),
      );
      return { task: sanitizeTask(result, buildLookupMaps(snapshot)) };
    }
    case 'update_task': {
      const { snapshot, result } = await mutateTaskAndSyncPush(ctx, now, (snap, stamp) =>
        updateTaskInSnapshot(snap, args as unknown as UpdateTaskParams, stamp),
      );
      return { task: sanitizeTask(result, buildLookupMaps(snapshot)) };
    }
    case 'complete_task': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) throw new Error('taskId is required');
      const completed = typeof args.completed === 'boolean' ? args.completed : true;
      const { snapshot, result } = await mutateTaskAndSyncPush(ctx, now, (snap, stamp) =>
        completeTaskInSnapshot(snap, taskId, completed, stamp),
      );
      const lookups = buildLookupMaps(snapshot);
      return {
        task: sanitizeTask(result.task, lookups),
        nextTask: result.nextTask ? sanitizeTask(result.nextTask, lookups) : null,
      };
    }
    case 'delete_task': {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      if (!taskId) throw new Error('taskId is required');
      const restore = args.restore === true;
      const { snapshot, result } = await mutateTaskAndSyncPush(ctx, now, (snap, stamp) =>
        deleteTaskInSnapshot(snap, taskId, restore, stamp),
      );
      return { task: sanitizeTask(result, buildLookupMaps(snapshot)) };
    }
    case 'manage_subtasks': {
      const { snapshot, result } = await mutateUserSnapshot({
        driveClient: ctx.driveClient,
        now,
        mutator: (snap, stamp) =>
          manageSubtaskInSnapshot(snap, args as unknown as ManageSubtaskParams, stamp),
      });
      return { task: sanitizeTask(result, buildLookupMaps(snapshot)) };
    }
    case 'create_list': {
      const { result } = await mutateUserSnapshot({
        driveClient: ctx.driveClient,
        now,
        mutator: (snap, stamp) =>
          createListInSnapshot(
            snap,
            args as unknown as {
              name: string;
              color?: string;
              icon?: string;
              sortBy?: ListEntity['sortBy'];
            },
            stamp,
          ),
      });
      return { list: sanitizeList(result) };
    }
    case 'log_habit': {
      const { result } = await mutateUserSnapshot({
        driveClient: ctx.driveClient,
        now,
        mutator: (snap, stamp) =>
          logHabitInSnapshot(
            snap,
            args as unknown as {
              habitId?: string;
              habitName?: string;
              date?: string;
              timeZone?: string;
              status?: 'done' | 'skipped';
              note?: string;
            },
            stamp,
          ),
      });
      return { log: sanitizeHabitLog(result) };
    }
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

export async function executeMcpTool(
  name: string,
  args: Record<string, unknown>,
  ctx: ToolExecutionContext,
): Promise<unknown> {
  const now = ctx.now ?? Date.now();
  const readResult = await executeReadTool(name, args, ctx, now);
  if (readResult !== undefined) {
    return readResult;
  }
  return executeWriteTool(name, args, ctx, now);
}

export async function readMcpResource(uri: string, ctx: ToolExecutionContext): Promise<string> {
  switch (uri) {
    case 'enaga://agenda/today':
      return JSON.stringify(await executeMcpTool('get_agenda', {}, ctx), null, 2);
    case 'enaga://tasks/inbox':
      return JSON.stringify(await executeMcpTool('list_tasks', { view: 'inbox' }, ctx), null, 2);
    case 'enaga://lists':
      return JSON.stringify(await executeMcpTool('list_lists', {}, ctx), null, 2);
    case 'enaga://tags':
      return JSON.stringify(await executeMcpTool('list_tags', {}, ctx), null, 2);
    case 'enaga://habits':
      return JSON.stringify(await executeMcpTool('list_habits', {}, ctx), null, 2);
    default:
      throw new Error(`Resource not found: ${uri}`);
  }
}
