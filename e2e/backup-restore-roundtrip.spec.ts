import { expect, type Page, test } from '@playwright/test';

import { expectBalance, finishFirstRun, openWorkspace } from './helpers';

async function addSavingsAccount(page: Page): Promise<void> {
  await openWorkspace(page, 'Accounts');
  await page.getByRole('link', { name: 'Add Account' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('Savings');
  await dialog.getByLabel('Current balance (optional)').fill('1000.00');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function addTransfer(page: Page): Promise<void> {
  await openWorkspace(page, 'Entries');
  await page.getByRole('link', { name: 'New Entry' }).first().click();
  const dialog = page.getByRole('dialog', { name: 'New entry' });
  await dialog.getByRole('tab', { name: 'Transfer' }).click();
  await dialog.getByRole('combobox', { name: 'From' }).click();
  await page.getByRole('option', { name: /Savings/ }).click();
  await dialog.getByRole('combobox', { name: 'To' }).click();
  await page.getByRole('option', { name: /Cash/ }).click();
  await dialog.getByLabel('Amount').fill('250.00');
  await dialog.getByRole('button', { name: 'Save', exact: true }).click();
  await expect(dialog).toBeHidden();
}

async function openSettings(page: Page): Promise<void> {
  await page.getByRole('link', { name: 'Settings' }).click();
}

async function openDataBackup(page: Page): Promise<void> {
  await openSettings(page);
  await page.getByRole('link', { name: /Data & Backup/ }).click();
}

test('a Backup file brings the data back after Clear This Device', async ({ page }, testInfo) => {
  await page.goto('/');
  await finishFirstRun(page, 'CAD');
  await addSavingsAccount(page);
  await addTransfer(page);
  await expectBalance(page, 'Savings', '$750.00');

  await openDataBackup(page);
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download Backup now' }).click();
  const file = testInfo.outputPath('backup.json');
  await (await download).saveAs(file);

  await openSettings(page);
  await page.getByRole('button', { name: 'Clear This Device' }).click();
  await page.getByLabel('Type CLEAR to confirm').fill('CLEAR');
  await page.getByRole('dialog').getByRole('button', { name: 'Clear This Device' }).click();
  await expect(page.getByRole('heading', { name: /Welcome to Exospine/ })).toBeVisible();

  // Another Main Currency than the file's, which the restore has to replace.
  await finishFirstRun(page, 'USD');
  await openDataBackup(page);
  await page.getByLabel('Restore backup file').setInputFiles(file);
  const confirm = page.getByRole('dialog', { name: 'Restore from Backup?' });
  await confirm.getByLabel('Type RESTORE to confirm').fill('RESTORE');
  await confirm.getByRole('button', { name: 'Restore', exact: true }).click();
  await expect(page.getByText('Backup restored').first()).toBeVisible();

  await page.reload();
  await expectBalance(page, 'Cash', '$250.00 CAD');
  await expectBalance(page, 'Savings', '$750.00 CAD');
  await openWorkspace(page, 'Entries');
  await expect(page.getByRole('button', { name: /Savings → Cash.*\$250\.00 CAD/ })).toBeVisible();
  // The file's synced settings replaced the ones chosen at the second first run.
  await openSettings(page);
  await page.getByRole('link', { name: /Formatting & Regional/ }).click();
  await expect(page.getByRole('radio', { name: /CAD/ })).toBeChecked();
});
