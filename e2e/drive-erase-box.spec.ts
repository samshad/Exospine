// The function handed to `evaluate` runs in the page.
/// <reference lib="dom" />
/** The Erase All Data box of a tied Device in a real layout (story 31 of #33, plan §11 Texts). */
import { readFile } from 'node:fs/promises';

import { expect, type Locator, type Page } from '@playwright/test';

import { openErase, pair } from './drive/drive-actions';
import { test } from './drive/drive-helpers';
import { button } from './sign-in-helpers';

const sideways = (part: Locator) => part.evaluate((node) => node.scrollWidth - node.clientWidth);

/** Neither the page nor the box scrolls sideways, and every button of the box is 44 px high. */
async function fits(page: Page, box: Locator) {
  expect(await sideways(page.locator('html')), 'the page').toBeLessThanOrEqual(0);
  expect(await sideways(box), 'the box').toBeLessThanOrEqual(0);
  // Left out: the corner "Close", the shared dialog cross, which is older than this change.
  const names = (await box.getByRole('button').allTextContents()).filter((one) => one !== 'Close');
  expect(names).toEqual(['Download a Backup', 'Cancel', 'Erase All Data']);
  for (const name of names) {
    expect((await button(box, name).boundingBox())?.height, name).toBeGreaterThanOrEqual(44);
  }
}

test('the Erase All Data box fits, and its Backup holds the Entry', async ({ world }) => {
  const { laptop } = await pair(world);
  const { page } = laptop;
  const box = await openErase(page);
  const offer = button(box, 'Download a Backup');
  await expect(offer).toBeVisible();

  for (const width of [1280, 360, 320]) {
    await page.setViewportSize({ width, height: 720 });
    // The box may still be moving into place.
    await expect(() => fits(page, box), `at ${String(width)} px`).toPass({ timeout: 5000 });
  }

  const download = page.waitForEvent('download');
  await offer.click();
  const saved = JSON.parse(await readFile(await (await download).path(), 'utf8')) as {
    data: { entries: { title: string; amount: number }[] };
  };
  expect(saved.data.entries.map(({ title, amount }) => [title, amount])).toEqual([
    ['Shared Lunch', 4250],
  ]);
  await expect(box).toBeVisible();
  await expect(box.getByLabel('Type ERASE to confirm')).toHaveValue('ERASE');
});
