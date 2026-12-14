import { expect, test } from '@playwright/test';

test.describe('Progressive multi-layer user guidance', () => {
  test('desktop empty-state onboarding, NLP syntax popover, ? guide modal, V2 tip persistence, and reset', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop', 'Desktop-only onboarding & shortcut flow');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    // 1. Empty-state onboarding card is visible on fresh load
    const welcomeCard = page.getByTestId('welcome-onboarding-card');
    await expect(welcomeCard).toBeVisible();

    // 2. Clicking an example populates quick-add input without creating a task immediately
    await page.getByTestId('onboarding-try-nlp-basic').click();
    const quickAdd = page.getByTestId('quick-add-input');
    await expect(quickAdd).toHaveValue('明天 15:00 提交周报 #工作 !高');
    await expect(page.getByTestId('tabular-counter')).toHaveText('0');

    // Submitting creates the task (scheduled for tomorrow), auto-hides the welcome card, and shows calm empty state on Today
    await quickAdd.press('Enter');
    await expect(quickAdd).toHaveValue('');
    await expect(page.getByTestId('smart-list-all')).toContainText('1');
    await expect(welcomeCard).toBeHidden();
    await expect(page.getByTestId('task-empty-state')).toBeVisible();

    // 3. QuickAdd syntax popover inserts an example cleanly
    await page.getByTestId('quick-add-syntax-btn').click();
    await expect(page.getByText('智能输入语法速查（点击试用）')).toBeVisible();
    await page.getByRole('button', { name: '+pm / +am' }).click();
    await expect(quickAdd).toHaveValue('私教课 周三 5. +pm');

    // Clear focus from input before triggering keyboard shortcut '?'
    await page.locator('main header h1').click();
    await page.keyboard.press('?');
    const guideModal = page.getByTestId('user-guide-modal');
    await expect(guideModal).toBeVisible();

    // 4. Switch across all 4 guide tabs and jump to Sync settings
    await page.getByTestId('guide-tab-smart-input').click();
    await expect(page.getByText('剪贴板智能日程识别 & 下午阈值')).toBeVisible();
    await page.getByTestId('guide-tab-shortcuts').click();
    await expect(page.getByText('桌面端快捷键')).toBeVisible();
    await page.getByTestId('guide-tab-sync-pwa').click();
    await expect(page.getByText('Google Drive 个人云主存储')).toBeVisible();

    await page.getByTestId('guide-open-sync-settings').click();
    await expect(guideModal).toBeHidden();
    const settingsModal = page.getByTestId('settings-modal');
    await expect(settingsModal).toBeVisible();
    await expect(page.getByTestId('settings-tab-sync')).toHaveAttribute('aria-selected', 'true');
    await page.getByRole('button', { name: '关闭设置' }).click();
    await expect(settingsModal).toBeHidden();

    // 5. V2 contextual tip bar dismiss persists across reload and resets from Settings
    await page.getByTestId('nav-v2-calendar').click();
    await expect(page.getByTestId('v2-calendar-view')).toBeVisible();
    const calendarTip = page.getByTestId('contextual-tip-calendar');
    await expect(calendarTip).toBeVisible();
    await page.getByTestId('dismiss-tip-calendar').click();
    await expect(calendarTip).toBeHidden();

    await page.reload();
    await expect(page.getByTestId('v2-calendar-view')).toBeVisible();
    await expect(page.getByTestId('contextual-tip-calendar')).toBeHidden();

    await page.getByTestId('rail-settings-btn').click();
    await expect(settingsModal).toBeVisible();
    await page.getByTestId('settings-tab-appearance').click();
    await page.getByTestId('settings-reset-onboarding-btn').click();
    await page.getByRole('button', { name: '关闭设置' }).click();
    await expect(page.getByTestId('contextual-tip-calendar')).toBeVisible();

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });

  test('ios mobile empty-state onboarding opens QuickAddSheet and drawer opens user guide without overflow', async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'ios', 'iOS viewport tests run on ios project only');

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.goto('/');
    await expect(page.getByTestId('welcome-onboarding-card')).toBeVisible();

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.innerWidth);

    // Tapping example opens QuickAddSheet with draft pre-filled
    await page.getByTestId('onboarding-try-nlp-basic').click();
    await expect(page.getByTestId('quick-add-sheet')).toBeVisible();
    await expect(page.getByTestId('mobile-quick-add-input')).toHaveValue(
      '明天 15:00 提交周报 #工作 !高',
    );
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('quick-add-sheet')).toBeHidden();

    // Open mobile drawer and launch user guide
    await page.getByTestId('sidebar-toggle').click();
    await expect(page.getByTestId('mobile-drawer')).toBeVisible();
    await page.getByTestId('sidebar-guide-btn').click();
    await expect(page.getByTestId('user-guide-modal')).toBeVisible();

    const modalOverflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
    }));
    expect(modalOverflow.scrollWidth).toBeLessThanOrEqual(modalOverflow.innerWidth);

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
