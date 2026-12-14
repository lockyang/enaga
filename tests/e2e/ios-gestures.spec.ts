import { expect, test, type Locator, type Page } from '@playwright/test';

async function assertNoHorizontalOverflow(page: Page): Promise<void> {
  const metrics = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  expect(metrics.scrollWidth).toBeLessThanOrEqual(metrics.innerWidth);
}

const SPATIAL_TRANSITION_PROPERTIES = new Set([
  'transform',
  'width',
  'height',
  'translate',
  'scale',
  'rotate',
  'top',
  'bottom',
  'left',
  'right',
  'all',
]);

async function assertReducedMotionDurations(locator: Locator): Promise<void> {
  const styles = await locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      transitionProperty: style.transitionProperty,
      transitionDuration: style.transitionDuration,
      animationDuration: style.animationDuration,
    };
  });

  for (const part of styles.animationDuration.split(',')) {
    const seconds = Number.parseFloat(part.trim());
    expect(Number.isFinite(seconds)).toBe(true);
    expect(seconds).toBeLessThanOrEqual(0.01);
  }

  const properties = styles.transitionProperty.split(',').map((p) => p.trim().toLowerCase());
  const transitionDurations = styles.transitionDuration
    .split(',')
    .map((d) => Number.parseFloat(d.trim()));

  for (const [index, prop] of properties.entries()) {
    if (!SPATIAL_TRANSITION_PROPERTIES.has(prop)) continue;
    const seconds = transitionDurations[index % transitionDurations.length] ?? 0;
    expect(Number.isFinite(seconds)).toBe(true);
    expect(seconds).toBeLessThanOrEqual(0.01);
  }
}

