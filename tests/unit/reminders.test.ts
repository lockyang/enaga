import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { buildFieldClock } from '../../src/core/clock';
import { mergeSnapshots, SETTINGS_SYNC_FIELDS, TASK_SYNC_FIELDS } from '../../src/core/merge';
import {
  buildUpcomingReminders,
  computeDueEpochMs,
  DEFAULT_TIMED_REMINDERS,
  formatReminderOffset,
  getReminderPresets,
  isTimestampInQuietHours,
  normalizeReminders,
  REMINDER_PRESETS,
  resolveDefaultTaskReminders,
} from '../../src/core/reminders';
import { advanceRepeatingTask } from '../../src/core/repeat';
import type { DriveActiveSnapshot, TaskEntity } from '../../src/core/types';
import { EnagaDatabase } from '../../src/db/dexie';
import { createRepositories } from '../../src/db/repositories';
import { setRuntimeLocale } from '../../src/i18n/core';

function makeTask(overrides: Partial<TaskEntity> & { id: string }): TaskEntity {
  return {
    listId: 'inbox',
    title: 'Test task',
    content: '',
    status: 'active',
    completedAt: null,
    priority: 0,
    startDate: null,
    dueDate: '2026-12-10',
    dueTime: '09:30',
    isAllDay: false,
    timeZone: 'Asia/Shanghai',
    repeatRule: null,
    tags: [],
    subtasks: [],
    sortOrder: 'a0',
    isPinned: false,
    createdAt: 1000,
    updatedAt: 1000,
    deletedAt: null,
    restoredAt: null,
    fieldClock: buildFieldClock(TASK_SYNC_FIELDS, 1000, 'dev-a'),
    ...overrides,
  };
}

