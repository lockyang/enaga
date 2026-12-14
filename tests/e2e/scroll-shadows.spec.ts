import { expect, test } from '@playwright/test';

test.describe('ScrollShadowContainer & hidden native scrollbars', () => {
  test('hides native scrollbar and toggles top/bottom scroll shadows accurately across empty, top, mid, and bottom states', async ({
    page,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop',
      'Desktop scroll shadow tests run on desktop only',
    );

    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });

    await page.setViewportSize({ width: 1280, height: 500 });
    await page.goto('/');
    await expect(page.getByTestId('app-shell')).toBeVisible();

    const scrollEl = page.getByTestId('task-list-scroll');
    await expect(scrollEl).toBeVisible();

    const wrapper = scrollEl.locator('..');
    const topShadow = wrapper.locator('[data-scroll-shadow="top"]');
    const bottomShadow = wrapper.locator('[data-scroll-shadow="bottom"]');

    // 1. Native scrollbar is hidden via targeted .enaga-scrollbar CSS
    const scrollbarWidth = await scrollEl.evaluate((el) => getComputedStyle(el).scrollbarWidth);
    expect(scrollbarWidth).toBe('none');

    // 2. Empty non-scrollable view shows neither top nor bottom shadow
    await page.getByTestId('smart-list-next7').click();
    await expect(topShadow).toHaveAttribute('data-visible', 'false');
    await expect(bottomShadow).toHaveAttribute('data-visible', 'false');

    // 3. Populate Inbox with enough tasks to overflow the 500px-tall viewport
    await page.getByTestId('smart-list-inbox').click();
    const quickAdd = page.getByTestId('quick-add-input');
    for (let i = 1; i <= 16; i += 1) {
      await quickAdd.fill(`滚动阴影测试任务 ${i}`);
      await quickAdd.press('Enter');
    }
    await expect(page.getByTestId('tabular-counter')).toHaveText('16');

    await expect
      .poll(() => scrollEl.evaluate((el) => el.scrollHeight - el.clientHeight))
      .toBeGreaterThan(20);

    // At top (scrollTop === 0)
    await scrollEl.evaluate((el) => {
      el.scrollTop = 0;
    });
    await expect(topShadow).toHaveAttribute('data-visible', 'false');
    await expect(bottomShadow).toHaveAttribute('data-visible', 'true');

    // Mid-scroll
    await scrollEl.evaluate((el) => {
      el.scrollTop = Math.floor((el.scrollHeight - el.clientHeight) / 2);
    });
    await expect(topShadow).toHaveAttribute('data-visible', 'true');
    await expect(bottomShadow).toHaveAttribute('data-visible', 'true');

    // At bottom
    await scrollEl.evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect(topShadow).toHaveAttribute('data-visible', 'true');
    await expect(bottomShadow).toHaveAttribute('data-visible', 'false');

    expect(pageErrors).toEqual([]);
    expect(consoleErrors).toEqual([]);
  });
});
