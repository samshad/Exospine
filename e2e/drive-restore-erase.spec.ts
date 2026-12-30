/** Restore on one Device and Erase All Data on one, seen from the other (#884, QB3). */
import { expect, type Page } from '@playwright/test';

import {
  answerBox,
  checkNow,
  connect,
  type Device,
  expectEntry,
  expectInDrive,
  expectUpToDate,
  openEntries,
  setUp,
  test,
  type World,
} from './drive/drive-helpers';
import { addExpense } from './helpers';
import { button, newEmail } from './sign-in-helpers';

/** Two Devices that hold "Shared Lunch" and are both tied. */
async function pair(world: World): Promise<{ laptop: Device; phone: Device }> {
  const email = newEmail();
  const laptop = await world.device({ acceptDownloads: true });
  await setUp(laptop.page, 'Shared Lunch');
  await connect(laptop.page, email);
  await expectInDrive(world.drive, 'Shared Lunch');
  const phone = await world.device();
  await setUp(phone.page);
  await connect(phone.page, email);
  await openEntries(phone.page);
  await expectEntry(phone.page, 'Shared Lunch');
  await expectUpToDate(phone.page);
  return { laptop, phone };
}

async function downloadBackup(page: Page): Promise<string> {
  await expectUpToDate(page);
  const download = page.waitForEvent('download');
  await button(page, 'Download Backup now').click();
  return (await download).path();
}

async function restore(page: Page, file: string): Promise<void> {
  await expectUpToDate(page);
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Restore from a file').click();
  await (await chooser).setFiles(file);
  const box = page.getByRole('dialog');
  await expect(box).toContainText('This also replaces the data on your other devices.');
  await box.getByLabel('Type RESTORE to confirm').fill('RESTORE');
  await box.getByRole('button', { name: /^Restore/ }).click();
  await expect(box).toBeHidden({ timeout: 20_000 });
}

test('a Restore on one Device is taken over by the other', async ({ world }) => {
  const { laptop, phone } = await pair(world);
  const file = await downloadBackup(laptop.page);
  await openEntries(laptop.page);
  await addExpense(laptop.page, { amount: '10.00', title: 'After Backup' });
  await openEntries(phone.page);
  await expectEntry(phone.page, 'After Backup');

  await restore(laptop.page, file);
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
  const safety = world.drive.named('v1-backup-safety-').map((saved) => saved.text);
  expect(safety.filter((text) => text.includes('After Backup')).length).toBeGreaterThan(0);
});

test('Erase All Data on one, the notice on the other, Start Again', async ({ world }) => {
  const { laptop, phone } = await pair(world);
  await laptop.page.goto('/settings');
  await button(laptop.page, 'Erase All Data').click();
  const erase = laptop.page.getByRole('dialog', { name: 'Erase All Data' });
  await erase.getByLabel('Type ERASE to confirm').fill('ERASE');
  await button(erase, 'Erase All Data').click();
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