describe('reminders core helpers', () => {
  afterEach(() => {
    setRuntimeLocale('en');
  });

  it('exposes expected default and preset constants', () => {
    expect(DEFAULT_TIMED_REMINDERS).toEqual([30]);
    expect(REMINDER_PRESETS.map((p) => p.minutes)).toEqual([0, 5, 15, 30, 60, 1440]);
    expect(getReminderPresets('en').map((p) => p.label)).toEqual([
      'On time',
      '5 min early',
      '15 min early',
      '30 min early',
      '1 hr early',
      '1 day early',
    ]);
    expect(getReminderPresets('zh-CN').map((p) => p.shortLabel)).toEqual([
      '准时',
      '提前 5m',
      '提前 15m',
      '提前 30m',
      '提前 1h',
      '提前 1d',
    ]);
  });

  it('normalizes reminder offsets by filtering, deduplicating, and sorting ascending', () => {
    expect(normalizeReminders(null)).toEqual([]);
    expect(normalizeReminders(undefined)).toEqual([]);
    expect(
      normalizeReminders([-0, 60, 15, 60, -5, 1.5, Number.NaN, Infinity, 43200, 43201, 0]),
    ).toEqual([0, 15, 60, 43200]);
  });

  it('formats reminder offsets cleanly in both en and zh-CN', () => {
    expect(formatReminderOffset(0)).toBe('On time');
    expect(formatReminderOffset(5)).toBe('5 min early');
    expect(formatReminderOffset(30)).toBe('30 min early');
    expect(formatReminderOffset(60)).toBe('1 hr early');
    expect(formatReminderOffset(120)).toBe('2 hrs early');
    expect(formatReminderOffset(1440)).toBe('1 day early');
    expect(formatReminderOffset(2880)).toBe('2 days early');

    setRuntimeLocale('zh-CN');
    expect(formatReminderOffset(0)).toBe('准时');
    expect(formatReminderOffset(5)).toBe('提前 5 分钟');
    expect(formatReminderOffset(30)).toBe('提前 30 分钟');
    expect(formatReminderOffset(60)).toBe('提前 1 小时');
    expect(formatReminderOffset(1440)).toBe('提前 1 天');
  });

  it('resolves default task reminders for timed and non-timed tasks', () => {
    expect(resolveDefaultTaskReminders(true, undefined)).toEqual([30]);
    expect(resolveDefaultTaskReminders(true, undefined, [15, 5, 15])).toEqual([5, 15]);
    expect(resolveDefaultTaskReminders(true, [60, 0], [15])).toEqual([0, 60]);
    expect(resolveDefaultTaskReminders(false, undefined, [30])).toBeUndefined();
    expect(resolveDefaultTaskReminders(false, [10])).toEqual([10]);
  });

  it('computes due epoch ms accurately across IANA time zones and DST', () => {
    expect(computeDueEpochMs('2026-12-10', '09:30', 'Asia/Shanghai')).toBe(
      Date.UTC(2026, 11, 10, 1, 30, 0),
    );
    expect(computeDueEpochMs('2026-12-10', '09:30', 'UTC')).toBe(Date.UTC(2026, 11, 10, 9, 30, 0));
    expect(computeDueEpochMs('2026-12-10', '09:30', 'America/New_York')).toBe(
      Date.UTC(2026, 11, 10, 14, 30, 0),
    );
    expect(computeDueEpochMs('2026-07-15', '09:30', 'America/New_York')).toBe(
      Date.UTC(2026, 6, 15, 13, 30, 0),
    );

    expect(computeDueEpochMs('2026-02-29', '09:30', 'UTC')).toBeNull();
    expect(computeDueEpochMs('2026-12-10', '24:00', 'UTC')).toBeNull();
    expect(computeDueEpochMs('invalid', '09:30', 'UTC')).toBeNull();
    expect(computeDueEpochMs('2026-12-10', '09:30', 'Invalid/Zone')).not.toBeNull();
  });

  it('evaluates quiet hours for overnight, daytime, disabled, and equal-boundary configs', () => {
    const overnight = { enabled: true, start: '23:00', end: '08:00', timeZone: 'Asia/Shanghai' };
    expect(
      isTimestampInQuietHours(
        computeDueEpochMs('2026-12-10', '22:59', 'Asia/Shanghai')!,
        overnight,
      ),
    ).toBe(false);
    expect(
      isTimestampInQuietHours(
        computeDueEpochMs('2026-12-10', '23:00', 'Asia/Shanghai')!,
        overnight,
      ),
    ).toBe(true);
    expect(
      isTimestampInQuietHours(
        computeDueEpochMs('2026-12-11', '02:15', 'Asia/Shanghai')!,
        overnight,
      ),
    ).toBe(true);
    expect(
      isTimestampInQuietHours(
        computeDueEpochMs('2026-12-11', '07:59', 'Asia/Shanghai')!,
        overnight,
      ),
    ).toBe(true);
    expect(
      isTimestampInQuietHours(
        computeDueEpochMs('2026-12-11', '08:00', 'Asia/Shanghai')!,
        overnight,
      ),
    ).toBe(false);

    const daytime = { enabled: true, start: '12:00', end: '14:00', timeZone: 'Asia/Shanghai' };
    expect(
      isTimestampInQuietHours(computeDueEpochMs('2026-12-10', '11:59', 'Asia/Shanghai')!, daytime),
    ).toBe(false);
    expect(
      isTimestampInQuietHours(computeDueEpochMs('2026-12-10', '12:00', 'Asia/Shanghai')!, daytime),
    ).toBe(true);
    expect(
      isTimestampInQuietHours(computeDueEpochMs('2026-12-10', '13:30', 'Asia/Shanghai')!, daytime),
    ).toBe(true);
    expect(
      isTimestampInQuietHours(computeDueEpochMs('2026-12-10', '14:00', 'Asia/Shanghai')!, daytime),
    ).toBe(false);

    expect(
      isTimestampInQuietHours(computeDueEpochMs('2026-12-10', '23:30', 'Asia/Shanghai')!, {
        ...overnight,
        enabled: false,
      }),
    ).toBe(false);
    expect(
      isTimestampInQuietHours(computeDueEpochMs('2026-12-10', '23:30', 'Asia/Shanghai')!, {
        enabled: true,
        start: '23:00',
        end: '23:00',
        timeZone: 'Asia/Shanghai',
      }),
    ).toBe(false);
  });

  it('builds sorted upcoming reminders within the window and skips ineligible tasks', () => {
    const nowMs = Date.UTC(2026, 11, 10, 0, 0, 0);
    const tasks: TaskEntity[] = [
      makeTask({
        id: 'task a',
        title: 'Morning standup',
        dueDate: '2026-12-10',
        dueTime: '09:30',
        reminders: [30, 0],
      }),
      makeTask({
        id: 'task-early',
        title: 'Earlier ping',
        dueDate: '2026-12-10',
        dueTime: '08:30',
        reminders: [30],
      }),
      makeTask({
        id: 'task-grace',
        title: 'Just missed grace',
        dueDate: '2026-12-10',
        dueTime: '07:58',
        reminders: [0],
      }),
      makeTask({
        id: 'task-far',
        title: 'Beyond horizon',
        dueDate: '2026-12-30',
        dueTime: '10:00',
        reminders: [30],
      }),
      makeTask({ id: 'task-completed', status: 'completed', reminders: [30] }),
      makeTask({ id: 'task-deleted', deletedAt: nowMs, reminders: [30] }),
      makeTask({ id: 'task-allday', isAllDay: true, reminders: [30] }),
      makeTask({ id: 'task-noreminder', reminders: [] }),
    ];

    expect(buildUpcomingReminders(tasks, nowMs, 14)).toEqual([
      {
        id: 'task-early:2026-12-10:08:30:30',
        taskId: 'task-early',
        title: 'Earlier ping',
        fireAt: Date.UTC(2026, 11, 10, 0, 0, 0),
        offsetMinutes: 30,
        dueDate: '2026-12-10',
        dueTime: '08:30',
        url: '/tasks/today?task=task-early',
      },
      {
        id: 'task a:2026-12-10:09:30:30',
        taskId: 'task a',
        title: 'Morning standup',
        fireAt: Date.UTC(2026, 11, 10, 1, 0, 0),
        offsetMinutes: 30,
        dueDate: '2026-12-10',
        dueTime: '09:30',
        url: '/tasks/today?task=task%20a',
      },
      {
        id: 'task a:2026-12-10:09:30:0',
        taskId: 'task a',
        title: 'Morning standup',
        fireAt: Date.UTC(2026, 11, 10, 1, 30, 0),
        offsetMinutes: 0,
        dueDate: '2026-12-10',
        dueTime: '09:30',
        url: '/tasks/today?task=task%20a',
      },
    ]);
  });

  it('preserves reminders across repeat advancement and field-level merge', () => {
    const task = makeTask({
      id: 'rep-1',
      repeatRule: { freq: 'DAILY', interval: 1, anchor: 'SCHEDULE' },
      reminders: [15, 60],
    });
    const { nextTask } = advanceRepeatingTask(task, 2000, 'dev-a', 2001);
    expect(nextTask?.reminders).toEqual([15, 60]);
    expect(nextTask?.reminders).not.toBe(task.reminders);

    const baseSnap = (tasks: TaskEntity[], quietHoursEnabled: boolean): DriveActiveSnapshot => ({
      schemaVersion: 1,
      exportedAt: 2000,
      lastModifiedByDevice: 'dev-a',
      tasks,
      lists: [],
      folders: [],
      tags: [],
      settings: {
        id: 'singleton',
        theme: 'system',
        weekStart: 1,
        defaultListId: 'inbox',
        showOverdueInToday: true,
        enableSwipeGestures: true,
        pomodoroWorkMinutes: 25,
        pomodoroBreakMinutes: 5,
        defaultReminderOffsets: [30],
        quietHoursEnabled,
        quietHoursStart: '23:00',
        quietHoursEnd: '08:00',
        createdAt: 1000,
        updatedAt: 2000,
        deletedAt: null,
        restoredAt: null,
        fieldClock: buildFieldClock(SETTINGS_SYNC_FIELDS, 1000, 'dev-a'),
      },
      pomodoroSessions: [],
      habits: [],
      habitLogs: [],
    });

    const local = baseSnap([makeTask({ id: 't1', reminders: [5] })], false);
    const remote = baseSnap(
      [
        makeTask({
          id: 't1',
          reminders: [0, 30],
          updatedAt: 3000,
          fieldClock: {
            ...buildFieldClock(TASK_SYNC_FIELDS, 1000, 'dev-a'),
            reminders: { ts: 3000, deviceId: 'dev-b' },
          },
        }),
      ],
      true,
    );
    remote.settings.fieldClock.quietHoursEnabled = { ts: 3000, deviceId: 'dev-b' };

    const merged = mergeSnapshots(local, remote, { now: 4000 });
    expect(merged.snapshot.tasks[0]?.reminders).toEqual([0, 30]);
    expect(merged.snapshot.settings.quietHoursEnabled).toBe(true);
  });
});

