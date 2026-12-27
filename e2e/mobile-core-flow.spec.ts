import { expect, type Page, test } from '@playwright/test';

import { addExpense, finishFirstRun, MINUS } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

/** Nothing is wider than the phone's screen. */
async function expectNoSideScroll(page: Page): Promise<void> {
  // As a string: these tests are typed without the DOM.
  expect(await page.evaluate('document.documentElement.scrollWidth')).toBeLessThanOrEqual(390);
}

test('a sum is typed, saved and read back on a phone', async ({ page }) => {
  await page.goto('/');
  await finishFirstRun(page, 'USD');
  await expectNoSideScroll(page);

  // The Workspaces are along the bottom, and none of them in the top bar.
  const tabs = page.getByRole('navigation', { name: 'Workspaces' });
  await expect(tabs).toBeInViewport();
  expect((await tabs.boundingBox())?.y).toBeGreaterThan(700);
  await expect(page.getByRole('banner').getByRole('link', { name: 'Entries' })).toHaveCount(0);

  await addExpense(page, {
    amount: '15+4.50',
    tap: true,
    beforeSave: async (dialog) => {
      // The form scrolls by itself, so the page's own width says nothing about it.
      const hidden = await dialog.evaluate(
        (form: { scrollWidth: number; clientWidth: number }) => form.scrollWidth - form.clientWidth,
      );
      expect(hidden).toBe(0);
      // The form is longer than the screen: Save is reached by scrolling, and fits whole.
      const save = dialog.getByRole('button', { name: 'Save', exact: true });
      await save.scrollIntoViewIfNeeded();
      await expect(save).toBeInViewport({ ratio: 1 });
    },
  });
  await expect(page.getByRole('main')).toContainText(`${MINUS}$19.50`);
  await expectNoSideScroll(page);
});
