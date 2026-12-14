import { expect, test } from '@playwright/test';

test.describe('H5 React Router, accessible viewport, and Dinggao Vernier Scrubber', () => {
  test('supports H5 history URLs, direct reload, browser back/forward, and Pomodoro vernier', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/');

    await expect(page).toHaveURL(/\/tasks\/today$/);
    await expect(page.getByTestId('app-shell')).toBeVisible();

    const viewportContent = await page.locator('meta[name="viewport"]').getAttribute('content');
    expect(viewportContent).toContain('viewport-fit=cover');
    expect(viewportContent).not.toContain('user-scalable=no');
    expect(viewportContent).not.toContain('maximum-scale=1.0');

    // Switch smart view via sidebar -> H5 path updates without hash
    await page.getByTestId('smart-list-inbox').click();
    await expect(page).toHaveURL(/\/tasks\/inbox$/);
    expect(page.url()).not.toContain('#');

    // Switch to Pomodoro module -> /pomodoro and verify featured Dinggao Vernier Scrubber
    await page.getByTestId('nav-v2-pomodoro').click();
    await expect(page).toHaveURL(/\/pomodoro$/);
    await expect(page.getByTestId('v2-pomodoro-view')).toBeVisible();

    const scrubber = page.getByTestId('pomodoro-duration-scrubber');
    await expect(scrubber).toBeVisible();
    const readout = scrubber.getByTestId('vernier-readout');
    await expect(readout).toHaveText('25 分钟');

    const slider = scrubber.getByRole('slider');
    await slider.focus();
    await page.keyboard.press('Shift+ArrowRight');
    await expect(readout).toHaveText('30 分钟');

    // Direct H5 reload on /pomodoro must keep rendering Pomodoro view (SPA fallback)
    await page.reload();
    await expect(page).toHaveURL(/\/pomodoro$/);
    await expect(page.getByTestId('v2-pomodoro-view')).toBeVisible();

    // Browser Back returns to /tasks/inbox
    await page.goBack();
    await expect(page).toHaveURL(/\/tasks\/inbox$/);

    // Switch to Calendar & Habits and verify directional route transitions
    await page.getByTestId('nav-v2-calendar').click();
    await expect(page).toHaveURL(/\/calendar$/);
    await expect(page.getByTestId('route-transition-stage')).toHaveAttribute(
      'data-transition-direction',
      '1',
    );
    await page.getByTestId('nav-v2-habits').click();
    await expect(page).toHaveURL(/\/habits$/);
    await expect(page.getByTestId('route-transition-stage')).toHaveAttribute(
      'data-transition-direction',
      '1',
    );

    // Returning to Tasks restores last visited task view (/tasks/inbox) with reverse direction
    await page.getByTestId('rail-nav-tasks').click();
    await expect(page).toHaveURL(/\/tasks\/inbox$/);
    await expect(page.getByTestId('route-transition-stage')).toHaveAttribute(
      'data-transition-direction',
      '-1',
    );

    // Theme toggle switches data-theme cleanly and persists after reload
    const initialTheme = await page.locator('html').getAttribute('data-theme');
    await page.getByTestId('theme-toggle').click();
    const toggledTheme = initialTheme === 'dark' ? 'light' : 'dark';
    await expect(page.locator('html')).toHaveAttribute('data-theme', toggledTheme);
    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', toggledTheme);
  });

  test('enforces >= 16px input font-size on mobile to prevent iOS input zoom', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/pomodoro');

    await expect(page).toHaveURL(/\/pomodoro$/);
    const noteInput = page.getByTestId('pomodoro-note-input');
    await expect(noteInput).toBeVisible();

    const fontSizePx = await noteInput.evaluate((el) =>
      Number.parseFloat(window.getComputedStyle(el).fontSize),
    );
    expect(fontSizePx).toBeGreaterThanOrEqual(16);
  });
});
