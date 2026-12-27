import { expect, type Page, test } from '@playwright/test';

import { addExpense, expectBalance, finishFirstRun, MINUS } from './helpers';

/** A Parked Tab shows the offer and none of the app. */
async function expectParked(page: Page): Promise<void> {
  await expect(
    page.getByRole('heading', { name: 'Exospine is open in another tab' }),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Use here' })).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Workspaces' })).toBeHidden();
}

test('the second tab takes over the same data', async ({ page, context }) => {
  await page.goto('/');
  await finishFirstRun(page, 'USD');
  await addExpense(page, { amount: '42.50', title: 'Tab A Lunch' });
  await expect(page.getByText('Tab A Lunch')).toBeVisible();
  await expectBalance(page, 'Cash', `${MINUS}$42.50`);

  const second = await context.newPage();
  await second.goto('/');
  await expectParked(second);
  await second.getByRole('button', { name: 'Use here' }).click();
  await expectParked(page);
  // It opens the database file the first tab held: the app, and no Storage Failure.
  await expect(second.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await expect(second.getByRole('heading', { name: /can't open its storage/ })).toBeHidden();
  await expectBalance(second, 'Cash', `${MINUS}$42.50`);

  await addExpense(second, { amount: '10.00', title: 'Tab B Coffee' });
  await second.reload();
  await expect(second.getByText('Tab A Lunch')).toBeVisible();
  await expect(second.getByText('Tab B Coffee')).toBeVisible();
  await expectBalance(second, 'Cash', `${MINUS}$52.50`);
});
