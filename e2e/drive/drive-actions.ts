/** Two tied Devices, and the two actions that replace or remove their data. */
import { expect, type Page } from '@playwright/test';

import { button, newEmail } from '../sign-in-helpers';
import {
  connect,
  type Device,
  expectEntry,
  expectInDrive,
  expectUpToDate,
  openEntries,
  setUp,
  type World,
} from './drive-helpers';

/** Two Devices that hold "Shared Lunch" and are both tied. */
export async function pair(world: World): Promise<{ laptop: Device; phone: Device }> {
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

export async function downloadBackup(page: Page): Promise<string> {
  await expectUpToDate(page);
  const download = page.waitForEvent('download');
  await button(page, 'Download Backup now').click();
  return (await download).path();
}

/** Presses "Restore" in the box of a tied Device and returns the box, without waiting. */
export async function startRestore(page: Page, file: string) {
  await expectUpToDate(page);
  const chooser = page.waitForEvent('filechooser');
  await button(page, 'Restore from a file').click();
  await (await chooser).setFiles(file);
  const box = page.getByRole('dialog');
  await expect(box).toContainText('This also replaces the data on your other devices.');
  await box.getByLabel('Type RESTORE to confirm').fill('RESTORE');
  await box.getByRole('button', { name: /^Restore/ }).click();
  return box;
}

/** The Erase All Data box, open, with ERASE typed and not yet pressed. */
export async function openErase(page: Page) {
  await page.goto('/settings');
  await button(page, 'Erase All Data').click();
  const box = page.getByRole('dialog', { name: 'Erase All Data' });
  await box.getByLabel('Type ERASE to confirm').fill('ERASE');
  return box;
}

export async function startErase(page: Page): Promise<void> {
  await button(await openErase(page), 'Erase All Data').click();
}