test.describe('iOS viewport single-handed gestures & edge-guard', () => {
  test('switches bottom tabs without horizontal overflow, creates task via FAB, enforces 24px edge guard, and soft-deletes via center swipe', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'ios', 'iOS viewport tests run on ios project only');
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();
    await expect(page.getByTestId('mobile-tab-today')).toBeVisible();
    await expect(page.getByTestId('mobile-fab')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByTestId('mobile-tab-calendar').click();
    await expect(page.getByTestId('v2-calendar-view')).toBeVisible();
    await expect(page.getByTestId('route-transition-stage')).toHaveAttribute(
      'data-transition-direction',
      '1',
    );
    await expect(page.locator('header')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByTestId('theme-toggle')).toHaveCount(1);
    await assertNoHorizontalOverflow(page);

    await page.getByTestId('mobile-tab-pomodoro').click();
    await expect(page.getByTestId('v2-pomodoro-view')).toBeVisible();
    await expect(page.locator('header')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByTestId('theme-toggle')).toHaveCount(1);
    await assertNoHorizontalOverflow(page);

    await page.getByTestId('mobile-tab-habits').click();
    await expect(page.getByTestId('v2-habits-view')).toBeVisible();
    await expect(page.locator('header')).toHaveCount(1);
    await expect(page.locator('h1')).toHaveCount(1);
    await expect(page.getByTestId('theme-toggle')).toHaveCount(1);
    await assertNoHorizontalOverflow(page);

    await page.getByTestId('mobile-tab-today').click();
    await expect(page.getByTestId('task-list-scroll')).toBeVisible();
    await expect(page.getByTestId('route-transition-stage')).toHaveAttribute(
      'data-transition-direction',
      '-1',
    );
    await expect(page.getByTestId('mobile-fab')).toBeVisible();
    await assertNoHorizontalOverflow(page);

    await page.getByTestId('mobile-search-btn').click();
    const searchModal = page.getByTestId('search-modal');
    await expect(searchModal).toBeVisible();
    await expect(page.getByTestId('search-input')).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.keyboard.press('Escape');
    await expect(searchModal).toBeHidden();

    await page.getByTestId('mobile-settings-btn').click();
    const settingsModal = page.getByTestId('settings-modal');
    await expect(settingsModal).toBeVisible();
    await expect(page.getByTestId('settings-tab-appearance')).toBeVisible();
    await assertNoHorizontalOverflow(page);
    await page.keyboard.press('Escape');
    await expect(settingsModal).toBeHidden();

    await page.getByTestId('mobile-fab').click();
    const sheet = page.getByTestId('quick-add-sheet');
    await expect(sheet).toBeVisible();

    const quickAddInput = page.getByTestId('mobile-quick-add-input');
    await quickAddInput.fill('购买咖啡 明天');
    await expect(page.getByTestId('nlp-chips')).toContainText(/\d{4}-\d{2}-\d{2}/);

    await page.getByTestId('mobile-quick-add-submit').click();
    await expect(sheet).toBeHidden();

    // "购买咖啡 明天" schedules dueDate to tomorrow, so open Next 7 Days from the mobile drawer to verify & swipe it
    await page.getByTestId('sidebar-toggle').click();
    await expect(page.getByTestId('sidebar-content')).toBeVisible();
    await page.getByTestId('smart-list-next7').click();

    const taskRow = page.locator('[data-testid^="task-row-"]', { hasText: '购买咖啡' });
    await expect(taskRow).toBeVisible();
    await expect(taskRow).toContainText('明天');
    await assertNoHorizontalOverflow(page);

    const box = await taskRow.boundingBox();
    expect(box).not.toBeNull();
    const midY = box!.y + box!.height / 2;

    // Left edge (< 24px) guard: rightward drag from x=10 to x=120 must not open swipe actions
    await page.mouse.move(10, midY);
    await page.mouse.down();
    await page.mouse.move(120, midY, { steps: 10 });
    await page.mouse.up();
    await expect(page.getByTestId('swipe-actions')).toHaveCount(0);

    // Left edge (< 24px) guard: leftward drag from x=15 to x=2 must not open swipe actions
    await page.mouse.move(15, midY);
    await page.mouse.down();
    await page.mouse.move(2, midY, { steps: 6 });
    await page.mouse.up();
    await expect(page.getByTestId('swipe-actions')).toHaveCount(0);

    // If an ignored edge drag happened to emit a tap/click on the row, wait briefly for Dexie
    // liveQuery to open the detail sheet and dismiss it before performing the center-zone swipe.
    const detailSheet = page.getByTestId('task-detail-sheet');
    await page.waitForTimeout(100);
    if (await detailSheet.isVisible()) {
      await page.keyboard.press('Escape');
      await expect(detailSheet).toBeHidden();
    }

    // Safe center-zone swipe: drag left from x=280 to x=120 in 12 steps -> opens swipe actions
    await page.mouse.move(280, midY);
    await page.mouse.down();
    await page.mouse.move(120, midY, { steps: 12 });
    await page.mouse.up();

    const swipeActions = page.getByTestId('swipe-actions');
    await expect(swipeActions).toBeVisible();

    await swipeActions.getByRole('button', { name: '删除' }).click();
    await expect(taskRow).toHaveCount(0);
    await expect(page.getByTestId('toast-host')).toContainText('购买咖啡');

    await page.getByTestId('sidebar-toggle').click();
    const drawer = page.getByTestId('mobile-drawer');
    await expect(drawer).toBeVisible();
    await expect(page.getByTestId('sidebar-content')).toBeVisible();

    // Swipe drawer left to dismiss
    await expect
      .poll(async () => (await drawer.boundingBox())?.x ?? -999)
      .toBeGreaterThanOrEqual(-1);
    const drawerBox = await drawer.boundingBox();
    expect(drawerBox).not.toBeNull();
    const drawerStartX = drawerBox!.x + drawerBox!.width - 32;
    const drawerEndX = drawerBox!.x + 24;
    const drawerMidY = drawerBox!.y + drawerBox!.height / 2;
    await page.mouse.move(drawerStartX, drawerMidY);
    await page.mouse.down();
    await page.mouse.move(drawerEndX, drawerMidY, { steps: 10 });
    await page.mouse.up();
    await expect(drawer).toBeHidden();

    await page.getByTestId('sidebar-toggle').click();
    await expect(page.getByTestId('sidebar-content')).toBeVisible();
    await page.getByTestId('smart-list-trash').click();
    await expect(page.locator('[data-testid^="task-row-"]', { hasText: '购买咖啡' })).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('respects prefers-reduced-motion and enforces tabular-nums on .tabular-readout', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'ios', 'iOS viewport tests run on ios project only');
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    await assertReducedMotionDurations(page.getByTestId('mobile-fab'));
    await assertReducedMotionDurations(page.getByTestId('mobile-tab-today'));
    await assertReducedMotionDurations(page.getByTestId('theme-toggle'));

    await page.getByTestId('mobile-fab').click();
    const sheet = page.getByTestId('quick-add-sheet');
    await expect(sheet).toBeVisible();
    await assertReducedMotionDurations(sheet);
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();

    const tabularCounters = page.locator('.tabular-readout');
    const count = await tabularCounters.count();
    expect(count).toBeGreaterThanOrEqual(1);

    const fontVariants = await tabularCounters.evaluateAll((elements) =>
      elements.map((el) => getComputedStyle(el).fontVariantNumeric),
    );
    for (const variant of fontVariants) {
      expect(variant).toContain('tabular-nums');
    }

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('links week calendar horizontal/vertical sticky scroll, hides 00:00, keeps unscheduled badge clear of FAB, and stacks QuickAdd PM setting vertically', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'ios', 'iOS viewport tests run on ios project only');
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    await page.getByTestId('mobile-tab-calendar').click();
    await expect(page.getByTestId('v2-calendar-view')).toBeVisible();
    await expect(page.getByTestId('calendar-unscheduled')).toBeHidden();

    const hourAxis = page.getByTestId('timeline-hour-axis');
    await expect(hourAxis).toBeVisible();
    await expect(hourAxis).not.toContainText('00:00');
    await expect(hourAxis).toContainText('01:00');

    const weekScroll = page.getByTestId('week-timeline-scroll');
    await expect(weekScroll).toBeVisible();

    const scrollMetrics = await weekScroll.evaluate((el) => ({
      scrollWidth: el.scrollWidth,
      clientWidth: el.clientWidth,
    }));
    expect(scrollMetrics.scrollWidth).toBeGreaterThan(scrollMetrics.clientWidth);
    await assertNoHorizontalOverflow(page);

    await weekScroll.evaluate(async (el) => {
      el.scrollLeft = 180;
      el.scrollTop = 420;
      await new Promise((resolve) => requestAnimationFrame(() => resolve(undefined)));
    });

    const scrollBox = await weekScroll.boundingBox();
    const axisBox = await hourAxis.boundingBox();
    expect(scrollBox).not.toBeNull();
    expect(axisBox).not.toBeNull();
    expect(Math.abs(axisBox!.x - scrollBox!.x)).toBeLessThanOrEqual(1.5);

    const weekHeaders = page.locator('[data-testid^="calendar-week-header-"]');
    const headerCount = await weekHeaders.count();
    expect(headerCount).toBe(7);

    for (let i = 0; i < headerCount; i += 1) {
      const header = weekHeaders.nth(i);
      const testId = await header.getAttribute('data-testid');
      expect(testId).toBeTruthy();
      const dateIso = testId!.replace('calendar-week-header-', '');
      const col = page.getByTestId(`calendar-day-col-${dateIso}`);
      const headerBox = await header.boundingBox();
      const colBox = await col.boundingBox();
      expect(headerBox).not.toBeNull();
      expect(colBox).not.toBeNull();
      expect(Math.abs(headerBox!.x - colBox!.x)).toBeLessThanOrEqual(1.5);
      if (i === 0) {
        expect(Math.abs(headerBox!.y - scrollBox!.y)).toBeLessThanOrEqual(1.5);
      }
    }

    await page.getByTestId('calendar-drawer-toggle').click();
    await expect(page.getByTestId('calendar-unscheduled')).toBeVisible();

    const badgeBox = await page.getByTestId('unscheduled-count-badge').boundingBox();
    const clipboardFabBox = await page.getByTestId('mobile-clipboard-btn').boundingBox();
    expect(badgeBox).not.toBeNull();
    expect(clipboardFabBox).not.toBeNull();
    const intersects =
      badgeBox!.x < clipboardFabBox!.x + clipboardFabBox!.width &&
      badgeBox!.x + badgeBox!.width > clipboardFabBox!.x &&
      badgeBox!.y < clipboardFabBox!.y + clipboardFabBox!.height &&
      badgeBox!.y + badgeBox!.height > clipboardFabBox!.y;
    expect(intersects).toBe(false);

    await page.getByTestId('mobile-settings-btn').click();
    await expect(page.getByTestId('settings-modal')).toBeVisible();

    const descBox = await page.getByTestId('settings-pm-threshold-desc').boundingBox();
    const selectBox = await page.getByTestId('settings-pm-threshold').boundingBox();
    expect(descBox).not.toBeNull();
    expect(selectBox).not.toBeNull();
    expect(descBox!.width).toBeGreaterThanOrEqual(240);
    expect(selectBox!.width).toBeGreaterThanOrEqual(240);
    expect(selectBox!.y).toBeGreaterThanOrEqual(descBox!.y + descBox!.height - 1);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('renders mobile month view with compact dot grid, aligned headers, bottom agenda panel, and explicit day timeline navigation', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'ios', 'iOS viewport tests run on ios project only');
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (error) => pageErrors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') consoleErrors.push(message.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    await page.getByTestId('mobile-fab').click();
    const sheet = page.getByTestId('quick-add-sheet');
    await expect(sheet).toBeVisible();
    await page.getByTestId('mobile-quick-add-input').fill('月历回归测试 今天 15:00');
    await page.getByTestId('mobile-quick-add-submit').click();
    await expect(sheet).toBeHidden();

    await page.getByTestId('mobile-tab-calendar').click();
    await expect(page.getByTestId('v2-calendar-view')).toBeVisible();
    await page.getByTestId('calendar-mode-month').click();

    const monthView = page.getByTestId('mobile-month-view');
    const monthGrid = page.getByTestId('mobile-month-grid');
    const agenda = page.getByTestId('mobile-month-agenda');
    await expect(monthView).toBeVisible();
    await expect(monthGrid).toBeVisible();
    await expect(agenda).toBeVisible();
    await assertNoHorizontalOverflow(page);

    const dayCells = monthGrid.locator('[data-testid^="calendar-day-"]');
    expect(await dayCells.count()).toBe(42);
    for (let col = 0; col < 7; col += 1) {
      const headerBox = await page.getByTestId(`month-weekday-header-${col}`).boundingBox();
      const cellBox = await dayCells.nth(col).boundingBox();
      expect(headerBox).not.toBeNull();
      expect(cellBox).not.toBeNull();
      expect(Math.abs(headerBox!.x - cellBox!.x)).toBeLessThanOrEqual(1.5);
    }

    const gridBox = await monthGrid.boundingBox();
    const agendaBox = await agenda.boundingBox();
    expect(gridBox).not.toBeNull();
    expect(agendaBox).not.toBeNull();
    expect(agendaBox!.y).toBeGreaterThanOrEqual(gridBox!.y + gridBox!.height - 2);
    await expect(agenda).toContainText('月历回归测试');
    await expect(agenda).toContainText('15:00');

    const selectedCell = monthGrid.locator('[aria-pressed="true"]');
    const selectedTestId = await selectedCell.getAttribute('data-testid');
    expect(selectedTestId).toBeTruthy();

    const otherCell = monthGrid
      .locator(`[data-testid^="calendar-day-"]:not([data-testid="${selectedTestId}"])`)
      .nth(7);
    const otherTestId = await otherCell.getAttribute('data-testid');
    expect(otherTestId).toBeTruthy();
    const otherIso = otherTestId!.replace('calendar-day-', '');
    const [, monthStr, dayStr] = otherIso.split('-');

    await otherCell.click();
    await expect(monthView).toBeVisible();
    await expect(otherCell).toHaveAttribute('aria-pressed', 'true');
    await expect(agenda).toContainText(`${Number(monthStr)}月${Number(dayStr)}日`);

    await page.getByTestId('mobile-month-open-day').click();
    await expect(page.getByTestId(`calendar-slot-${otherIso}-9`)).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
