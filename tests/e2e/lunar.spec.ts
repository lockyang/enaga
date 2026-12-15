import { expect, test, type Page } from '@playwright/test';
import type { TaskEntity } from '../../src/core/types';

async function readTasksFromIndexedDb(page: Page): Promise<TaskEntity[]> {
  return page.evaluate(
    () =>
      new Promise<TaskEntity[]>((resolve, reject) => {
        const req = indexedDB.open('enaga_db');
        req.onerror = () => reject(req.error ?? new Error('Failed to open IndexedDB'));
        req.onsuccess = () => {
          const db = req.result;
          try {
            const tx = db.transaction(['tasks'], 'readonly');
            const tasksReq = tx.objectStore('tasks').getAll();
            tx.oncomplete = () => {
              db.close();
              resolve((tasksReq.result as TaskEntity[]) ?? []);
            };
            tx.onerror = () => {
              db.close();
              reject(tx.error ?? new Error('IndexedDB read failed'));
            };
          } catch (error) {
            db.close();
            reject(error instanceof Error ? error : new Error(String(error)));
          }
        };
      }),
  );
}

test.describe('Lunar calendar & repeat E2E flows', () => {
  test('Flow 1: Quick Add NLP lunar yearly repeat spawns next lunar year occurrence on completion', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop-only lunar quick-add flow');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();
    await page.getByTestId('smart-list-all').click();

    const quickAddInput = page.getByTestId('quick-add-input');
    await quickAddInput.click();
    await quickAddInput.fill('妈妈生日 每年农历八月十五');

    const chips = page.getByTestId('nlp-chips');
    await expect(chips).toBeVisible();
    await expect(chips).toContainText('每年农历八月十五');

    await quickAddInput.press('Enter');

    const originalRow = page.locator('[data-testid^="task-row-"]', { hasText: '妈妈生日' }).first();
    await expect(originalRow).toBeVisible();
    await expect(originalRow.getByTestId('task-lunar-badge')).toBeVisible();
    await expect(originalRow.getByTestId('task-lunar-badge')).toHaveText('农');

    const originalTestId = await originalRow.getAttribute('data-testid');
    expect(originalTestId).toMatch(/^task-row-.+/);
    const originalTaskId = originalTestId!.replace('task-row-', '');

    await originalRow.click();
    await expect(page.getByTestId('task-detail-panel')).toBeVisible();
    await expect(page.getByTestId('detail-title-input')).toHaveValue('妈妈生日');
    await expect(page.getByTestId('repeat-picker-trigger')).toContainText('每年 农历八月十五');

    const tasksBefore = await readTasksFromIndexedDb(page);
    const originalTask = tasksBefore.find((t) => t.id === originalTaskId);
    expect(originalTask).toBeDefined();
    expect(originalTask!.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    const originalDueDate = originalTask!.dueDate!;

    // Check off the repeating lunar task
    await page.getByTestId(`task-checkbox-${originalTaskId}`).click();
    await expect(page.getByText('已完成「妈妈生日」，已生成下期')).toBeVisible();
    await expect(page.getByTestId(`task-row-${originalTaskId}`)).toHaveCount(0);

    // Verify a brand-new active occurrence is spawned with next year's Mid-Autumn solar dueDate
    const nextRow = page.locator('[data-testid^="task-row-"]', { hasText: '妈妈生日' }).first();
    await expect(nextRow).toBeVisible();
    const nextTestId = await nextRow.getAttribute('data-testid');
    expect(nextTestId).toMatch(/^task-row-.+/);
    expect(nextTestId).not.toBe(originalTestId);
    const nextTaskId = nextTestId!.replace('task-row-', '');

    await expect(nextRow.getByTestId('task-lunar-badge')).toBeVisible();

    await nextRow.click();
    await expect(page.getByTestId('repeat-picker-trigger')).toContainText('每年 农历八月十五');

    await page.getByTestId('due-date-trigger').click();
    await expect(page.getByTestId('due-lunar-equivalent')).toContainText('农历八月十五');
    await page.keyboard.press('Escape');

    const tasksAfter = await readTasksFromIndexedDb(page);
    const nextTask = tasksAfter.find((t) => t.id === nextTaskId);
    expect(nextTask).toBeDefined();
    expect(nextTask!.status).toBe('active');
    expect(nextTask!.dueDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(nextTask!.dueDate).not.toBe(originalDueDate);
    expect(nextTask!.dueDate! > originalDueDate).toBe(true);
    expect(nextTask!.repeatRule).toMatchObject({
      freq: 'YEARLY',
      calendar: 'LUNAR',
      lunarMonth: 8,
      lunarDay: 15,
    });

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Flow 2: Manual lunar date picker & lunar repeat picker update solar dueDate and repeat summary', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop-only lunar picker flow');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();
    await page.getByTestId('smart-list-all').click();

    const quickAddInput = page.getByTestId('quick-add-input');
    await quickAddInput.click();
    await quickAddInput.fill('端午节筹备');
    await quickAddInput.press('Enter');

    const taskRow = page.locator('[data-testid^="task-row-"]', { hasText: '端午节筹备' }).first();
    await expect(taskRow).toBeVisible();
    const taskId = (await taskRow.getAttribute('data-testid'))!.replace('task-row-', '');

    await taskRow.click();
    await expect(page.getByTestId('task-detail-panel')).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`task=${taskId}`));

    // Open DueDatePopover -> switch to 农历 -> pick 五月 初五 -> apply
    await page.getByTestId('due-date-trigger').click();
    await page.getByTestId('due-calendar-lunar').click();
    await expect(page.getByTestId('lunar-date-picker')).toBeVisible();

    const solarPreview = page.getByTestId('lunar-picker-solar-preview');
    const initialSolarPreview = await solarPreview.innerText();
    const currentMonthText = (await page.getByTestId('lunar-month-select').innerText()).trim();
    const currentDayText = (await page.getByTestId('lunar-day-select').innerText()).trim();
    const targetMonth = currentMonthText === '五月' ? '八月' : '五月';
    const targetDay = currentDayText === '初五' ? '十五' : '初五';

    await page.getByTestId('lunar-month-select').click();
    await page.getByRole('option', { name: targetMonth, exact: true }).click();
    await expect(solarPreview).not.toHaveText(initialSolarPreview);
    const afterMonthPreview = await solarPreview.innerText();

    await page.getByTestId('lunar-day-select').click();
    await page.getByRole('option', { name: targetDay, exact: true }).click();
    await expect(solarPreview).not.toHaveText(afterMonthPreview);

    const solarPreviewText = await solarPreview.innerText();
    const solarMatch = solarPreviewText.match(/(\d{4}-\d{2}-\d{2})/);
    expect(solarMatch).not.toBeNull();
    const expectedSolarDueDate = solarMatch![1]!;

    await page.getByTestId('lunar-picker-apply').click();

    await expect(page.getByTestId('due-lunar-equivalent')).toContainText(
      `农历${targetMonth}${targetDay}`,
    );
    await expect(page.getByTestId('due-date-trigger')).not.toHaveText('设置日期');

    await expect
      .poll(async () => {
        const tasks = await readTasksFromIndexedDb(page);
        return tasks.find((t) => t.id === taskId)?.dueDate ?? null;
      })
      .toBe(expectedSolarDueDate);

    // Close DueDatePopover without pressing Escape (which also clears task selection)
    await page.getByTestId('due-date-trigger').click();
    await expect(page.getByTestId('lunar-date-picker')).toBeHidden();

    // Open RepeatPicker -> select 每年 -> switch to 农历 -> change month/day -> verify preview & summary
    const repeatTrigger = page.getByTestId('repeat-picker-trigger');
    await repeatTrigger.click();
    await page.getByRole('button', { name: '每年', exact: true }).click();
    await page.getByTestId('repeat-calendar-lunar').click();

    const repeatPreview = page.getByTestId('repeat-lunar-preview');
    await expect(repeatPreview).toBeVisible();
    const initialPreviewText = await repeatPreview.innerText();
    expect(initialPreviewText).toMatch(/下次公历：\d{4}-\d{2}-\d{2}/);

    await page.getByTestId('repeat-lunar-month-select').click();
    await page.getByRole('option', { name: '腊月', exact: true }).click();

    await page.getByTestId('repeat-lunar-day-select').click();
    await page.getByRole('option', { name: '二十', exact: true }).click();

    await expect(repeatPreview).not.toHaveText(initialPreviewText);
    await expect(repeatPreview).toContainText(/下次公历：\d{4}-\d{2}-\d{2}/);
    await expect(repeatTrigger).toContainText('每年 农历腊月二十');
    await expect(taskRow.getByTestId('task-lunar-badge')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('Flow 3: Calendar month lunar labels respect Settings show-lunar toggle', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop-only calendar & settings toggle flow');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    // Navigate to Calendar month view and verify lunar labels render
    await page.getByTestId('nav-v2-calendar').click();
    await expect(page.getByTestId('v2-calendar-view')).toBeVisible();
    await page.getByTestId('calendar-mode-month').click();

    const calendarLunarLabels = page.locator('[data-testid^="calendar-lunar-"]');
    await expect(calendarLunarLabels.first()).toBeVisible();
    const initialCount = await calendarLunarLabels.count();
    expect(initialCount).toBeGreaterThanOrEqual(28);

    // Open Settings and toggle show-lunar off
    await page.getByTestId('rail-settings-btn').click();
    const settingsModal = page.getByTestId('settings-modal');
    await expect(settingsModal).toBeVisible();
    await page.getByTestId('settings-tab-appearance').click();

    const lunarToggle = page.getByTestId('settings-show-lunar');
    await expect(lunarToggle).toBeVisible();
    await expect(lunarToggle).toHaveAttribute('aria-checked', 'true');
    await lunarToggle.click();
    await expect(lunarToggle).toHaveAttribute('aria-checked', 'false');

    await page.getByRole('button', { name: '关闭设置' }).click();
    await expect(settingsModal).toBeHidden();

    // Verify lunar labels are hidden on Calendar month view
    await expect(calendarLunarLabels).toHaveCount(0);

    // Toggle show-lunar back on and verify labels reappear
    await page.getByTestId('rail-settings-btn').click();
    await expect(settingsModal).toBeVisible();
    await expect(lunarToggle).toHaveAttribute('aria-checked', 'false');
    await lunarToggle.click();
    await expect(lunarToggle).toHaveAttribute('aria-checked', 'true');

    await page.getByRole('button', { name: '关闭设置' }).click();
    await expect(settingsModal).toBeHidden();

    await expect(calendarLunarLabels.first()).toBeVisible();
    expect(await calendarLunarLabels.count()).toBe(initialCount);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
