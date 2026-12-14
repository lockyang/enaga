import { expect, test } from '@playwright/test';

test.describe('M1 smoke shell', () => {
  test('renders monochrome stage, PWA manifest, and toggles dark obsidian theme cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('pageerror', (error) => {
      pageErrors.push(error.message);
    });
    page.on('console', (message) => {
      if (message.type() === 'error') {
        consoleErrors.push(message.text());
      }
    });

    await page.goto('/');

    const appShell = page.getByTestId('app-shell');
    const tabularCounter = page.getByTestId('tabular-counter');
    const themeToggle = page.getByTestId('theme-toggle');

    await expect(appShell).toBeVisible();
    await expect(tabularCounter).toBeVisible();
    await expect(themeToggle).toBeVisible();

    const manifestCount = await page.locator('head link[rel="manifest"]').count();
    expect(manifestCount).toBeGreaterThanOrEqual(1);

    await themeToggle.click();

    await expect
      .poll(() => page.evaluate(() => document.documentElement.dataset.theme))
      .toBe('dark');

    await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(11, 13, 18)');

    const shellBg = await appShell.evaluate((el) => getComputedStyle(el).backgroundColor);
    const bodyBg = await page
      .locator('body')
      .evaluate((el) => getComputedStyle(el).backgroundColor);
    const activeBg = shellBg === 'rgba(0, 0, 0, 0)' ? bodyBg : shellBg;
    expect(['rgb(11, 13, 18)', 'rgb(5, 6, 8)']).toContain(activeBg);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
