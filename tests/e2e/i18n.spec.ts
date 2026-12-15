import { expect, test, type Page } from '@playwright/test';

function attachErrorListeners(page: Page) {
  const pageErrors: string[] = [];
  const consoleErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  return { pageErrors, consoleErrors };
}

test.describe('i18n locale detection, fallback, and live switching', () => {
  test.describe('en-US system locale', () => {
    test.use({ locale: 'en-US' });

    test('renders English UI by default and marks System language active in Settings', async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Desktop i18n E2E suite');
      const { pageErrors, consoleErrors } = attachErrorListeners(page);

      await page.goto('/');
      await expect(page.getByTestId('app-shell')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByTestId('smart-list-today')).toContainText('Today');
      await expect(page.getByTestId('smart-list-inbox')).toContainText('Inbox');
      await expect(page.getByTestId('welcome-onboarding-card')).toContainText('Welcome');

      await page.getByTestId('rail-settings-btn').click();
      await expect(page.getByTestId('settings-modal')).toBeVisible();
      await page.getByTestId('settings-tab-appearance').click();
      await expect(page.getByTestId('settings-language-system')).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(page.getByTestId('settings-language-en')).toHaveAttribute(
        'aria-pressed',
        'false',
      );
      await expect(page.getByTestId('settings-language-zh-CN')).toHaveAttribute(
        'aria-pressed',
        'false',
      );

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('fr-FR unsupported locale fallback', () => {
    test.use({ locale: 'fr-FR' });

    test('falls back to English when system locale is unsupported', async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Desktop i18n E2E suite');
      const { pageErrors, consoleErrors } = attachErrorListeners(page);

      await page.goto('/');
      await expect(page.getByTestId('app-shell')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByTestId('smart-list-today')).toContainText('Today');
      await expect(page.getByTestId('smart-list-inbox')).toContainText('Inbox');

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('zh-CN system locale', () => {
    test.use({ locale: 'zh-CN' });

    test('renders Simplified Chinese UI when system locale is zh-CN', async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Desktop i18n E2E suite');
      const { pageErrors, consoleErrors } = attachErrorListeners(page);

      await page.goto('/');
      await expect(page.getByTestId('app-shell')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
      await expect(page.getByTestId('smart-list-today')).toContainText('今天');
      await expect(page.getByTestId('smart-list-inbox')).toContainText('收集箱');
      await expect(page.getByTestId('welcome-onboarding-card')).toContainText('欢迎使用');

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });

  test.describe('live language switching and persistence', () => {
    test.use({ locale: 'en-US' });

    test('switches between zh-CN and en live, persists across reload, and updates html lang', async ({
      page,
    }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop', 'Desktop i18n E2E suite');
      const { pageErrors, consoleErrors } = attachErrorListeners(page);

      await page.goto('/');
      await expect(page.getByTestId('app-shell')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');

      await page.getByTestId('rail-settings-btn').click();
      const settingsModal = page.getByTestId('settings-modal');
      await expect(settingsModal).toBeVisible();
      await page.getByTestId('settings-tab-appearance').click();

      // Switch to zh-CN live without reload
      await page.getByTestId('settings-language-zh-CN').click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
      await expect(settingsModal).toContainText('外观主题');
      await expect(page.getByTestId('smart-list-today')).toContainText('今天');
      await expect(page.getByTestId('settings-language-zh-CN')).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      // Reload and verify zh-CN persisted
      await page.reload();
      await expect(page.getByTestId('app-shell')).toBeVisible();
      await expect(page.locator('html')).toHaveAttribute('lang', 'zh-CN');
      await expect(page.getByTestId('smart-list-today')).toContainText('今天');

      // Re-open Settings and switch live back to English
      await page.getByTestId('rail-settings-btn').click();
      await expect(settingsModal).toBeVisible();
      await page.getByTestId('settings-tab-appearance').click();
      await page.getByTestId('settings-language-en').click();
      await expect(page.locator('html')).toHaveAttribute('lang', 'en');
      await expect(page.getByTestId('smart-list-today')).toContainText('Today');
      await expect(settingsModal).toContainText('Theme');
      await expect(page.getByTestId('settings-language-en')).toHaveAttribute(
        'aria-pressed',
        'true',
      );

      expect(pageErrors).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  });
});
