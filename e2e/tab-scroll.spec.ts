import { expect, type Page, test } from '@playwright/test';

import { finishFirstRun } from './helpers';

const PHONE = { width: 360, height: 740 };
const DESKTOP = { width: 1280, height: 800 };
const SEARCH = 'Search by name, note, account, or category…';

// Each test has its own page and database, so they can run side by side.
test.describe.configure({ mode: 'parallel' });

/** `count` expenses named `Shop n`, half in this month and half in the month before. */
function bankCsv(count: number): string {
  const now = new Date();
  const months = [0, 1].map((back) => {
    const day = new Date(now.getFullYear(), now.getMonth() - back, 1);
    return `${String(day.getFullYear())}-${String(day.getMonth() + 1).padStart(2, '0')}`;
  });
  const rows = Array.from(
    { length: count },
    (_, i) => `${months[i % 2] ?? ''}-01,Shop ${String(i)},-${String(i + 1)}.00`,
  );
  return ['Date,Description,Amount', ...rows].join('\n');
}

const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name });

async function tapTab(page: Page, name: string): Promise<void> {
  await tab(page, name).click();
  await expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
}

/** A first run, and `count` Entries brought in from a bank file. */
async function startWithEntries(page: Page, count: number): Promise<void> {
  await page.setViewportSize(PHONE);
  await page.goto('/');
  await finishFirstRun(page, 'USD');
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('link', { name: /Data & Backup/ }).click();
  await page.getByRole('link', { name: 'Import CSV' }).click();
  await page.getByLabel('Choose CSV file').setInputFiles({
    name: 'bank.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(bankCsv(count)),
  });
  await page.getByRole('button', { name: 'Continue' }).click();
  await page.getByRole('button', { name: 'Confirm Import' }).click();
  await expect(page.getByRole('heading', { name: 'Import Complete' })).toBeVisible();
}

/** How far down the page is. A string: these tests are typed without the DOM. */
const pageAt = (page: Page) => page.evaluate('Math.round(scrollY)');

/** How far down the page and the list inside Entries are. */
const places = (page: Page) =>
  page.evaluate(
    `[Math.round(scrollY), Math.round(document.querySelector('main div.overflow-auto')?.scrollTop ?? -1)]`,
  );

/** The mouse wheel over the point `y` down the middle of the window. */
async function wheel(page: Page, y: number, by: number): Promise<void> {
  await page.mouse.move((page.viewportSize()?.width ?? 0) / 2, y);
  await page.mouse.wheel(0, by);
}

const listAt = (page: Page) =>
  page.evaluate(`document.querySelector('main div.overflow-auto')?.scrollTop ?? 0`);

/** Scrolls the list inside and then the page around it, as a person does; answers where both stand. */
async function scrollEntries(page: Page): Promise<unknown> {
  await expect(page.getByRole('button', { name: /Shop/ }).first()).toBeVisible();
  // The wheel again while the list is at its top: its rows may still be coming in.
  await expect
    .poll(async () => {
      const at = await listAt(page);
      if (at === 0) await wheel(page, 600, 1500);
      return at;
    })
    .toBeGreaterThan(1000);
  await wheel(page, 150, 150);
  await expect.poll(() => pageAt(page)).toBe(150);
  // The list's rows are measured as they come in: wait until two looks agree.
  let last: unknown;
  await expect
    .poll(async () => {
      const before = String(last);
      last = await places(page);
      return String(last) === before;
    })
    .toBe(true);
  return last;
}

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
  await tapTab(page, 'Entries');
  await expect.poll(() => places(page)).toEqual([0, 0]);
  await page.goBack();
  await expect(page).toHaveURL(/side=expense/);
  await expect.poll(() => pageAt(page)).toBe(left);
});

test('from a scrolled Overview or Accounts, Entries opens with the search field on the screen', async ({
  page,
}) => {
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
  await tapTab(page, 'Reports');
  await expect.poll(() => pageAt(page)).toBe(0);

  await scrollTo150();
  const shown = await page.getByRole('tabpanel').innerText();
  await previous.click();
  await expect.poll(() => page.getByRole('tabpanel').innerText()).not.toBe(shown);
  await expect(page.getByText(/Shop 1\b/).first()).toBeAttached();
  expect(await pageAt(page)).toBe(150);
});
