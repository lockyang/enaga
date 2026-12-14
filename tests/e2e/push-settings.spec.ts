import { expect, test } from '@playwright/test';

test.describe('Push & reminder settings', () => {
  test('timed task defaults to 30m reminder and persists multi-reminder edits', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop-only reminder detail flow');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    const quickAddInput = page.getByTestId('quick-add-input');
    await quickAddInput.click();
    await quickAddInput.fill('今天 15:00 声乐课');
    await page.keyboard.press('Enter');

    const taskRow = page.locator('[data-testid^="task-row-"]', { hasText: '声乐课' }).first();
    await expect(taskRow).toBeVisible();
    await taskRow.click();

    await expect(page.getByTestId('task-detail-panel')).toBeVisible();

    const reminderTrigger = page.getByTestId('reminder-picker-trigger');
    await expect(reminderTrigger).toBeVisible();
    await expect(reminderTrigger).toContainText('提前 30m');

    await reminderTrigger.click();
    const onTimeOption = page.getByTestId('reminder-option-0');
    await expect(onTimeOption).toBeVisible();
    await expect(onTimeOption).toContainText('准时提醒');
    await onTimeOption.click();

    await expect(reminderTrigger).toContainText('2 个提醒');

    await page.keyboard.press('Escape');
    await expect(onTimeOption).toBeHidden();

    await page.reload();
    await expect(page.getByTestId('app-shell')).toBeVisible();

    const reloadedRow = page.locator('[data-testid^="task-row-"]', { hasText: '声乐课' }).first();
    await expect(reloadedRow).toBeVisible();
    await reloadedRow.click();

    await expect(page.getByTestId('task-detail-panel')).toBeVisible();
    await expect(page.getByTestId('reminder-picker-trigger')).toContainText('2 个提醒');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('renders push notification settings controls cleanly without errors', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop-only settings modal test');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.route('**/api/push/**', async (route) => {
      const url = new URL(route.request().url());
      if (url.pathname === '/api/push/session' && route.request().method() === 'POST') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({ pushToken: 'e2e-push-token' }),
        });
        return;
      }
      if (url.pathname === '/api/push/config' && route.request().method() === 'GET') {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            config: {
              webPushEnabled: false,
              barkEnabled: false,
              barkUrl: '',
              webhookEnabled: false,
              webhookUrl: '',
              quietEnabled: false,
              quietStart: '23:00',
              quietEnd: '08:00',
              timeZone: 'UTC',
            },
            subscriptionCount: 0,
            pendingReminderCount: 0,
          }),
        });
        return;
      }
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({ ok: true }),
      });
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    await page.getByTestId('rail-settings-btn').click();
    const notificationsTab = page.getByTestId('settings-tab-notifications');
    await expect(notificationsTab).toBeVisible();
    await notificationsTab.click();

    await expect(page.getByTestId('push-settings-panel')).toBeVisible();
    await expect(page.getByTestId('push-web-toggle')).toBeVisible();

    const default30 = page.getByTestId('default-reminder-30');
    await expect(default30).toBeVisible();
    await expect(default30).toHaveAttribute('aria-pressed', 'true');

    await expect(page.getByTestId('push-quiet-toggle')).toBeVisible();
    await expect(page.getByTestId('push-bark-toggle')).toBeVisible();
    await expect(page.getByTestId('push-bark-url')).toBeVisible();
    await expect(page.getByTestId('push-webhook-toggle')).toBeVisible();
    await expect(page.getByTestId('push-webhook-url')).toBeVisible();
    await expect(page.getByTestId('push-save-channels-btn')).toBeVisible();
    await expect(page.getByTestId('push-test-btn')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
