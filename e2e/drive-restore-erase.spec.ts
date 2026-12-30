/** Restore on one Device and Erase All Data on one, seen from the other (#884, QB3). */
import { expect } from '@playwright/test';

import { downloadBackup, pair, startErase, startRestore } from './drive/drive-actions';
import {
  answerBox,
  checkNow,
  expectEntry,
  expectInDrive,
  expectUpToDate,
  openEntries,
  test,
} from './drive/drive-helpers';
import { addExpense } from './helpers';
import { button } from './sign-in-helpers';

test('a Restore on one Device is taken over by the other', async ({ world }) => {
  const { laptop, phone } = await pair(world);
  const file = await downloadBackup(laptop.page);
  await openEntries(laptop.page);
  await addExpense(laptop.page, { amount: '10.00', title: 'After Backup' });
  await openEntries(phone.page);
  await expectEntry(phone.page, 'After Backup');

  await expect(await startRestore(laptop.page, file)).toBeHidden({ timeout: 20_000 });
  await expect.poll(() => world.drive.named('v1-epoch').length).toBe(1);
  await openEntries(phone.page);
  await expect(async () => {
    await checkNow(phone.page);
    await expect(phone.page.getByText('Your data was restored from a Backup')).toBeVisible({
      timeout: 2000,
    });
  }).toPass({ timeout: 30_000 });
  await expect(phone.page.getByText('Shared Lunch', { exact: true })).toBeVisible();
  await expect(phone.page.getByText('After Backup', { exact: true })).toBeHidden();
  await openEntries(laptop.page);
  await expectEntry(laptop.page, 'Shared Lunch');
  await expect(laptop.page.getByText('After Backup', { exact: true })).toBeHidden();
  // Plan §10, "Safety Backup always": the Restore's and the take-over's both hold the old data.
  expect(world.drive.named('v1-backup-safety-').map((saved) => saved.text)).toEqual([
    expect.stringContaining('After Backup'),
    expect.stringContaining('After Backup'),
  ]);
});

test('Erase All Data on one, the notice on the other, Start Again', async ({ world }) => {
  const { laptop, phone } = await pair(world);
  await startErase(laptop.page);
  await expect(laptop.page.getByRole('button', { name: 'Get Started' })).toBeVisible({
    timeout: 20_000,
  });
  // Only the marker is left in Drive.
  await expect.poll(() => world.drive.names()).toEqual(['v1-epoch.json']);

  await openEntries(phone.page);
  await expect(async () => {
    await checkNow(phone.page);
    await expect(button(phone.page, 'Answer')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  const box = await answerBox(phone.page, 'Your Drive data was erased');
  await expect(phone.page.getByText('Shared Lunch', { exact: true })).toBeAttached();
  expect(world.drive.named('v1-device-')).toHaveLength(0);
  await button(box, 'Start Again').click();
  await expect(box).toBeHidden({ timeout: 20_000 });
  await expectInDrive(world.drive, 'Shared Lunch');
  await expectUpToDate(phone.page);
  await expect(button(phone.page, 'Answer')).toBeHidden();
});
