import { expect, test, type Locator, type Page } from '@playwright/test';

const SPATIAL_PROPERTIES = new Set([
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
  const metrics = await locator.evaluate((el) => {
    const style = getComputedStyle(el);
    return {
      transitionProperty: style.transitionProperty,
      transitionDuration: style.transitionDuration,
      animationDuration: style.animationDuration,
    };
  });

  for (const part of metrics.animationDuration.split(',')) {
    const seconds = Number.parseFloat(part.trim());
    expect(Number.isFinite(seconds)).toBe(true);
    expect(seconds).toBeLessThanOrEqual(0.01);
  }

  const props = metrics.transitionProperty.split(',').map((p) => p.trim());
  const durations = metrics.transitionDuration.split(',').map((d) => d.trim());
  props.forEach((prop, index) => {
    if (!SPATIAL_PROPERTIES.has(prop)) return;
    const rawDuration = durations[index % durations.length] ?? '0s';
    const seconds = Number.parseFloat(rawDuration);
    expect(Number.isFinite(seconds)).toBe(true);
    expect(seconds).toBeLessThanOrEqual(0.01);
  });
}

function getMidMonthIso(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}-15`;
}

async function assertSingleHeaderOnV2Views(page: Page): Promise<void> {
  const sections: ReadonlyArray<{ navId: string; viewId: string }> = [
    { navId: 'nav-v2-eisenhower', viewId: 'v2-eisenhower-view' },
    { navId: 'nav-v2-calendar', viewId: 'v2-calendar-view' },
    { navId: 'nav-v2-pomodoro', viewId: 'v2-pomodoro-view' },
    { navId: 'nav-v2-habits', viewId: 'v2-habits-view' },
  ];

  for (const { navId, viewId } of sections) {
    await page.getByTestId(navId).click();
    await expect(page.getByTestId(viewId)).toBeVisible();
    await expect(page.getByTestId(viewId).locator('> header')).toHaveCount(1);
    await expect(page.locator('main h1')).toHaveCount(1);
    await expect(page.getByTestId('theme-toggle')).toHaveCount(1);
    await expect(page.getByTestId('pomodoro-theme-toggle')).toHaveCount(0);
  }
}

test.describe('Desktop UI/UE polish (Icon Rail, Resizable Detail Pane, shadcn/ui)', () => {
  test('exercises 52px icon rail, single-focus collapse, resizable persistent right pane, and shadcn/ui controls', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop UI polish tests run on desktop only');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    // 1. Icon Rail & Single-Focus
    const iconRail = page.getByTestId('desktop-icon-rail');
    await expect(iconRail).toBeVisible();
    await expect(iconRail).toHaveCSS('width', '52px');
    const railBox = await iconRail.boundingBox();
    expect(railBox?.width).toBe(52);

    // Only 1 theme-toggle on desktop (hosted in DesktopIconRail, none in task header)
    const themeToggle = page.getByTestId('theme-toggle');
    await expect(themeToggle).toHaveCount(1);
    await expect(themeToggle).toBeVisible();

    const listSidebar = page.locator('aside[aria-label="桌面导航栏"]');
    await expect(listSidebar).not.toHaveAttribute('inert');
    await expect(listSidebar).toHaveCSS('width', '230px');
    await expect(page.getByTestId('sidebar-content')).toBeVisible();

    // Switching across all V2 views keeps 1 header, 1 h1, and 1 theme-toggle
    await assertSingleHeaderOnV2Views(page);
    await expect(listSidebar).toHaveAttribute('inert', '');
    await expect(listSidebar).toHaveCSS('width', '0px');
    await expect(iconRail.locator('[aria-current="page"]')).toHaveCount(1);

    // Switching back via rail-nav-tasks restores list sidebar with single active item
    await page.getByTestId('rail-nav-tasks').click();
    await expect(listSidebar).not.toHaveAttribute('inert');
    await expect(listSidebar).toHaveCSS('width', '230px');
    await expect(page.getByTestId('sidebar-content')).toBeVisible();
    await expect(iconRail.locator('[aria-current="page"]')).toHaveCount(1);
    await expect(page.getByTestId('sidebar-content').locator('[aria-current="page"]')).toHaveCount(
      1,
    );

    // 2. Persistent & Resizable Right Detail Pane
    await expect(page.getByTestId('detail-empty-state')).toBeVisible();
    const detailAside = page.locator('aside[aria-label="任务详情"]');
    const initialDetailBox = await detailAside.boundingBox();
    expect(initialDetailBox).not.toBeNull();
    const initialWidth = initialDetailBox!.width;

    const resizeHandle = page.getByTestId('detail-resize-handle');
    const handleBox = await resizeHandle.boundingBox();
    expect(handleBox).not.toBeNull();
    const startX = handleBox!.x + handleBox!.width / 2;
    const startY = handleBox!.y + handleBox!.height / 2;

    await page.mouse.move(startX, startY);
    await page.mouse.down();
    await page.mouse.move(startX - 60, startY, { steps: 10 });
    await page.mouse.up();

    const resizedDetailBox = await detailAside.boundingBox();
    expect(resizedDetailBox).not.toBeNull();
    expect(resizedDetailBox!.width).toBeGreaterThan(initialWidth);

    const storedWidth = await page.evaluate(() =>
      window.localStorage.getItem('enaga:detail-pane-width'),
    );
    expect(Number(storedWidth)).toBeGreaterThan(initialWidth);

    // Reload and verify width persists from localStorage
    await page.reload();
    await expect(page.getByTestId('detail-empty-state')).toBeVisible();
    await expect(detailAside).toHaveCSS('width', `${storedWidth}px`);

    // Collapse & expand right detail pane
    await page.getByTestId('detail-collapse-btn').click();
    await expect(page.getByTestId('detail-empty-state')).toBeHidden();
    await expect(page.getByTestId('detail-expand-btn')).toBeVisible();

    await page.getByTestId('detail-expand-btn').click();
    await expect(page.getByTestId('detail-empty-state')).toBeVisible();

    // 3. shadcn/ui Controls, Single Focus Ring & CalendarMini
    const quickAdd = page.getByTestId('quick-add-input');
    await page.keyboard.press('n');
    await expect(quickAdd).toBeFocused();
    const outlineStyle = await quickAdd.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outlineStyle).toBe('none');
    await quickAdd.fill('UI 打磨验收任务');
    await quickAdd.press('Enter');

    const createdRow = page.locator('[data-testid^="task-row-"]', {
      hasText: 'UI 打磨验收任务',
    });
    await expect(createdRow).toBeVisible();
    await createdRow.click();

    const detailPanel = page.getByTestId('task-detail-panel');
    await expect(detailPanel).toBeVisible();
    await expect(detailAside).toHaveCSS('width', `${storedWidth}px`);

    // Sort select (shadcn Select)
    const sortSelect = page.getByTestId('sort-select');
    await sortSelect.click();
    await page.getByRole('option', { name: '优先级' }).click();
    await expect(sortSelect).toContainText('优先级');

    // Detail priority select (shadcn Select)
    const prioritySelect = page.getByTestId('detail-priority-select');
    await prioritySelect.click();
    await page.getByRole('option', { name: '中优先级' }).click();
    await expect(prioritySelect).toContainText('中优先级');

    // DueDatePopover & CalendarMini day button
    const midMonthIso = getMidMonthIso();
    const dueTrigger = page.getByTestId('due-date-trigger');
    await dueTrigger.click();

    const calendarGrid = page.locator('[role="grid"]');
    await expect(calendarGrid).toBeVisible();
    const dayButton = calendarGrid.getByRole('button', { name: midMonthIso });
    await dayButton.click();
    await expect(dayButton).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    await expect(calendarGrid).toBeHidden();
    await expect(dueTrigger).not.toContainText('设置日期');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('renders cleanly under prefers-reduced-motion: reduce without runtime errors', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop UI polish tests run on desktop only');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();
    await expect(page.getByTestId('desktop-icon-rail')).toBeVisible();
    await expect(page.getByTestId('detail-empty-state')).toBeVisible();

    await assertReducedMotionDurations(page.locator('aside[aria-label="桌面导航栏"]'));
    await assertReducedMotionDurations(page.getByTestId('theme-toggle'));

    await page.getByTestId('nav-v2-eisenhower').click();
    await expect(page.getByTestId('v2-eisenhower-view')).toBeVisible();
    await page.getByTestId('rail-nav-tasks').click();
    await expect(page.getByTestId('sidebar-content')).toBeVisible();

    await page.getByTestId('detail-collapse-btn').click();
    await expect(page.getByTestId('detail-expand-btn')).toBeVisible();
    await page.getByTestId('detail-expand-btn').click();
    await expect(page.getByTestId('detail-empty-state')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
