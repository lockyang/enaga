import { expect, test, type Page } from '@playwright/test';
import type { SyncMetaEntity, TagEntity, TaskEntity } from '../../src/core/types';
import { attachMockDriveRoutes, MockDriveStore } from './mockDriveServer';

interface IndexedDbDump {
  tasks: TaskEntity[];
  tags: TagEntity[];
  syncMeta: SyncMetaEntity | null;
}

async function readIndexedDb(page: Page): Promise<IndexedDbDump> {
  return page.evaluate(
    () =>
      new Promise<IndexedDbDump>((resolve, reject) => {
        const req = indexedDB.open('enaga_db');
        req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
        req.onsuccess = () => {
          const db = req.result;
          try {
            const tx = db.transaction(['tasks', 'tags', 'syncMeta'], 'readonly');
            const tasksReq = tx.objectStore('tasks').getAll();
            const tagsReq = tx.objectStore('tags').getAll();
            const metaReq = tx.objectStore('syncMeta').get('primary');
            tx.oncomplete = () => {
              db.close();
              resolve({
                tasks: (tasksReq.result as TaskEntity[]) ?? [],
                tags: (tagsReq.result as TagEntity[]) ?? [],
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

function getLocalTomorrowIso(): string {
  const date = new Date();
  date.setDate(date.getDate() + 1);
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function getLocalTodayIso(): string {
  const date = new Date();
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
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
  await page.getByTestId('smart-list-today').click();
}

function buildRemoteTaskZ(todayIso: string, now: number): TaskEntity {
  const stamp = { ts: now + 500, deviceId: 'remote-other-device' };
  return {
    id: 'remote-task-z',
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
    title: '远端并发任务 Z',
    content: '由另一台设备写入',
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
    sortOrder: 'aZ',
    isPinned: false,
  };
}

test.describe('Offline sync & optimistic lock E2E', () => {
  test('dual-context Desktop + iOS offline concurrent edits converge identically on reconnect', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Dual-context suite runs in desktop project');
    const store = new MockDriveStore();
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

      // 1. Desktop creates Task X and syncs to Mock Drive
      const quickAdd = desktopPage.getByTestId('quick-add-input');
      await quickAdd.fill('准备周报');
      await quickAdd.press('Enter');
      await expect(
        desktopPage.locator('[data-testid^="task-row-"]', { hasText: '准备周报' }),
      ).toBeVisible();
      await triggerDesktopSync(desktopPage);

      await expect
        .poll(() => store.getActiveSnapshot()?.tasks.some((t) => t.title === '准备周报') ?? false)
        .toBe(true);

      // 2. iOS loads and pulls Task X into local IndexedDB
      const iosPage = await iosContext.newPage();
      await iosPage.goto('/');
      await expect(iosPage.getByTestId('app-shell')).toBeVisible();
      await triggerIosSync(iosPage);
      await expect(
        iosPage.locator('[data-testid^="task-row-"]', { hasText: '准备周报' }),
      ).toBeVisible();

      // 3. Put both contexts offline
      await desktopContext.setOffline(true);
      await iosContext.setOffline(true);
      const driveRequestsBeforeOffline = store.driveRequestCount;

      // 4. Desktop (offline): open Task X detail, add a subtask, mark Task X completed
      await desktopPage.locator('[data-testid^="task-row-"]', { hasText: '准备周报' }).click();
      await expect(desktopPage.getByTestId('task-detail-panel')).toBeVisible();

      const addSubtaskInput = desktopPage.getByPlaceholder('添加子任务...');
      await addSubtaskInput.fill('整理 Q4 数据');
      await addSubtaskInput.press('Enter');
      await expect(
        desktopPage.locator('section[aria-label="子任务"] input[value="整理 Q4 数据"]'),
      ).toBeVisible();

      await desktopPage.getByTestId('detail-checkbox').click();
      await expect
        .poll(async () => {
          const dump = await readIndexedDb(desktopPage);
          const task = dump.tasks.find((t) => t.title === '准备周报');
          return task ? { status: task.status, subtasks: task.subtasks.length } : null;
        })
        .toEqual({ status: 'completed', subtasks: 1 });

      // 5. iPhone (offline): open Task X detail, edit note & priority=3, then create Task Y via FAB
      await iosPage.locator('[data-testid^="task-row-"]', { hasText: '准备周报' }).click();
      await expect(iosPage.getByTestId('task-detail-sheet')).toBeVisible();

      const contentInput = iosPage.getByTestId('detail-content-input');
      await contentInput.fill('补充 Q4 指标');
      await contentInput.blur();
      await iosPage.getByTestId('detail-priority-select').click();
      await iosPage.getByRole('option', { name: '高优先级' }).click();

      await expect
        .poll(async () => {
          const dump = await readIndexedDb(iosPage);
          const task = dump.tasks.find((t) => t.title === '准备周报');
          return task ? { content: task.content, priority: task.priority } : null;
        })
        .toEqual({ content: '补充 Q4 指标', priority: 3 });

      await iosPage.keyboard.press('Escape');
      await expect(iosPage.getByTestId('task-detail-sheet')).toBeHidden();

      await iosPage.getByTestId('mobile-fab').click();
      await expect(iosPage.getByTestId('quick-add-sheet')).toBeVisible();
      await iosPage.getByTestId('mobile-quick-add-input').fill('明天 审阅合同 #工作 每天');
      await iosPage.getByTestId('mobile-quick-add-submit').click();
      await expect(iosPage.getByTestId('quick-add-sheet')).toBeHidden();

      await expect
        .poll(async () => {
          const dump = await readIndexedDb(iosPage);
          return dump.tasks.some((t) => t.title === '审阅合同');
        })
        .toBe(true);

      // Verify zero Drive requests leaked while contexts were offline
      expect(store.driveRequestCount).toBe(driveRequestsBeforeOffline);

      // 6. Reconnect both devices and run convergence sync passes
      await desktopContext.setOffline(false);
      await iosContext.setOffline(false);

      await triggerDesktopSync(desktopPage);
      await triggerIosSync(iosPage);
      await triggerDesktopSync(desktopPage);
      await triggerIosSync(iosPage);

      // 7. Assert identical convergence in BOTH Desktop & iOS IndexedDB
      const tomorrowIso = getLocalTomorrowIso();
      for (const page of [desktopPage, iosPage]) {
        const dump = await readIndexedDb(page);
        const taskX = dump.tasks.find((t) => t.title === '准备周报' && t.deletedAt === null);
        expect(taskX).toBeDefined();
        expect(taskX?.status).toBe('completed');
        expect(taskX?.content).toBe('补充 Q4 指标');
        expect(taskX?.priority).toBe(3);
        const activeSubtasks = (taskX?.subtasks ?? []).filter((s) => s.deletedAt === null);
        expect(activeSubtasks.map((s) => s.title)).toEqual(['整理 Q4 数据']);

        const taskY = dump.tasks.find((t) => t.title === '审阅合同' && t.deletedAt === null);
        expect(taskY).toBeDefined();
        expect(taskY?.status).toBe('active');
        expect(taskY?.dueDate).toBe(tomorrowIso);
        expect(taskY?.repeatRule?.freq).toBe('DAILY');
        const workTag = dump.tags.find((tag) => tag.name === '工作' && tag.deletedAt === null);
        expect(workTag).toBeDefined();
        expect(taskY?.tags).toContain(workTag!.id);
        expect(dump.syncMeta?.hasPendingLocalChanges).toBe(false);
      }

      // 8. Verify converged UI on both Desktop and iOS
      await desktopPage.getByTestId('smart-list-completed').click();
      const desktopTaskXRow = desktopPage.locator('[data-testid^="task-row-"]', {
        hasText: '准备周报',
      });
      await expect(desktopTaskXRow).toBeVisible();
      await expect(desktopTaskXRow).toContainText('0/1');
      await desktopTaskXRow.click();
      await expect(desktopPage.getByTestId('detail-content-input')).toHaveValue('补充 Q4 指标');
      await expect(desktopPage.getByTestId('detail-priority-select')).toContainText('高优先级');

      await desktopPage.getByTestId('smart-list-all').click();
      await expect(
        desktopPage.locator('[data-testid^="task-row-"]', { hasText: '审阅合同' }),
      ).toBeVisible();

      await iosPage.getByTestId('sidebar-toggle').click();
      await iosPage.getByTestId('smart-list-completed').click();
      const iosTaskXRow = iosPage.locator('[data-testid^="task-row-"]', { hasText: '准备周报' });
      await expect(iosTaskXRow).toBeVisible();
      await expect(iosTaskXRow).toContainText('0/1');

      await iosPage.getByTestId('sidebar-toggle').click();
      await iosPage.getByTestId('smart-list-all').click();
      await expect(
        iosPage.locator('[data-testid^="task-row-"]', { hasText: '审阅合同' }),
      ).toBeVisible();
    } finally {
      await desktopContext.close();
      await iosContext.close();
    }
  });

  test('handles 401 silent token refresh and 412 optimistic lock retry without data loss', async ({
    browser,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Dual-context suite runs in desktop project');
    const store = new MockDriveStore();
    const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    });
    await attachMockDriveRoutes(context, store, { deviceTag: 'desktop' });

    try {
      const page = await context.newPage();
      await page.goto('/');
      await expect(page.getByTestId('app-shell')).toBeVisible();
      await waitForDesktopSyncDone(page);

      // Baseline task & sync so state-active.json exists on Drive
      const quickAdd = page.getByTestId('quick-add-input');
      await quickAdd.fill('基准同步任务');
      await quickAdd.press('Enter');
      await triggerDesktopSync(page);

      const refreshCallsBefore401 = store.refreshCalls;

      // Part 1: 401 silent refresh + retry
      store.failNextDriveRequestWith401 = true;
      await quickAdd.fill('触发401重试任务');
      await quickAdd.press('Enter');
      await expect(
        page.locator('[data-testid^="task-row-"]', { hasText: '触发401重试任务' }),
      ).toBeVisible();

      await triggerDesktopSync(page);

      expect(store.failNextDriveRequestWith401).toBe(false);
      expect(store.refreshCalls).toBeGreaterThanOrEqual(Math.max(1, refreshCallsBefore401 + 1));
      const snapAfter401 = store.getActiveSnapshot();
      expect(snapAfter401?.tasks.some((t) => t.title === '触发401重试任务')).toBe(true);

      // Part 2: 412 revision mismatch preempted right before PATCH -> re-pull merge -> push
      const todayIso = getLocalTodayIso();
      store.preemptBeforeNextPatch((snapshot) => {
        const remoteTaskZ = buildRemoteTaskZ(todayIso, Date.now());
        return {
          ...snapshot,
          tasks: [...snapshot.tasks, remoteTaskZ],
        };
      });

      await page.locator('[data-testid^="task-row-"]', { hasText: '触发401重试任务' }).click();
      await expect(page.getByTestId('task-detail-panel')).toBeVisible();
      const contentInput = page.getByTestId('detail-content-input');
      await contentInput.fill('本地并发修改备注');
      await contentInput.blur();

      await expect
        .poll(async () => {
          const dump = await readIndexedDb(page);
          return dump.tasks.find((t) => t.title === '触发401重试任务')?.content ?? '';
        })
        .toBe('本地并发修改备注');

      await triggerDesktopSync(page);

      expect(store.conflict412Count).toBe(1);
      const snapAfter412 = store.getActiveSnapshot();
      expect(snapAfter412?.tasks.some((t) => t.title === '远端并发任务 Z')).toBe(true);
      const editedTaskInStore = snapAfter412?.tasks.find((t) => t.title === '触发401重试任务');
      expect(editedTaskInStore?.content).toBe('本地并发修改备注');

      // Assert both tasks exist in UI
      await expect(
        page.locator('[data-testid^="task-row-"]', { hasText: '远端并发任务 Z' }),
      ).toBeVisible();
      await expect(
        page.locator('[data-testid^="task-row-"]', { hasText: '触发401重试任务' }),
      ).toBeVisible();
    } finally {
      await context.close();
    }
  });
});