describe('reminders repository integration', () => {
  const dbs: EnagaDatabase[] = [];

  afterEach(async () => {
    for (const db of dbs.splice(0)) {
      db.close();
      await db.delete();
    }
  });

  it('attaches default and custom reminders on createTask and exposes default settings', async () => {
    let now = 1_700_000_000_000;
    const db = new EnagaDatabase(`reminders_test_${crypto.randomUUID()}`);
    dbs.push(db);
    const repo = createRepositories(db, () => (now += 10));

    const { settings } = await repo.ensureInitialized();
    expect(settings.defaultReminderOffsets).toEqual([30]);
    expect(settings.quietHoursEnabled).toBe(false);
    expect(settings.quietHoursStart).toBe('23:00');
    expect(settings.quietHoursEnd).toBe('08:00');

    const timedDefault = await repo.createTask({
      title: 'Timed task',
      dueDate: '2026-12-10',
      dueTime: '09:30',
    });
    expect(timedDefault.reminders).toEqual([30]);

    await repo.updateSettings({ defaultReminderOffsets: [15, 5], quietHoursEnabled: true });
    const timedFromSettings = await repo.createTask({
      title: 'Uses updated settings',
      dueDate: '2026-12-10',
      dueTime: '11:00',
    });
    expect(timedFromSettings.reminders).toEqual([5, 15]);

    const explicit = await repo.createTask({
      title: 'Explicit reminders',
      dueDate: '2026-12-10',
      dueTime: '12:00',
      reminders: [60, 0, 60],
    });
    expect(explicit.reminders).toEqual([0, 60]);
    expect(explicit.fieldClock.reminders).toBeDefined();

    const untimed = await repo.createTask({ title: 'No time', dueDate: '2026-12-10' });
    expect(untimed.reminders).toBeUndefined();
  });
});
