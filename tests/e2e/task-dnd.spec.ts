import { expect, test, type Locator, type Page } from '@playwright/test';

async function getTomorrowAndDayAfterIso(
  page: Page,
): Promise<{ tomorrowIso: string; dayAfterIso: string }> {
  return page.evaluate(() => {
    const now = new Date();
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const dayAfter = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2);
    const pad = (n: number) => String(n).padStart(2, '0');
    return {
      tomorrowIso: `${tomorrow.getFullYear()}-${pad(tomorrow.getMonth() + 1)}-${pad(tomorrow.getDate())}`,
      dayAfterIso: `${dayAfter.getFullYear()}-${pad(dayAfter.getMonth() + 1)}-${pad(dayAfter.getDate())}`,
    };
  });
}

async function addTaskViaQuickAdd(page: Page, text: string): Promise<void> {
  const quickAdd = page.getByTestId('quick-add-input');
  await quickAdd.fill(text);
  await quickAdd.press('Enter');
}

async function dragRowHandleToTarget(
  page: Page,
  sourceRow: Locator,
  target: Locator,
  onMidDrag?: () => Promise<void>,
): Promise<void> {
  await sourceRow.scrollIntoViewIfNeeded();
  await sourceRow.hover();

  const handle = sourceRow.getByRole('button', { name: '拖拽排序' });
  await expect(handle).toBeVisible();

  await target.scrollIntoViewIfNeeded();
  const handleBox = await handle.boundingBox();
  const targetBox = await target.boundingBox();
  expect(handleBox).not.toBeNull();
  expect(targetBox).not.toBeNull();

  const startX = handleBox!.x + handleBox!.width / 2;
  const startY = handleBox!.y + handleBox!.height / 2;
  const endX = targetBox!.x + targetBox!.width / 2;
  const endY = targetBox!.y + targetBox!.height / 2;

  await page.mouse.move(startX, startY);
  await page.mouse.down();
  await page.mouse.move(startX, startY + 8, { steps: 3 });
  await page.mouse.move(endX, endY, { steps: 14 });

  if (onMidDrag) {
    await onMidDrag();
  }

  await page.mouse.up();
}

test.describe('Task list drag-and-drop in grouped views', () => {
  test('reorders within a day group and moves across day groups in next7 with persistence', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop-only drag handle sorting');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    const { tomorrowIso, dayAfterIso } = await getTomorrowAndDayAfterIso(page);

    await page.getByTestId('smart-list-next7').click();
    await expect(page.locator('main header h1')).toHaveText('最近 7 天');

    await addTaskViaQuickAdd(page, '明天 任务甲');
    await addTaskViaQuickAdd(page, '明天 任务乙');
    await addTaskViaQuickAdd(page, '明天 任务丙');
    await addTaskViaQuickAdd(page, '后天 任务丁');

    const tomorrowGroup = page.getByTestId(`task-group-day-${tomorrowIso}`);
    const dayAfterGroup = page.getByTestId(`task-group-day-${dayAfterIso}`);

    await expect(tomorrowGroup.locator('[data-testid^="task-row-"]')).toHaveCount(3);
    await expect(dayAfterGroup.locator('[data-testid^="task-row-"]')).toHaveCount(1);

    // Capture initial order in tomorrowGroup
    const initialTomorrowTitles = await tomorrowGroup
      .locator('[data-testid^="task-row-"]')
      .allInnerTexts();
    expect(initialTomorrowTitles).toHaveLength(3);

    const firstTitle = initialTomorrowTitles[0]!.split('\n')[0]!.trim();
    const lastTitle = initialTomorrowTitles[2]!.split('\n')[0]!.trim();
    expect(firstTitle).not.toBe(lastTitle);

    const firstRow = tomorrowGroup.locator('[data-testid^="task-row-"]').first();
    const lastRow = tomorrowGroup.locator('[data-testid^="task-row-"]').last();

    // 1. Same-group reorder: drag first row down onto last row
    await dragRowHandleToTarget(page, firstRow, lastRow, async () => {
      const overlay = page.getByTestId('task-drag-overlay');
      await expect(overlay).toBeVisible();

      // Sibling rows must remain visible and unclipped during drag
      const rows = tomorrowGroup.locator('[data-testid^="task-row-"]');
      const count = await rows.count();
      expect(count).toBe(3);
      for (let i = 0; i < count; i += 1) {
        const box = await rows.nth(i).boundingBox();
        expect(box).not.toBeNull();
        expect(box!.height).toBeGreaterThan(20);
      }
    });

    await expect(page.getByTestId('task-drag-overlay')).toHaveCount(0);

    // Verify reordered position in DOM
    await expect(tomorrowGroup.locator('[data-testid^="task-row-"]').last()).toContainText(
      firstTitle,
    );

    // Verify persistence across reload
    await page.reload();
    await page.getByTestId('smart-list-next7').click();
    await expect(tomorrowGroup.locator('[data-testid^="task-row-"]').last()).toContainText(
      firstTitle,
    );

    // 2. Cross-group reschedule: drag a task from tomorrowGroup onto dayAfterGroup's row
    const taskToMove = tomorrowGroup.locator('[data-testid^="task-row-"]').first();
    const movedText = (await taskToMove.innerText()).split('\n')[0]!.trim();
    const dayAfterTarget = dayAfterGroup.locator('[data-testid^="task-row-"]').first();

    await dragRowHandleToTarget(page, taskToMove, dayAfterTarget, async () => {
      await expect(page.getByTestId('task-drag-overlay')).toBeVisible();
    });

    await expect(page.getByTestId('task-drag-overlay')).toHaveCount(0);
    await expect(tomorrowGroup.locator('[data-testid^="task-row-"]')).toHaveCount(2);
    await expect(dayAfterGroup.locator('[data-testid^="task-row-"]')).toHaveCount(2);
    await expect(dayAfterGroup).toContainText(movedText);

    // Verify cross-group move persists across reload
    await page.reload();
    await page.getByTestId('smart-list-next7').click();
    await expect(tomorrowGroup.locator('[data-testid^="task-row-"]')).toHaveCount(2);
    await expect(dayAfterGroup.locator('[data-testid^="task-row-"]')).toHaveCount(2);
    await expect(dayAfterGroup).toContainText(movedText);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
