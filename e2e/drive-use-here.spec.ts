/**
 * "Use here" in a second tab while the first one is in the middle of a long action (#884, plan
 * §10): the other tab reads the job and goes on. The action ends once, with its full result.
 */
import { expect, type Page } from '@playwright/test';

import { downloadBackup, pair, startErase, startRestore } from './drive/drive-actions';
import {
  answerBox,
  checkNow,
  type Device,
  entriesInDrive,
  expectEntry,
  expectInDrive,
  expectUpToDate,
  openEntries,
  test,
} from './drive/drive-helpers';
import type { DriveStore } from './drive/drive-store';
import { addExpense } from './helpers';
import { button } from './sign-in-helpers';

/** A second tab of the Device takes it over; the first is parked. */
async function useHere({ context, page }: Device): Promise<Page> {
  const second = await context.newPage();
  await second.goto('/');
  await button(second, 'Use here').click();
  await expect(
    page.getByRole('heading', { name: 'Exospine is open in another tab' }),
  ).toBeVisible();
  return second;
}

const reasons = (drive: DriveStore) =>
  drive
    .named('v1-backup-safety-')
    .map((file) => file.properties.reason)
    .sort();

const markers = (drive: DriveStore) =>
  drive.named('v1-epoch').map((file) => JSON.parse(file.text) as unknown);

test('"Use here" during a Restore: the other tab finishes it once', async ({ world }) => {
  const { laptop, phone } = await pair(world);
  const file = await downloadBackup(laptop.page);
  await openEntries(laptop.page);
  await addExpense(laptop.page, { amount: '10.00', title: 'After Backup' });
  await openEntries(phone.page);
  await expectEntry(phone.page, 'After Backup');
  await expectUpToDate(laptop.page);

  // Held: the upload of the restored data, after this Device was replaced.
  // The laptop's file is the first one made.
  const own = world.drive
    .named('v1-device-')
    .slice(0, 1)
    .map((saved) => saved.name);
  const hold = world.drive.holdNext((op, name) => op === 'update' && own.includes(name));
  await startRestore(laptop.page, file);
  await hold.reached;
  expect(world.drive.named('v1-epoch')).toHaveLength(0);
  const second = await useHere(laptop);
  hold.release();

  await expect.poll(() => world.drive.named('v1-epoch').length, { timeout: 30_000 }).toBe(1);
  await openEntries(second);
  await expectEntry(second, 'Shared Lunch');
  await expect(second.getByText('Shared Lunch', { exact: true })).toHaveCount(1);
  await expect(second.getByText('After Backup', { exact: true })).toBeHidden();
  await openEntries(phone.page);
  await expect(async () => {
    await checkNow(phone.page);
    await expect(phone.page.getByText('Your data was restored from a Backup')).toBeVisible({
      timeout: 2000,
    });
  }).toPass({ timeout: 30_000 });
  await expect(phone.page.getByText('Shared Lunch', { exact: true })).toHaveCount(1);
  await expect(phone.page.getByText('After Backup', { exact: true })).toBeHidden();

  await expectUpToDate(second);
  await expectUpToDate(phone.page);
  expect(reasons(world.drive)).toEqual(['restore', 'take-over']);
  // Plan §10: the Restore raises the epoch once and erases nothing.
  expect(markers(world.drive)).toMatchObject([{ epoch: 1, erasedEpoch: 0 }]);
  // Plan §10, "Safety Backup always": both hold the data from before it was replaced.
  expect(world.drive.named('v1-backup-safety-').map((saved) => saved.text)).toEqual([
    expect.stringContaining('After Backup'),
    expect.stringContaining('After Backup'),
  ]);
  expect(entriesInDrive(world.drive)).toEqual([[['Shared Lunch', 4250]], [['Shared Lunch', 4250]]]);
});

test('"Use here" during Erase All Data: the other tab finishes it', async ({ world }) => {
  const { laptop, phone } = await pair(world);
  const hold = world.drive.holdNext((op) => op === 'delete');
  await startErase(laptop.page);
  await hold.reached;
  // Half way: the marker is written, one file is gone, another is still there.
  expect(world.drive.named('v1-epoch')).toHaveLength(1);
  expect(world.drive.named('v1-device-')).toHaveLength(1);
  const second = await useHere(laptop);
  hold.release();

  await expect(second.getByRole('button', { name: 'Get Started' })).toBeVisible({
    timeout: 30_000,
  });
  await expect.poll(() => world.drive.names()).toEqual(['v1-epoch.json']);

  await openEntries(phone.page);
  await expect(async () => {
    await checkNow(phone.page);
    await expect(button(phone.page, 'Answer')).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 30_000 });
  const box = await answerBox(phone.page, 'Your Drive data was erased');
  await expect(phone.page.getByText('Shared Lunch', { exact: true })).toHaveCount(1);
  expect(world.drive.names()).toEqual(['v1-epoch.json']);
  await button(box, 'Start Again').click();
  await expect(box).toBeHidden({ timeout: 20_000 });
  await expectInDrive(world.drive, 'Shared Lunch');
  await expectUpToDate(phone.page);
  expect(entriesInDrive(world.drive)).toEqual([[['Shared Lunch', 4250]]]);
  // Plan §10: an erase writes old epoch + 1 in both.
  expect(markers(world.drive)).toMatchObject([{ epoch: 1, erasedEpoch: 1 }]);

  await second.reload();
  await expect(second.getByRole('button', { name: 'Get Started' })).toBeVisible();
});
