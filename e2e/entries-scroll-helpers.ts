import { expect, type Locator, type Page } from '@playwright/test';

import { finishFirstRun } from './helpers';

export const PHONE = { width: 360, height: 740 };
export const DESKTOP = { width: 1280, height: 800 };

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

export const tab = (page: Page, name: string) =>
  page.getByRole('navigation', { name: 'Workspaces' }).getByRole('link', { name });

export async function tapTab(page: Page, name: string): Promise<void> {
  await tab(page, name).click();
  await expect(tab(page, name)).toHaveAttribute('aria-current', 'page');
}

/** A first run, and `count` Entries brought in from a bank file. */
export async function startWithEntries(page: Page, count: number): Promise<void> {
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
export const pageAt = (page: Page) => page.evaluate('Math.round(scrollY)');

/** How far down the page and the list inside Entries are. */
export const places = (page: Page) =>
  page.evaluate(
    `[Math.round(scrollY), Math.round(document.querySelector('main div.overflow-auto')?.scrollTop ?? -1)]`,
  );

/** The mouse wheel over the point `y` down the middle of the window. */
export async function wheel(page: Page, y: number, by: number): Promise<void> {
  await page.mouse.move((page.viewportSize()?.width ?? 0) / 2, y);
  await page.mouse.wheel(0, by);
}

export const listAt = (page: Page) =>
  page.evaluate(`document.querySelector('main div.overflow-auto')?.scrollTop ?? 0`);

/** Scrolls the list inside and then the page around it, as a person does; answers where both stand. */
export async function scrollEntries(page: Page, pageBy = 150): Promise<unknown> {
  await expect(page.getByRole('button', { name: /Shop/ }).first()).toBeVisible();
  // The wheel again while the list is at its top: its rows may still be coming in.
  await expect
    .poll(async () => {
      const at = await listAt(page);
      if (at === 0) await wheel(page, 600, 1500);
      return at;
    })
    .toBeGreaterThan(1000);
  await wheel(page, 150, pageBy);
  await expect.poll(() => pageAt(page)).toBe(pageBy);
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

/** A press where the thing stands. Playwright's own click may scroll the page first. */
export async function pressInPlace(page: Page, target: Locator): Promise<void> {
  await expect(target).toBeInViewport({ ratio: 1 });
  const at = await target.boundingBox();
  if (at === null) throw new Error('nothing to press');
  await page.mouse.click(at.x + at.width / 2, at.y + at.height / 2);
}
