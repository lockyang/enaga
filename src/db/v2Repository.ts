import { buildFieldClock } from '../core/clock';
import type {
  BaseEntity,
  FieldClock,
  FieldStamp,
  HabitEntity,
  HabitLogEntity,
  HabitLogSyncField,
  HabitSyncField,
  PomodoroSessionEntity,
  PomodoroSessionSyncField,
} from '../core/types';
import type { EnagaDatabase } from './dexie';
import { allocateWriteStamp, compareAscii } from './taskRepository';

export interface CreatePomodoroSessionInput {
  id?: string | undefined;
  taskId?: string | null | undefined;
  startedAt: number;
  endedAt: number;
  durationSec: number;
  mode: 'countdown' | 'stopwatch';
  completed: boolean;
  note?: string | undefined;
}

export type UpdatePomodoroSessionPatch = Partial<Omit<CreatePomodoroSessionInput, 'id'>>;

export interface CreateHabitInput {
  id?: string | undefined;
  name: string;
  icon?: string | undefined;
  color?: string | undefined;
  frequency?: HabitEntity['frequency'] | undefined;
  targetDays?: number[] | undefined;
  targetCountPerWeek?: number | undefined;
  sortOrder?: string | undefined;
  archived?: boolean | undefined;
}

export type UpdateHabitPatch = Partial<Omit<CreateHabitInput, 'id'>>;

export interface UpsertHabitLogInput {
  id?: string | undefined;
  habitId: string;
  date: string;
  status: HabitLogEntity['status'];
  note?: string | undefined;
}

const POMODORO_SYNC_FIELDS: readonly PomodoroSessionSyncField[] = [
  'taskId',
  'startedAt',
  'endedAt',
  'durationSec',
  'mode',
  'completed',
  'note',
];

const HABIT_SYNC_FIELDS: readonly HabitSyncField[] = [
  'name',
  'icon',
  'color',
  'frequency',
  'targetDays',
  'targetCountPerWeek',
  'sortOrder',
  'archived',
];

const HABIT_LOG_SYNC_FIELDS: readonly HabitLogSyncField[] = ['habitId', 'date', 'status', 'note'];

function mergeEntityFields<K extends string, T extends BaseEntity<K>>(
  existing: T,
  fields: readonly K[],
  patch: Partial<Record<K, unknown>>,
  stamp: FieldStamp,
): T {
  const nextClock: FieldClock<K> = { ...existing.fieldClock };
  const next = { ...existing } as Record<string, unknown>;
  for (const field of fields) {
    const value = patch[field];
    if (value !== undefined) {
      next[field] = value;
      nextClock[field] = stamp;
    }
  }
  return {
    ...(next as unknown as T),
    updatedAt: stamp.ts,
    fieldClock: nextClock,
  };
}

async function listPomodoroSessionsOp(
  db: EnagaDatabase,
  includeDeleted = false,
): Promise<PomodoroSessionEntity[]> {
  const rows = await db.pomodoroSessions.toArray();
  const filtered = includeDeleted ? rows : rows.filter((r) => r.deletedAt === null);
  return filtered.sort((a, b) => b.startedAt - a.startedAt);
}

