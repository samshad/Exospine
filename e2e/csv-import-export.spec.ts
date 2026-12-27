import { readFile } from 'node:fs/promises';

import { expect, type Page, test } from '@playwright/test';

import { finishFirstRun, openWorkspace } from './helpers';

const BANK_CSV = `Date,Description,Amount
2026-02-01,Corner Bakery,-8.75
2026-02-02,Client Deposit,500.00
2026-02-03,"=1+1 Coffee",-4.25`;

/** Page errors, console errors and blocked-by-policy events, listened for from the first load. */
async function watchErrors(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  // As a string: these tests are typed without the DOM.
  await page.addInitScript(`addEventListener('securitypolicyviolation', (event) => {
    console.error('securitypolicyviolation ' + event.violatedDirective + ' ' + event.blockedURI);
  })`);
  return errors;
}

test('a bank CSV comes in and the full ledger goes out, inside the policy', async ({ page }) => {
  const errors = await watchErrors(page);
  await page.goto('/');
  await finishFirstRun(page, 'USD');

  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: /Data & Backup/ }).click();
  await page.getByRole('link', { name: 'Import CSV' }).click();
  await page.getByLabel('Choose CSV file').setInputFiles({
    name: 'bank.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(BANK_CSV),
  });
  await expect(page.getByRole('heading', { name: 'Map Bank Columns' })).toBeVisible();
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(page.getByTestId('count-entries-to-save')).toHaveText('3');
  await page.getByRole('button', { name: 'Confirm Import' }).click();
  await expect(page.getByRole('heading', { name: 'Import Complete' })).toBeVisible();

  await openWorkspace(page, 'Entries');
  await expect(page.getByText('=1+1 Coffee')).toBeVisible();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: /Data & Backup/ }).click();
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export Full Ledger CSV' }).click();
  const csv = await readFile(await (await download).path(), 'utf8');
  const lines = csv.split('\r\n');
  // Each row of the file with its own amount. The third is guarded, so that a spreadsheet does not
  // run it as a formula.
  for (const [title, amount] of [
    ['Corner Bakery', '-8.75'],
    ['Client Deposit', '500.00'],
    ["'=1+1 Coffee", '-4.25'],
  ] as const) {
    expect(lines.find((line) => line.includes(`,${title},`))).toContain(`,${amount},`);
  }

  expect(errors).toEqual([]);
});
