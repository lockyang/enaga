import { expect, test, type Page } from '@playwright/test';

interface StoredTaskSummary {
  id: string;
  title: string;
  status: string;
  deletedAt: number | null;
}

async function createTaskInUi(page: Page, isMobile: boolean, title: string): Promise<void> {
  if (isMobile) {
    await page.getByTestId('mobile-fab').click();
    const mobileInput = page.getByTestId('mobile-quick-add-input');
    await expect(mobileInput).toBeVisible();
    await mobileInput.fill(title);
    await page.getByTestId('mobile-quick-add-submit').click();
    return;
  }

  const desktopInput = page.getByTestId('quick-add-input');
  await expect(desktopInput).toBeVisible();
  await desktopInput.fill(title);
  await desktopInput.press('Enter');
}

async function readTasksFromIndexedDb(page: Page): Promise<StoredTaskSummary[]> {
  return page.evaluate(
    () =>
      new Promise<StoredTaskSummary[]>((resolve, reject) => {
        const request = indexedDB.open('enaga_db');
        request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
        request.onsuccess = () => {
          const db = request.result;
          if (!db.objectStoreNames.contains('tasks')) {
            db.close();
            resolve([]);
            return;
          }
          const tx = db.transaction('tasks', 'readonly');
          const store = tx.objectStore('tasks');
          const getAll = store.getAll();
          getAll.onerror = () => {
            db.close();
            reject(getAll.error ?? new Error('Failed to read tasks store'));
          };
          getAll.onsuccess = () => {
            const rows = (getAll.result as StoredTaskSummary[]).map((t) => ({
              id: t.id,
              title: t.title,
              status: t.status,
              deletedAt: t.deletedAt,
            }));
            db.close();
            resolve(rows);
          };
        };
      }),
  );
}

test.describe('PWA manifest, Service Worker & offline IndexedDB persistence', () => {
  test('serves valid webmanifest and registers Service Worker', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 10_000 });

    const manifestLink = page.locator('head link[rel="manifest"]').first();
    await expect(manifestLink).toHaveAttribute('href', '/manifest.webmanifest');

    const manifestRes = await page.request.get('/manifest.webmanifest');
    expect(manifestRes.ok()).toBe(true);
    const manifest = (await manifestRes.json()) as {
      name?: string;
      short_name?: string;
      display?: string;
      theme_color?: string;
      icons?: Array<{ src: string; sizes: string; type?: string }>;
    };

    expect(manifest.name).toBe('Enaga');
    expect(manifest.display).toBe('standalone');
    expect(manifest.theme_color).toBe('#3f74b8');
    const iconSizes = (manifest.icons ?? []).map((icon) => icon.sizes);
    expect(iconSizes).toContain('192x192');
    expect(iconSizes).toContain('512x512');

    const icon192Res = await page.request.get('/icons/icon-192.png');
    const icon512Res = await page.request.get('/icons/icon-512.png');
    expect(icon192Res.ok()).toBe(true);
    expect(icon512Res.ok()).toBe(true);

    const swState = await page.evaluate(async () => {
      if (!('serviceWorker' in navigator)) {
        return { supported: false, count: 0, scope: '' };
      }
      const reg = await navigator.serviceWorker.ready;
      const regs = await navigator.serviceWorker.getRegistrations();
      return {
        supported: true,
        count: regs.length,
        scope: reg.scope,
        activeScript: reg.active?.scriptURL ?? '',
      };
    });

    expect(swState.supported).toBe(true);
    expect(swState.count).toBeGreaterThanOrEqual(1);
    expect(swState.scope).toContain('http://127.0.0.1:4173/');

    expect(pageErrors).toEqual([]);
  });

  test('creates and completes tasks offline in IndexedDB and persists after reload', async ({
    page,
    context,
  }, testInfo) => {
    const isMobile = testInfo.project.name === 'ios';
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 10_000 });

    // Ensure Service Worker registration settles before toggling offline
    await page.evaluate(async () => {
      if ('serviceWorker' in navigator) {
        await navigator.serviceWorker.ready;
      }
    });

    // 1. Create a task while online
    await createTaskInUi(page, isMobile, '在线基准任务');
    const onlineRow = page.locator('[data-testid^="task-row-"]', { hasText: '在线基准任务' });
    await expect(onlineRow).toBeVisible();

    // 2. Go offline
    await context.setOffline(true);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(false);

    // 3. Create two tasks offline and complete one of them
    await createTaskInUi(page, isMobile, '离线保留任务');
    const offlineKeepRow = page.locator('[data-testid^="task-row-"]', {
      hasText: '离线保留任务',
    });
    await expect(offlineKeepRow).toBeVisible();

    await createTaskInUi(page, isMobile, '离线完成任务');
    const offlineDoneRow = page.locator('[data-testid^="task-row-"]', {
      hasText: '离线完成任务',
    });
    await expect(offlineDoneRow).toBeVisible();

    const doneTestId = await offlineDoneRow.getAttribute('data-testid');
    expect(doneTestId).toMatch(/^task-row-.+/);
    const doneTaskId = doneTestId!.replace('task-row-', '');

    await page.getByTestId(`task-checkbox-${doneTaskId}`).click();
    await expect(page.getByText('已完成「离线完成任务」')).toBeVisible();
    await expect(page.getByTestId(`task-row-${doneTaskId}`)).toHaveCount(0);

    // Verify IndexedDB state immediately while still offline
    const offlineTasks = await readTasksFromIndexedDb(page);
    expect(offlineTasks.find((t) => t.title === '在线基准任务')?.status).toBe('active');
    expect(offlineTasks.find((t) => t.title === '离线保留任务')?.status).toBe('active');
    expect(offlineTasks.find((t) => t.id === doneTaskId)?.status).toBe('completed');

    // 4. Restore network and reload page; verify offline tasks persisted in IndexedDB & UI
    await context.setOffline(false);
    await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);

    await page.reload();
    await expect(page.getByTestId('app-shell')).toBeVisible({ timeout: 10_000 });

    await expect(
      page.locator('[data-testid^="task-row-"]', { hasText: '在线基准任务' }),
    ).toBeVisible();
    await expect(
      page.locator('[data-testid^="task-row-"]', { hasText: '离线保留任务' }),
    ).toBeVisible();
    await expect(page.getByTestId(`task-row-${doneTaskId}`)).toHaveCount(0);

    const reloadedTasks = await readTasksFromIndexedDb(page);
    expect(reloadedTasks.find((t) => t.title === '在线基准任务')?.status).toBe('active');
    expect(reloadedTasks.find((t) => t.title === '离线保留任务')?.status).toBe('active');
    expect(reloadedTasks.find((t) => t.id === doneTaskId)?.status).toBe('completed');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