async function createPomodoroSessionOp(
  db: EnagaDatabase,
  nowFn: () => number,
  input: CreatePomodoroSessionInput,
): Promise<PomodoroSessionEntity> {
  return db.transaction('rw', [db.pomodoroSessions, db.syncMeta], async () => {
    const stamp = await allocateWriteStamp(db, nowFn);
    const session: PomodoroSessionEntity = {
      id: input.id ?? crypto.randomUUID(),
      taskId: input.taskId ?? null,
      startedAt: input.startedAt,
      endedAt: input.endedAt,
      durationSec: Math.max(0, Math.round(input.durationSec)),
      mode: input.mode,
      completed: input.completed,
      note: input.note ?? '',
      createdAt: stamp.ts,
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(POMODORO_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
    await db.pomodoroSessions.put(session);
    return session;
  });
}

async function updatePomodoroSessionOp(
  db: EnagaDatabase,
  nowFn: () => number,
  id: string,
  patch: UpdatePomodoroSessionPatch,
): Promise<PomodoroSessionEntity> {
  return db.transaction('rw', [db.pomodoroSessions, db.syncMeta], async () => {
    const existing = await db.pomodoroSessions.get(id);
    if (!existing) throw new Error(`PomodoroSession not found: ${id}`);
    const stamp = await allocateWriteStamp(db, nowFn);
    const updated = mergeEntityFields(existing, POMODORO_SYNC_FIELDS, patch, stamp);
    await db.pomodoroSessions.put(updated);
    return updated;
  });
}

async function softDeletePomodoroSessionOp(
  db: EnagaDatabase,
  nowFn: () => number,
  id: string,
): Promise<PomodoroSessionEntity> {
  return db.transaction('rw', [db.pomodoroSessions, db.syncMeta], async () => {
    const existing = await db.pomodoroSessions.get(id);
    if (!existing) throw new Error(`PomodoroSession not found: ${id}`);
    const stamp = await allocateWriteStamp(db, nowFn);
    const updated: PomodoroSessionEntity = {
      ...existing,
      deletedAt: stamp.ts,
      updatedAt: stamp.ts,
    };
    await db.pomodoroSessions.put(updated);
    return updated;
  });
}

async function listHabitsOp(
  db: EnagaDatabase,
  includeArchived = false,
  includeDeleted = false,
): Promise<HabitEntity[]> {
  const rows = await db.habits.toArray();
  return rows
    .filter((r) => (includeDeleted || r.deletedAt === null) && (includeArchived || !r.archived))
    .sort((a, b) => compareAscii(a.sortOrder, b.sortOrder));
}

async function createHabitOp(
  db: EnagaDatabase,
  nowFn: () => number,
  input: CreateHabitInput,
): Promise<HabitEntity> {
  return db.transaction('rw', [db.habits, db.syncMeta], async () => {
    const stamp = await allocateWriteStamp(db, nowFn);
    const habit: HabitEntity = {
      id: input.id ?? crypto.randomUUID(),
      name: input.name,
      icon: input.icon ?? 'Sparkles',
      color: input.color ?? '#3F74B8',
      frequency: input.frequency ?? 'daily',
      targetDays: input.targetDays ? [...input.targetDays] : [0, 1, 2, 3, 4, 5, 6],
      targetCountPerWeek: input.targetCountPerWeek ?? 7,
      sortOrder: input.sortOrder ?? 'a0',
      archived: input.archived ?? false,
      createdAt: stamp.ts,
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(HABIT_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
    await db.habits.put(habit);
    return habit;
  });
}

async function updateHabitOp(
  db: EnagaDatabase,
  nowFn: () => number,
  id: string,
  patch: UpdateHabitPatch,
): Promise<HabitEntity> {
  return db.transaction('rw', [db.habits, db.syncMeta], async () => {
    const existing = await db.habits.get(id);
    if (!existing) throw new Error(`Habit not found: ${id}`);
    const stamp = await allocateWriteStamp(db, nowFn);
    const updated = mergeEntityFields(existing, HABIT_SYNC_FIELDS, patch, stamp);
    await db.habits.put(updated);
    return updated;
  });
}

async function softDeleteHabitOp(
  db: EnagaDatabase,
  nowFn: () => number,
  id: string,
): Promise<HabitEntity> {
  return db.transaction('rw', [db.habits, db.syncMeta], async () => {
    const existing = await db.habits.get(id);
    if (!existing) throw new Error(`Habit not found: ${id}`);
    const stamp = await allocateWriteStamp(db, nowFn);
    const updated: HabitEntity = { ...existing, deletedAt: stamp.ts, updatedAt: stamp.ts };
    await db.habits.put(updated);
    return updated;
  });
}

async function listHabitLogsOp(
  db: EnagaDatabase,
  habitId?: string,
  includeDeleted = false,
): Promise<HabitLogEntity[]> {
  const rows = habitId
    ? await db.habitLogs.where('habitId').equals(habitId).toArray()
    : await db.habitLogs.toArray();
  const filtered = includeDeleted ? rows : rows.filter((r) => r.deletedAt === null);
  return filtered.sort((a, b) => compareAscii(b.date, a.date));
}

async function upsertHabitLogOp(
  db: EnagaDatabase,
  nowFn: () => number,
  input: UpsertHabitLogInput,
): Promise<HabitLogEntity> {
  return db.transaction('rw', [db.habitLogs, db.syncMeta], async () => {
    const existing = await db.habitLogs
      .where('[habitId+date]')
      .equals([input.habitId, input.date])
      .first();
    const stamp = await allocateWriteStamp(db, nowFn);
    if (existing) {
      const updated = mergeEntityFields(
        {
          ...existing,
          deletedAt: null,
          restoredAt: existing.deletedAt !== null ? stamp.ts : existing.restoredAt,
        },
        HABIT_LOG_SYNC_FIELDS,
        { status: input.status, note: input.note ?? existing.note },
        stamp,
      );
      await db.habitLogs.put(updated);
      return updated;
    }
    const created: HabitLogEntity = {
      id: input.id ?? crypto.randomUUID(),
      habitId: input.habitId,
      date: input.date,
      status: input.status,
      note: input.note ?? '',
      createdAt: stamp.ts,
      updatedAt: stamp.ts,
      deletedAt: null,
      restoredAt: null,
      fieldClock: buildFieldClock(HABIT_LOG_SYNC_FIELDS, stamp.ts, stamp.deviceId),
    };
    await db.habitLogs.put(created);
    return created;
  });
}

async function softDeleteHabitLogOp(
  db: EnagaDatabase,
  nowFn: () => number,
  id: string,
): Promise<HabitLogEntity> {
  return db.transaction('rw', [db.habitLogs, db.syncMeta], async () => {
    const existing = await db.habitLogs.get(id);
    if (!existing) throw new Error(`HabitLog not found: ${id}`);
    const stamp = await allocateWriteStamp(db, nowFn);
    const updated: HabitLogEntity = { ...existing, deletedAt: stamp.ts, updatedAt: stamp.ts };
    await db.habitLogs.put(updated);
    return updated;
  });
}

export function createV2Repository(db: EnagaDatabase, nowFn: () => number) {
  return {
    listPomodoroSessions: (includeDeleted = false) => listPomodoroSessionsOp(db, includeDeleted),
    createPomodoroSession: (input: CreatePomodoroSessionInput) =>
      createPomodoroSessionOp(db, nowFn, input),
    updatePomodoroSession: (id: string, patch: UpdatePomodoroSessionPatch) =>
      updatePomodoroSessionOp(db, nowFn, id, patch),
    softDeletePomodoroSession: (id: string) => softDeletePomodoroSessionOp(db, nowFn, id),
    listHabits: (includeArchived = false, includeDeleted = false) =>
      listHabitsOp(db, includeArchived, includeDeleted),
    createHabit: (input: CreateHabitInput) => createHabitOp(db, nowFn, input),
    updateHabit: (id: string, patch: UpdateHabitPatch) => updateHabitOp(db, nowFn, id, patch),
    softDeleteHabit: (id: string) => softDeleteHabitOp(db, nowFn, id),
    listHabitLogs: (habitId?: string, includeDeleted = false) =>
      listHabitLogsOp(db, habitId, includeDeleted),
    upsertHabitLog: (input: UpsertHabitLogInput) => upsertHabitLogOp(db, nowFn, input),
    softDeleteHabitLog: (id: string) => softDeleteHabitLogOp(db, nowFn, id),
  };
}
