import { expect, test } from '@playwright/test';

async function getTomorrowAndDayAfterIso(
  page: import('@playwright/test').Page,
): Promise<{ tomorrowIso: string; dayAfterLabel: string }> {
  return page.evaluate(() => {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const dayAfter = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
    const pad = (n: number) => String(n).padStart(2, '0');
    const tomorrowIso = `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`;
    const dayAfterLabel = `${dayAfter.getMonth() + 1}月${dayAfter.getDate()}日`;
    return { tomorrowIso, dayAfterLabel };
  });
}

test.describe('Desktop three-pane flow & keyboard shortcuts', () => {
  test('folder/list creation, Q quick-add NLP chip dismiss, Cmd/Ctrl+K search, and Space repeat completion', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop-only three-pane & keyboard flow');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();
    await expect(page.getByTestId('sidebar-content')).toBeVisible();

    const { tomorrowIso, dayAfterLabel } = await getTomorrowAndDayAfterIso(page);

    // 1. Create folder via sidebar
    await page.getByTestId('create-folder-btn').click();
    const folderDialog = page.getByRole('dialog', { name: '新建文件夹' });
    await expect(folderDialog).toBeVisible();
    await folderDialog.getByPlaceholder('例如：工作、个人成长').fill('工作区');
    await folderDialog.getByRole('button', { name: '创建' }).click();
    await expect(folderDialog).toBeHidden();
    await expect(page.getByTestId('sidebar-content')).toContainText('工作区');

    // 2. Create custom list inside that folder via sidebar
    await page.getByTestId('create-list-btn').click();
    const listDialog = page.getByRole('dialog', { name: '新建清单' });
    await expect(listDialog).toBeVisible();
    await listDialog.getByPlaceholder('例如：工作项目、购物清单').fill('项目冲刺');
    await listDialog.getByLabel('所属文件夹').click();
    await page.getByRole('option', { name: '工作区' }).click();
    await listDialog.getByRole('button', { name: '创建' }).click();
    await expect(listDialog).toBeHidden();

    await expect(page.locator('main header h1')).toHaveText('项目冲刺');
    await expect(page.getByTestId('tabular-counter')).toHaveText('0');
    await expect(
      page.locator('[data-testid^="custom-list-"]', { hasText: '项目冲刺' }),
    ).toBeVisible();

    // 3. Press Q outside inputs to focus Quick Add, enter NLP text, dismiss #工作 chip, submit
    await page.locator('main header h1').click();
    await page.keyboard.press('q');
    const quickAddInput = page.getByTestId('quick-add-input');
    await expect(quickAddInput).toBeFocused();

    await quickAddInput.fill('明天 15:00 提交季度报告 #工作 !高 每天');

    const chips = page.getByTestId('nlp-chips');
    await expect(chips).toBeVisible();
    await expect(chips).toContainText(tomorrowIso);
    await expect(chips).toContainText('15:00');
    await expect(chips).toContainText('#工作');
    await expect(chips).toContainText('高优先级');
    await expect(chips).toContainText('每天');

    // Dismiss #工作 chip so literal "#工作" remains in the task title
    await page.getByRole('button', { name: '取消识别 #工作' }).click();
    await expect(chips).not.toContainText('#工作');
    await expect(chips).toContainText('高优先级');
    await expect(chips).toContainText('每天');
    await expect(chips).toContainText('15:00');

    await quickAddInput.focus();
    await page.keyboard.press('Enter');

    const createdRow = page
      .locator('[data-testid^="task-row-"]', { hasText: '提交季度报告 #工作' })
      .first();
    await expect(createdRow).toBeVisible();
    await expect(createdRow).toContainText('明天 15:00');
    await expect(page.getByTestId('tabular-counter')).toHaveText('1');

    const originalTestId = await createdRow.getAttribute('data-testid');
    expect(originalTestId).toMatch(/^task-row-.+/);
    const originalTaskId = originalTestId!.replace('task-row-', '');

    // 4. Press Control+K (or Meta+K) to open search modal, search, click result -> opens detail panel
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
    const searchModal = page.getByTestId('search-modal');
    await expect(searchModal).toBeVisible();

    const searchInput = page.getByTestId('search-input');
    await searchInput.fill('季度报告');
    const resultBtn = page.getByTestId(`search-result-${originalTaskId}`);
    await expect(resultBtn).toBeVisible();
    await expect(resultBtn).toContainText('提交季度报告 #工作');
    await resultBtn.click();

    await expect(searchModal).toBeHidden();
    const detailPanel = page.getByTestId('task-detail-panel');
    await expect(detailPanel).toBeVisible();
    await expect(page.getByTestId('detail-title-input')).toHaveValue('提交季度报告 #工作');

    // 5. Click outside inputs/buttons so keyboard Space triggers completion on selected task
    await page.locator('main header h1').click();
    await page.keyboard.press('Space');

    await expect(page.getByText('已完成「提交季度报告 #工作」，已生成下期')).toBeVisible();
    await expect(page.getByTestId(`task-row-${originalTaskId}`)).toHaveCount(0);

    // Verify a brand-new repeating occurrence for the next day was spawned in the active list
    const nextRow = page
      .locator('[data-testid^="task-row-"]', { hasText: '提交季度报告 #工作' })
      .first();
    await expect(nextRow).toBeVisible();
    const nextTestId = await nextRow.getAttribute('data-testid');
    expect(nextTestId).toMatch(/^task-row-.+/);
    expect(nextTestId).not.toBe(originalTestId);
    await expect(nextRow).toContainText(`${dayAfterLabel} 15:00`);
    await expect(page.getByTestId('tabular-counter')).toHaveText('1');

    // Switch to "全部" and verify active occurrence exists, then "已完成" shows completed original
    await page.getByTestId('smart-list-all').click();
    await expect(page.getByTestId(nextTestId!)).toBeVisible();

    await page.getByTestId('smart-list-completed').click();
    await expect(page.getByTestId(`task-row-${originalTaskId}`)).toBeVisible();
    await expect(page.getByTestId('smart-list-count-completed')).toHaveText('1');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
