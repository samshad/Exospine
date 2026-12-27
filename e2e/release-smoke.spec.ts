import { expect, test } from '@playwright/test';

import { addExpense, finishFirstRun } from './helpers';

test('starts, saves, reloads and opens offline', async ({ page, context }) => {
  const response = await page.goto('/');
  // Served with public/_headers, as on Cloudflare.
  expect(response?.headers()['content-security-policy']).toContain("default-src 'none'");
  // A real text file, not the app shell that an unknown address gets.
  const robots = await page.request.get('/robots.txt');
  expect(robots.headers()['content-type']).toMatch(/^text\/plain/);
  expect((await robots.text()).split(/\r?\n/)).toEqual(['User-agent: *', 'Allow: /', '']);
  await finishFirstRun(page, 'USD');

  await addExpense(page, { amount: '12.34' });
  await expect(page.getByText('$12.34').first()).toBeVisible();

  // The service worker takes over only a page that loads after it is active, so wait before the
  // reload. Not with `waitForFunction`: it polls with `eval` in the page, which our policy blocks.
  await page.evaluate('navigator.serviceWorker.ready.then(() => true)');
  await page.reload();
  await expect(page.getByText('$12.34').first()).toBeVisible();
  expect(await page.evaluate('navigator.serviceWorker.controller !== null')).toBe(true);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByText('$12.34').first()).toBeVisible();

  await page.goto('/accounts');
  await expect(page.getByRole('heading', { name: 'Accounts', exact: true })).toBeVisible();
});
