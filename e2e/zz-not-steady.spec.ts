import { expect, test } from '@playwright/test';

test('browser test that fails about 1 in 5 times', async ({ page }) => {
  await page.goto('/');
  expect(Math.random()).toBeGreaterThan(0.2);
});
