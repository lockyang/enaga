import { expect, test, type Locator, type Page } from '@playwright/test';
import type {
  DriveActiveSnapshot,
  FieldStamp,
  HabitEntity,
  HabitLogEntity,
  PomodoroSessionEntity,
  SyncMetaEntity,
  TaskEntity,
} from '../../src/core/types';
import { attachMockDriveRoutes, MockDriveStore } from './mockDriveServer';

interface V2IndexedDbDump {
  tasks: TaskEntity[];
  pomodoroSessions: PomodoroSessionEntity[];
  habits: HabitEntity[];
  habitLogs: HabitLogEntity[];
  syncMeta: SyncMetaEntity | null;
}

async function readIndexedDb(page: Page): Promise<V2IndexedDbDump> {
  return page.evaluate(
    () =>
      new Promise<V2IndexedDbDump>((resolve, reject) => {
        const req = indexedDB.open('enaga_db');
        req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
        req.onsuccess = () => {
          const db = req.result;
          try {
            const tx = db.transaction(
              ['tasks', 'pomodoroSessions', 'habits', 'habitLogs', 'syncMeta'],
              'readonly',
            );
            const tasksReq = tx.objectStore('tasks').getAll();
            const sessionsReq = tx.objectStore('pomodoroSessions').getAll();
            const habitsReq = tx.objectStore('habits').getAll();
            const habitLogsReq = tx.objectStore('habitLogs').getAll();
            const metaReq = tx.objectStore('syncMeta').get('primary');
            tx.oncomplete = () => {
              db.close();
              resolve({
                tasks: (tasksReq.result as TaskEntity[]) ?? [],
                pomodoroSessions: (sessionsReq.result as PomodoroSessionEntity[]) ?? [],
                habits: (habitsReq.result as HabitEntity[]) ?? [],
                habitLogs: (habitLogsReq.result as HabitLogEntity[]) ?? [],
                syncMeta: (metaReq.result as SyncMetaEntity | undefined) ?? null,
              });
            };
            tx.onerror = () => {
              db.close();
              reject(tx.error ?? new Error('IndexedDB read transaction failed'));
            };
          } catch (error) {
            db.close();
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        };
      }),
  );
}

function getLocalTodayIso(): string {
  const date = new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

async function dragElementToTarget(page: Page, source: Locator, target: Locator): Promise<void> {
  await source.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const srcBox = await source.boundingBox();
  const dstBox = await target.boundingBox();
  expect(srcBox).not.toBeNull();
  expect(dstBox).not.toBeNull();

  const srcX = srcBox!.x + srcBox!.width / 2;
  const srcY = srcBox!.y + srcBox!.height / 2;
  const dstX = dstBox!.x + dstBox!.width / 2;
  const dstY = dstBox!.y + dstBox!.height / 2;

  await page.mouse.move(srcX, srcY);
  await page.mouse.down();
  await page.mouse.move(srcX + 8, srcY + 8, { steps: 3 });
  await page.mouse.move(dstX, dstY, { steps: 15 });
  await page.mouse.up();
}

async function waitForDesktopSyncDone(page: Page): Promise<void> {
  const pill = page.getByTestId('sidebar-sync-pill');
  await expect(pill).toHaveAttribute('data-sync-status', 'synced', { timeout: 15_000 });
}

async function triggerDesktopSync(page: Page): Promise<void> {
  const pill = page.getByTestId('sidebar-sync-pill');
  await expect(pill).not.toHaveAttribute('data-sync-status', 'syncing', { timeout: 15_000 });
  const prevSyncAt = (await readIndexedDb(page)).syncMeta?.lastSyncAt ?? 0;
  await page.waitForTimeout(5);
  const btn = page.getByTestId('rail-sync-btn');
  await expect(btn).toBeEnabled({ timeout: 10_000 });
  await btn.click();
  await expect
    .poll(
      async () => {
        const meta = (await readIndexedDb(page)).syncMeta;
        return (meta?.lastSyncAt ?? 0) > prevSyncAt && meta?.hasPendingLocalChanges === false;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  await waitForDesktopSyncDone(page);
}

async function triggerIosSync(page: Page): Promise<void> {
  await page.getByTestId('sidebar-toggle').click();
  const pill = page.getByTestId('sidebar-sync-pill');
  await expect(pill).toBeVisible();
  await expect(pill).not.toHaveAttribute('data-sync-status', 'syncing', { timeout: 15_000 });
  const prevSyncAt = (await readIndexedDb(page)).syncMeta?.lastSyncAt ?? 0;
  await page.waitForTimeout(5);
  const btn = page.getByTestId('sidebar-sync-btn');
  await expect(btn).toBeEnabled({ timeout: 10_000 });
  await btn.click();
  await expect
    .poll(
      async () => {
        const meta = (await readIndexedDb(page)).syncMeta;
        return (meta?.lastSyncAt ?? 0) > prevSyncAt && meta?.hasPendingLocalChanges === false;
      },
      { timeout: 15_000 },
    )
    .toBe(true);
  await expect(pill).toHaveAttribute('data-sync-status', 'synced', { timeout: 15_000 });
  await page
    .locator('aside[aria-label="移动端导航抽屉"]')
    .locator('..')
    .locator('> div')
    .first()
    .click({ position: { x: 350, y: 120 } });
  await expect(page.locator('aside[aria-label="移动端导航抽屉"]')).toBeHidden();
}

function buildSeededV1Snapshot(todayIso: string, now: number): DriveActiveSnapshot {
  const stamp: FieldStamp = { ts: now, deviceId: 'v1-seed-device' };
  const legacyTask: TaskEntity = {
    id: 'v1-task-legacy',
    createdAt: now,
    updatedAt: now,
    deletedAt: null,
    restoredAt: null,
    fieldClock: {
      listId: stamp,
      title: stamp,
      content: stamp,
      status: stamp,
      completedAt: stamp,
      priority: stamp,
      startDate: stamp,
      dueDate: stamp,
      dueTime: stamp,
      isAllDay: stamp,
      timeZone: stamp,
      repeatRule: stamp,
      tags: stamp,
      sortOrder: stamp,
      isPinned: stamp,
    },
    listId: 'inbox',
    title: '历史一期任务',
    content: '来自 V1 快照',
    status: 'active',
    completedAt: null,
    priority: 2,
    startDate: null,
    dueDate: todayIso,
    dueTime: null,
    isAllDay: true,
    timeZone: 'Asia/Shanghai',
    repeatRule: null,
    tags: [],
    subtasks: [],
    sortOrder: 'a0',
    isPinned: false,
  };

  return {
    schemaVersion: 1,
    exportedAt: now,
    lastModifiedByDevice: 'v1-seed-device',
    tasks: [legacyTask],
    lists: [],
    folders: [],
    tags: [],
    settings: {
      id: 'singleton',
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
      restoredAt: null,
      fieldClock: {
        theme: stamp,
        weekStart: stamp,
        defaultListId: stamp,
        showOverdueInToday: stamp,
        enableSwipeGestures: stamp,
        pomodoroWorkMinutes: stamp,
        pomodoroBreakMinutes: stamp,
      },
      theme: 'system',
      weekStart: 1,
      defaultListId: 'inbox',
      showOverdueInToday: true,
      enableSwipeGestures: true,
      pomodoroWorkMinutes: 25,
      pomodoroBreakMinutes: 5,
    },
    pomodoroSessions: [],
    habits: [],
    habitLogs: [],
  };
}

test.describe('V2 views & backward-compatible sync E2E', () => {
  test('exercises Eisenhower drag-drop persistence, Calendar scheduling, Pomodoro session persistence, and Habits check-in/heatmap', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop V2 interactive flow runs on desktop');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    const todayIso = getLocalTodayIso();
    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    // Create unscheduled tasks in Inbox so dueDate stays null, plus an urgent task for today
    await page.getByTestId('smart-list-inbox').click();
    const quickAdd = page.getByTestId('quick-add-input');
    await quickAdd.fill('架构评审 !低');
    await quickAdd.press('Enter');
    await expect(page.locator('[data-testid^="task-row-"]', { hasText: '架构评审' })).toBeVisible();

    await quickAdd.fill('待排期日程');
    await quickAdd.press('Enter');
    await expect(
      page.locator('[data-testid^="task-row-"]', { hasText: '待排期日程' }),
    ).toBeVisible();

    await quickAdd.fill('今日上线 !高 今天');
    await quickAdd.press('Enter');
    const urgentRow = page.locator('[data-testid^="task-row-"]', { hasText: '上线' });
    await expect(urgentRow).toBeVisible();

    const urgentTaskId = (await urgentRow.getAttribute('data-testid'))!.replace('task-row-', '');

    // 1. Eisenhower Matrix: verify Q4 -> Q1 drag and reload persistence
    await page.getByTestId('nav-v2-eisenhower').click();
    await expect(page.getByTestId('v2-eisenhower-view')).toBeVisible();

    const q1Card = page.getByTestId('quadrant-q1');
    const q4Card = page.getByTestId('quadrant-q4');
    await expect(q1Card).toContainText('上线');
    await expect(q4Card).toContainText('架构评审');

    const archTaskInQ4 = q4Card.locator('[data-testid^="quadrant-task-"]', {
      hasText: '架构评审',
    });
    await dragElementToTarget(page, archTaskInQ4, q1Card);

    await expect(
      q1Card.locator('[data-testid^="quadrant-task-"]', { hasText: '架构评审' }),
    ).toBeVisible();
    await expect(
      q4Card.locator('[data-testid^="quadrant-task-"]', { hasText: '架构评审' }),
    ).toHaveCount(0);

    await expect
      .poll(async () => {
        const dump = await readIndexedDb(page);
        const task = dump.tasks.find((t) => t.title === '架构评审');
        return task ? { priority: task.priority, dueDate: task.dueDate } : null;
      })
      .toEqual({ priority: 3, dueDate: todayIso });

    await page.reload();
    await page.getByTestId('nav-v2-eisenhower').click();
    await expect(page.getByTestId('v2-eisenhower-view')).toBeVisible();
    await expect(
      page.getByTestId('quadrant-q1').locator('[data-testid^="quadrant-task-"]', {
        hasText: '架构评审',
      }),
    ).toBeVisible();

    // 2. Calendar: mode switching & drag unscheduled task onto week hour slot + persistence
    await page.getByTestId('nav-v2-calendar').click();
    await expect(page.getByTestId('v2-calendar-view')).toBeVisible();

    await page.getByTestId('calendar-mode-month').click();
    await expect(page.getByTestId(`calendar-day-${todayIso}`)).toBeVisible();

    await page.getByTestId('calendar-mode-day').click();
    await expect(page.getByTestId(`calendar-slot-${todayIso}-9`)).toBeVisible();

    await page.getByTestId('calendar-mode-week').click();
    const unscheduledDrawer = page.getByTestId('calendar-unscheduled');
    const unscheduledItem = unscheduledDrawer.locator('[data-testid^="unscheduled-task-"]', {
      hasText: '待排期日程',
    });
    await expect(unscheduledItem).toBeVisible();

    const targetSlot = page.getByTestId(`calendar-slot-${todayIso}-10`);
    await dragElementToTarget(page, unscheduledItem, targetSlot);

    await expect(
      unscheduledDrawer.locator('[data-testid^="unscheduled-task-"]', { hasText: '待排期日程' }),
    ).toHaveCount(0);

    await expect
      .poll(async () => {
        const dump = await readIndexedDb(page);
        const task = dump.tasks.find((t) => t.title === '待排期日程');
        return task
          ? { dueDate: task.dueDate, dueTime: task.dueTime, isAllDay: task.isAllDay }
          : null;
      })
      .toEqual({ dueDate: todayIso, dueTime: '10:00', isAllDay: false });

    // 3. Pomodoro: bind task, start, wait briefly, complete & verify IndexedDB + stats UI
    await page.getByTestId('nav-v2-pomodoro').click();
    await expect(page.getByTestId('v2-pomodoro-view')).toBeVisible();

    await page.getByTestId('pomodoro-task-select').click();
    await page.getByRole('option', { name: /上线/ }).click();
    await page.getByTestId('pomodoro-note-input').fill('上线前核对');
    await page.getByTestId('pomodoro-start-btn').click();
    await page.waitForTimeout(1100);
    await page.getByTestId('pomodoro-complete-btn').click();

    await expect
      .poll(async () => {
        const dump = await readIndexedDb(page);
        return dump.pomodoroSessions.filter(
          (s) => s.deletedAt === null && s.completed && s.taskId === urgentTaskId,
        ).length;
      })
      .toBe(1);

    await expect(page.getByTestId('pomodoro-today-sessions')).toContainText('1 次');
    const sessionRow = page.getByTestId('pomodoro-session-row').first();
    await expect(sessionRow).toBeVisible();
    await expect(sessionRow).toContainText('上线');
    await expect(sessionRow).toContainText('上线前核对');

    // 4. Habits: create habit, check in, verify streak=1 and heatmap cell updated
    await page.getByTestId('nav-v2-habits').click();
    await expect(page.getByTestId('v2-habits-view')).toBeVisible();

    await page.getByTestId('create-habit-btn').click();
    await page.getByPlaceholder('例如：晨间阅读、每日饮水').fill('早起阅读');
    await page.getByTestId('save-habit-btn').click();

    const habitRow = page.locator('[data-testid^="habit-row-"]', { hasText: '早起阅读' });
    await expect(habitRow).toBeVisible();
    const habitId = (await habitRow.getAttribute('data-testid'))!.replace('habit-row-', '');

    await page.getByTestId(`habit-checkin-${habitId}`).click();
    await expect(page.getByTestId(`habit-streak-${habitId}`)).toContainText('1');

    const heatmap = page.getByTestId('habit-heatmap');
    await expect(heatmap).toBeVisible();
    await expect(heatmap).toContainText('打卡次数 1');
    const todayHeatmapCell = page.getByTestId(`heatmap-cell-${todayIso}`);
    await expect(todayHeatmapCell).not.toHaveAttribute('data-level', '0');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('converges V1 legacy task + offline Desktop Pomodoro + offline iOS Habit across contexts', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Dual-context sync suite runs on desktop');

    const todayIso = getLocalTodayIso();
    const store = new MockDriveStore();
    const folder = store.createFolder('Enaga', 'root');
    store.createFile(
      'state-active.json',
      [folder.id],
      'application/json',
      JSON.stringify(buildSeededV1Snapshot(todayIso, Date.now() - 10_000)),
    );

    const desktopContext = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    const iosContext = await browser.newContext({
      viewport: { width: 393, height: 852 },
      hasTouch: true,
      isMobile: true,
    });

    await attachMockDriveRoutes(desktopContext, store, { deviceTag: 'desktop' });
    await attachMockDriveRoutes(iosContext, store, { deviceTag: 'ios' });

    try {
      const desktopPage = await desktopContext.newPage();
      await desktopPage.goto('/');
      await expect(desktopPage.getByTestId('app-shell')).toBeVisible();
      await waitForDesktopSyncDone(desktopPage);
      await expect(
        desktopPage.locator('[data-testid^="task-row-"]', { hasText: '历史一期任务' }),
      ).toBeVisible();

      const iosPage = await iosContext.newPage();
      await iosPage.goto('/');
      await expect(iosPage.getByTestId('app-shell')).toBeVisible();
      await triggerIosSync(iosPage);
      await expect(
        iosPage.locator('[data-testid^="task-row-"]', { hasText: '历史一期任务' }),
      ).toBeVisible();

      // Put both devices offline and record edits independently
      await desktopContext.setOffline(true);
      await iosContext.setOffline(true);
      const driveRequestsBeforeOffline = store.driveRequestCount;

      // Desktop (offline): bind V1 task and complete a Pomodoro session
      await desktopPage.getByTestId('nav-v2-pomodoro').click();
      await expect(desktopPage.getByTestId('v2-pomodoro-view')).toBeVisible();
      await desktopPage.getByTestId('pomodoro-task-select').click();
      await desktopPage.getByRole('option', { name: '历史一期任务' }).click();
      await desktopPage.getByTestId('pomodoro-note-input').fill('离线番茄专注');
      await desktopPage.getByTestId('pomodoro-start-btn').click();
      await desktopPage.waitForTimeout(1100);
      await desktopPage.getByTestId('pomodoro-complete-btn').click();

      await expect
        .poll(async () => {
          const dump = await readIndexedDb(desktopPage);
          return dump.pomodoroSessions.filter((s) => s.deletedAt === null).length;
        })
        .toBe(1);

      // iOS (offline): create Habit & check in
      await iosPage.getByTestId('mobile-tab-habits').click();
      await expect(iosPage.getByTestId('v2-habits-view')).toBeVisible();
      await iosPage.getByTestId('create-habit-btn').click();
      await iosPage.getByPlaceholder('例如：晨间阅读、每日饮水').fill('晨跑');
      await iosPage.getByTestId('save-habit-btn').click();

      const iosHabitRow = iosPage.locator('[data-testid^="habit-row-"]', { hasText: '晨跑' });
      await expect(iosHabitRow).toBeVisible();
      const iosHabitId = (await iosHabitRow.getAttribute('data-testid'))!.replace('habit-row-', '');
      await iosPage.getByTestId(`habit-checkin-${iosHabitId}`).click();

      await expect
        .poll(async () => {
          const dump = await readIndexedDb(iosPage);
          return {
            habits: dump.habits.filter((h) => h.deletedAt === null).length,
            logs: dump.habitLogs.filter((l) => l.deletedAt === null && l.status === 'done').length,
          };
        })
        .toEqual({ habits: 1, logs: 1 });

      expect(store.driveRequestCount).toBe(driveRequestsBeforeOffline);

      // Restore online and sync both devices until converged
      await desktopContext.setOffline(false);
      await iosContext.setOffline(false);

      await triggerDesktopSync(desktopPage);
      await triggerIosSync(iosPage);
      await triggerDesktopSync(desktopPage);
      await triggerIosSync(iosPage);

      for (const page of [desktopPage, iosPage]) {
        const dump = await readIndexedDb(page);
        const legacy = dump.tasks.find((t) => t.id === 'v1-task-legacy' && t.deletedAt === null);
        expect(legacy?.title).toBe('历史一期任务');

        const activeSessions = dump.pomodoroSessions.filter((s) => s.deletedAt === null);
        expect(activeSessions).toHaveLength(1);
        expect(activeSessions[0]?.taskId).toBe('v1-task-legacy');
        expect(activeSessions[0]?.note).toBe('离线番茄专注');

        const activeHabits = dump.habits.filter((h) => h.deletedAt === null);
        expect(activeHabits).toHaveLength(1);
        expect(activeHabits[0]?.name).toBe('晨跑');

        const activeLogs = dump.habitLogs.filter((l) => l.deletedAt === null);
        expect(activeLogs).toHaveLength(1);
        expect(activeLogs[0]?.date).toBe(todayIso);
        expect(activeLogs[0]?.status).toBe('done');
        expect(dump.syncMeta?.hasPendingLocalChanges).toBe(false);
      }

      // Verify converged UI on Desktop
      await desktopPage.getByTestId('rail-nav-tasks').click();
      await desktopPage.getByTestId('smart-list-today').click();
      await expect(
        desktopPage.locator('[data-testid^="task-row-"]', { hasText: '历史一期任务' }),
      ).toBeVisible();
      await desktopPage.getByTestId('nav-v2-pomodoro').click();
      await expect(desktopPage.getByTestId('pomodoro-today-sessions')).toContainText('1 次');
      await expect(desktopPage.getByTestId('pomodoro-session-row').first()).toContainText(
        '历史一期任务',
      );
      await desktopPage.getByTestId('nav-v2-habits').click();
      const desktopHabitRow = desktopPage.locator('[data-testid^="habit-row-"]', {
        hasText: '晨跑',
      });
      await expect(desktopHabitRow).toBeVisible();
      await expect(desktopHabitRow).toContainText('1');
      await expect(desktopPage.getByTestId(`heatmap-cell-${todayIso}`)).not.toHaveAttribute(
        'data-level',
        '0',
      );

      // Verify converged UI on iOS
      await iosPage.getByTestId('mobile-tab-today').click();
      await expect(
        iosPage.locator('[data-testid^="task-row-"]', { hasText: '历史一期任务' }),
      ).toBeVisible();
      await iosPage.getByTestId('mobile-tab-pomodoro').click();
      await expect(iosPage.getByTestId('pomodoro-today-sessions')).toContainText('1 次');
      await expect(iosPage.getByTestId('pomodoro-session-row').first()).toContainText(
        '历史一期任务',
      );
      await iosPage.getByTestId('mobile-tab-habits').click();
      const convergedIosHabitRow = iosPage.locator('[data-testid^="habit-row-"]', {
        hasText: '晨跑',
      });
      await expect(convergedIosHabitRow).toBeVisible();
      await expect(convergedIosHabitRow).toContainText('1');
    } finally {
      await desktopContext.close();
      await iosContext.close();
    }
  });
});
