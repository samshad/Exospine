import { expect, test } from '@playwright/test';

import {
  DESKTOP,
  listAt,
  pageAt,
  PHONE,
  places,
  pressInPlace,
  scrollEntries,
  startWithEntries,
  tab,
  tapTab,
  wheel,
} from './entries-scroll-helpers';

const SEARCH = 'Search by name, note, account, or category…';

// Each test has its own page and database, so they can run side by side.
test.describe.configure({ mode: 'parallel' });

test('Entries: a tap on its own tab moves the page and the list to the top', async ({ page }) => {
  await startWithEntries(page, 200);
  await tapTab(page, 'Entries');
  await scrollEntries(page);
  await tapTab(page, 'Entries');
  await expect.poll(() => places(page)).toEqual([0, 0]);
});

test('Entries: Back to a filtered list keeps the place of the list', async ({ page }) => {
  await startWithEntries(page, 200);
  await tapTab(page, 'Entries');
  await page.getByRole('radio', { name: 'Expense' }).click();
  await expect(page).toHaveURL(/side=expense/);
  await scrollEntries(page);
  const left = await listAt(page);
  expect(left).toBeGreaterThan(1000);
  await tapTab(page, 'Entries');
  await expect.poll(() => places(page)).toEqual([0, 0]);
  await page.goBack();
  await expect(page).toHaveURL(/side=expense/);
  await expect.poll(() => listAt(page)).toBe(left);
});

test('Entries: Reload keeps the place of the page and of the list', async ({ page }) => {
  await startWithEntries(page, 200);
  await tapTab(page, 'Entries');
  const left = await scrollEntries(page);
  await page.reload();
  await expect.poll(() => places(page)).toEqual(left);
});

test('Entries: after Overview, Back keeps the place of the page and of the list', async ({
  page,
}) => {
  await startWithEntries(page, 200);
  await tapTab(page, 'Entries');
  const left = await scrollEntries(page);
  await tapTab(page, 'Overview');
  await page.goBack();
  await expect.poll(() => places(page)).toEqual(left);
});

test('Entries: after its own tab, Back to a filtered list keeps the place of the page', async ({
  page,
}) => {
  await startWithEntries(page, 200);
  await tapTab(page, 'Entries');
  await page.getByRole('radio', { name: 'Expense' }).click();
  await expect(page).toHaveURL(/side=expense/);
  await scrollEntries(page);
  const left = await pageAt(page);
  await pressInPlace(page, tab(page, 'Entries'));
  await expect.poll(() => places(page)).toEqual([0, 0]);
  await page.goBack();
  await expect(page).toHaveURL(/side=expense/);
  await expect.poll(() => pageAt(page)).toBe(left);
});

test('from a scrolled Overview or Accounts, Entries opens with the search field on the screen', async ({
  page,
}) => {
  test.slow();
  await startWithEntries(page, 20);
  // Enough Accounts that their page is longer than a desktop window.
  await tapTab(page, 'Accounts');
  for (let n = 1; n <= 9; n += 1) {
    await page.getByRole('link', { name: 'Add Account' }).first().click();
    const dialog = page.getByRole('dialog', { name: 'Add account' });
    await dialog.getByLabel('Name').fill(`Card ${String(n)}`);
    await dialog.getByRole('button', { name: 'Save' }).click();
    await expect(dialog).toBeHidden();
  }

  for (const size of [PHONE, DESKTOP]) {
    await page.setViewportSize(size);
    for (const from of ['Overview', 'Accounts']) {
      await tapTab(page, from);
      // The wheel again until the page has grown tall enough to take it.
      await expect
        .poll(async () => {
          await wheel(page, size.height / 2, 2000);
          return pageAt(page);
        })
        .toBeGreaterThan(100);
      await tapTab(page, 'Entries');
      await expect(page.getByRole('textbox', { name: SEARCH })).toBeInViewport({ ratio: 1 });
    }
  }
});

test('Reports: after a tap on its tab, a month step does not move the page', async ({ page }) => {
  await startWithEntries(page, 60);
  await tapTab(page, 'Reports');
  const previous = page.getByRole('button', { name: 'Previous month' });
  await expect(previous).toBeVisible();
  const scrollTo150 = async () => {
    await expect
      .poll(async () => {
        if ((await pageAt(page)) === 0) await wheel(page, 500, 150);
        return pageAt(page);
      })
      .toBe(150);
  };
  await scrollTo150();
  const panel = page.getByRole('tabpanel');
  const shown = await panel.innerText();
  const stepBack = async () => {
    await previous.click();
    await expect.poll(() => panel.innerText()).not.toBe(shown);
    await expect(page.getByText(/Shop 1\b/).first()).toBeAttached();
  };
  await tapTab(page, 'Reports');
  await expect.poll(() => pageAt(page)).toBe(0);

  await scrollTo150();
  // A slow phone, and a month not opened before: it takes a while to load (#958).
  const device = await page.context().newCDPSession(page);
  await device.send('Emulation.setCPUThrottlingRate', { rate: 6 });
  await page.evaluate(
    `window.placesSeen = []; addEventListener('scroll', () => placesSeen.push(Math.round(scrollY)))`,
  );
  await stepBack();
  // Two frames later the new month is drawn and any move it caused has been told.
  await page.evaluate('new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))');
  expect(await pageAt(page)).toBe(150);
  // Nor did it move and come back while the month loaded.
  const seen = await page.evaluate<number[]>('placesSeen');
  expect(seen.filter((at) => at !== 150)).toEqual([]);
});
