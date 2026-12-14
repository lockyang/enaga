import { expect, test } from '@playwright/test';

test.describe('Clipboard schedule detection & xx.xx NLP', () => {
  test('handles ?clip= shortcut URL on desktop, creates xx.xx timed task, and supports edit draft + settings toggle', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop clipboard suite runs on desktop');

    await page.goto(`/tasks/today?clip=${encodeURIComponent('明天 15.30 牙医复诊 #健康')}`);

    await expect(page).toHaveURL(/\/tasks\/today$/);
    const banner = page.getByTestId('clipboard-schedule-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('牙医复诊');
    await expect(banner).toContainText('15:30');
    await expect(banner).toContainText('#健康');

    await page.getByTestId('clipboard-banner-create').click();
    await expect(banner).toBeHidden();
    await expect(page.getByTestId('toast-host')).toContainText('牙医复诊');

    await page.getByTestId('smart-list-next7').click();
    const createdRow = page.locator('[data-testid^="task-row-"]', { hasText: '牙医复诊' });
    await expect(createdRow).toBeVisible();
    await expect(createdRow).toContainText('15:30');

    // Verify edit flow transfers normalized text into QuickAddBar
    await page.goto(`/tasks/today?clip=${encodeURIComponent('下午4.20 同步进度')}`);
    await expect(page).toHaveURL(/\/tasks\/today$/);
    await expect(banner).toBeVisible();
    await page.getByTestId('clipboard-banner-edit').click();
    await expect(banner).toBeHidden();
    await expect(page.getByTestId('quick-add-input')).toHaveValue('下午4.20 同步进度');
    await expect(page.getByTestId('desktop-clipboard-btn')).toBeVisible();

    // Verify Settings toggle and Shortcuts copy template button
    await page.getByTestId('rail-settings-btn').click();
    await expect(page.getByTestId('settings-enable-clipboard')).toBeVisible();
    await expect(page.getByTestId('copy-shortcut-url-btn')).toBeVisible();
  });

  test('handles ?clip= shortcut URL on iOS viewport without overflow and opens QuickAddSheet on edit', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'ios', 'iOS clipboard suite runs on ios');

    await page.goto(`/tasks/today?clip=${encodeURIComponent('明天 9.30 体检')}`);
    await expect(page).toHaveURL(/\/tasks\/today$/);

    const banner = page.getByTestId('clipboard-schedule-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('体检');
    await expect(banner).toContainText('09:30');
    await expect(page.getByTestId('mobile-clipboard-btn')).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    await page.getByTestId('clipboard-banner-edit').click();
    await expect(banner).toBeHidden();
    await expect(page.getByTestId('quick-add-sheet')).toBeVisible();
    await expect(page.getByTestId('mobile-quick-add-input')).toHaveValue('明天 9.30 体检');
  });

  test('supports weekly multi-slot batch scheduling, configurable PM threshold, +am toggle, and batch undo', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop weekly batch test runs on desktop');

    await page.goto('/tasks/all');
    const quickAdd = page.getByTestId('quick-add-input');
    await quickAdd.fill('钢琴课 周一 3. 周二6.30 周四4.30 周日7.30');

    const batchPreview = page.getByTestId('quick-add-batch-preview');
    await expect(batchPreview).toBeVisible();
    await expect(batchPreview).toContainText('单排一周 · 4 条');
    await expect(batchPreview).toContainText('15:00');
    await expect(batchPreview).toContainText('18:30');
    await expect(batchPreview).toContainText('16:30');
    await expect(batchPreview).toContainText('19:30');

    // Toggle to AM via button, then back to auto
    await page.getByTestId('batch-meridiem-am').click();
    await expect(batchPreview).toContainText('03:00');
    await expect(batchPreview).toContainText('06:30');
    await page.getByTestId('batch-meridiem-auto').click();
    await expect(batchPreview).toContainText('15:00');

    await page.getByTestId('quick-add-submit').click();
    await expect(page.getByTestId('toast-host')).toContainText('已创建 4 条「钢琴课」');
    const pianoRows = page.locator('[data-testid^="task-row-"]', { hasText: '钢琴课' });
    await expect(pianoRows).toHaveCount(4);

    // Undo deletes all 4 created tasks
    await page.getByTestId('toast-host').getByRole('button', { name: '撤销' }).click();
    await expect(pianoRows).toHaveCount(0);

    // Change PM threshold in Settings and verify persistence
    await page.getByTestId('rail-settings-btn').click();
    await page.getByTestId('settings-pm-threshold').click();
    await page.getByTestId('settings-pm-threshold-0').click();
    await page.keyboard.press('Escape');

    await quickAdd.fill('晨课 周一 3. 周二6.30');
    await expect(batchPreview).toContainText('03:00');
    await expect(batchPreview).toContainText('06:30');
    await quickAdd.fill('');

    // Untitled clipboard weekly batch prompts for title and creates 4 tasks
    await page.goto(
      `/tasks/all?clip=${encodeURIComponent('周一 3. 周二6.30 周四4.30 周日7.30 +pm')}`,
    );
    const banner = page.getByTestId('clipboard-schedule-banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('15:00');
    await expect(banner).toContainText('19:30');
    await banner.getByTestId('batch-title-input').fill('私教课');
    await banner.getByTestId('clipboard-banner-create').click();
    await expect(banner).toBeHidden();
    await expect(page.locator('[data-testid^="task-row-"]', { hasText: '私教课' })).toHaveCount(4);
  });
});
