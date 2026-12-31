import { expect, type Page, test } from '@playwright/test';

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

test.describe.configure({ mode: 'parallel' });

/** A string: these tests are typed without the DOM. Every row that is whole inside the list. */
const WHOLE_ROWS = `(() => {
  const list = document.querySelector('main div.overflow-auto');
  if (list === null) return [];
  const box = list.getBoundingClientRect();
  const bottom = Math.min(box.bottom, innerHeight);
  return [...list.querySelectorAll('button')]
    .map((row) => ({ name: /Shop \\d+/.exec(row.textContent)?.[0], at: row.getBoundingClientRect() }))
    .filter(({ name, at }) => name !== undefined && at.top >= box.top && at.bottom <= bottom)
    .map(({ name, at }) => ({ name, top: Math.round(at.top) }));
})()`;

interface Row {
  name: string;
  top: number;
}

const wholeRows = (page: Page) => page.evaluate<Row[]>(WHOLE_ROWS);

/** The row a person reads in the middle of the list. */
async function middleRow(page: Page): Promise<Row> {
  const rows = await wholeRows(page);
  const row = rows[Math.floor(rows.length / 2)];
  if (row === undefined) throw new Error('no row on the screen');
  return row;
}

/** The same row stands at the same height, to the pixel or one beside it. */
async function expectSameRow(page: Page, row: Row, after: string): Promise<void> {
  await expect
    .soft(async () => {
      const now = (await wholeRows(page)).find(({ name }) => name === row.name);
      expect(Math.abs((now?.top ?? Infinity) - row.top)).toBeLessThanOrEqual(1);
    }, `${row.name} stands where it was after ${after}`)
    .toPass({ timeout: 5000 });
}

/**
 * Looks at each drawn frame for a second, and at least 30 of them on a slow machine: how far the
 * page and the list inside went from where they stood, at most. Not `requestIdleCallback`: when
 * nothing on the page needs a new frame, Chromium may never call it.
 */
const furthestMoves = (page: Page) =>
  page.evaluate<[page: number, list: number]>(`new Promise((done) => {
    const places = () =>
      [scrollY, document.querySelector('main div.overflow-auto')?.scrollTop ?? Infinity];
    const from = places();
    const furthest = [0, 0];
    const start = performance.now();
    let frames = 0;
    const look = () => {
      places().forEach((at, i) => {
        furthest[i] = Math.max(furthest[i], Math.round(Math.abs(at - from[i])));
      });
      frames += 1;
      if (frames >= 30 && performance.now() - start >= 1000) done(furthest);
      else requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  })`);

/** At the top, and not moved away again a moment later. */
async function expectStaysAtTop(page: Page): Promise<void> {
  await expect(page.getByRole('button', { name: /Shop/ }).first()).toBeVisible();
  await expect.poll(() => places(page)).toEqual([0, 0]);
  expect(await furthestMoves(page)).toEqual([0, 0]);
  expect(await places(page)).toEqual([0, 0]);
}

async function openRow(page: Page, name: string): Promise<void> {
  await pressInPlace(page, page.getByRole('button', { name: new RegExp(`${name}\\b`) }));
  await expect(page.getByRole('dialog', { name: 'Edit entry' })).toBeVisible();
}

for (const [size, name] of [
  [PHONE, 'a phone'],
  [DESKTOP, 'a desktop'],
] as const) {
  test(`Entries on ${name} keeps the row in its place`, async ({ page }) => {
    test.slow();
    await startWithEntries(page, 200);
    await page.setViewportSize(size);
    await tapTab(page, 'Entries');
    const dialog = page.getByRole('dialog');

    const closings = [
      ['Cancel', () => dialog.getByRole('button', { name: 'Cancel' }).click()],
      ['Escape', () => page.keyboard.press('Escape')],
      ['Back from the Entry', () => page.goBack()],
    ] as const;
    for (const [how, close] of closings) {
      await tapTab(page, 'Entries');
      // The jump to the top comes first, or it would undo the scroll.
      await expect.poll(() => places(page)).toEqual([0, 0]);
      await scrollEntries(page, 60);
      const row = await middleRow(page);
      await openRow(page, row.name);
      await close();
      await expect(dialog).toBeHidden();
      await expectSameRow(page, row, how);
    }

    await tapTab(page, 'Overview');
    await tapTab(page, 'Entries');
    await scrollEntries(page, 60);
    let row = await middleRow(page);
    await page.reload();
    await expectSameRow(page, row, 'Reload');
    if (size === DESKTOP) {
      // The tabs are above the page here: a person scrolls up to them.
      await wheel(page, 150, -60);
      await expect.poll(() => pageAt(page)).toBe(0);
      row = await middleRow(page);
    }
    await pressInPlace(page, tab(page, 'Overview'));
    await expect(page).toHaveURL(/overview/);
    await page.goBack();
    await expectSameRow(page, row, 'Back');
    await page.goBack();
    await expect(page).toHaveURL(/overview/);
    await page.goForward();
    await expectSameRow(page, row, 'Forward');

    // A tap still opens the page at the top: on its own tab, and from another Workspace.
    await pressInPlace(page, tab(page, 'Entries'));
    await expectStaysAtTop(page);
    // On a desktop only the list: the tabs are above the page and must stay on the screen.
    await scrollEntries(page, size === DESKTOP ? 0 : 60);
    await pressInPlace(page, tab(page, 'Overview'));
    await expect(page).toHaveURL(/overview/);
    await tapTab(page, 'Entries');
    await expectStaysAtTop(page);
  });
}

test('Entries stands at its end after its last Entries are deleted from their form', async ({
  page,
}) => {
  await startWithEntries(page, 60);
  await tapTab(page, 'Entries');
  const fromEnd = `(() => {
    const list = document.querySelector('main div.overflow-auto');
    // An empty list is always at its end.
    if (list === null || list.scrollTop < 500) return Infinity;
    return Math.round(list.scrollHeight - list.clientHeight - list.scrollTop);
  })()`;
  const toEnd = () =>
    expect
      .poll(async () => {
        await wheel(page, 500, 3000);
        return page.evaluate(fromEnd);
      })
      .toBeLessThanOrEqual(1);
  await toEnd();
  for (let n = 0; n < 2; n += 1) {
    await expect.poll(() => wholeRows(page)).not.toEqual([]);
    const last = (await wholeRows(page)).at(-1);
    if (last === undefined) throw new Error('no row on the screen');
    await openRow(page, last.name);
    const dialog = page.getByRole('dialog');
    // For half a second after a delete, the app takes no new press on the same spot.
    await expect(async () => {
      if (await dialog.isVisible())
        await dialog.getByRole('button', { name: 'Delete' }).click({ timeout: 700 });
      await expect(dialog).toBeHidden({ timeout: 700 });
    }).toPass();
    await expect(page.getByRole('button', { name: new RegExp(`${last.name}\\b`) })).toBeHidden();
    await expect.poll(() => page.evaluate(fromEnd)).toBeLessThanOrEqual(1);
  }
});

/** Notes where the list stands at the first wheel over it, and how far all wheels ask it to go. */
const WATCH_WHEEL = `addEventListener('wheel', (event) => {
  const list = document.querySelector('main div.overflow-auto');
  if (list === null || !list.contains(event.target)) return;
  if (list.scrollHeight <= list.clientHeight) return;
  globalThis.wheeled ??= { from: list.scrollTop, by: 0 };
  globalThis.wheeled.by += event.deltaY;
}, { capture: true, passive: true });`;

test('Entries: the wheel at once after Reload wins over the kept place, and Clear forgets it', async ({
  page,
}) => {
  const keys = () =>
    page.evaluate(
      `Object.keys(sessionStorage).filter((key) => key.startsWith('page-place:')).length`,
    );
  await startWithEntries(page, 200);
  await tapTab(page, 'Entries');
  await expect(page.getByRole('button', { name: /Shop/ }).first()).toBeVisible();
  // Nothing is kept for a page at the top.
  expect(await keys()).toBe(0);
  await scrollEntries(page);
  await expect.poll(keys).toBeGreaterThan(0);

  await page.addInitScript(WATCH_WHEEL);
  await page.reload({ waitUntil: 'commit' });
  const wheeled = () => page.evaluate<{ from: number; by: number } | null>('globalThis.wheeled');
  await expect
    .poll(
      async () => {
        await wheel(page, 600, 30);
        return (await wheeled())?.by ?? 0;
      },
      { intervals: [10] },
    )
    .toBeGreaterThanOrEqual(300);
  // The place, if it came back, came before the wheel: from there on only the wheel moves the list.
  await expect
    .poll(async () => {
      const seen = await wheeled();
      if (seen === null) return Infinity;
      return Math.abs(Number(await listAt(page)) - seen.from - seen.by);
    })
    .toBeLessThan(60);
  const rested = Number(await listAt(page));
  const [, listMoved] = await furthestMoves(page);
  expect(listMoved).toBeLessThan(60);
  expect(Math.abs(Number(await listAt(page)) - rested)).toBeLessThan(60);

  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Clear This Device' }).click();
  await page.getByLabel('Type CLEAR to confirm').fill('CLEAR');
  await page.getByRole('dialog').getByRole('button', { name: 'Clear This Device' }).click();
  await expect(page.getByRole('heading', { name: /Welcome to Exospine/ })).toBeVisible();
  expect(await keys()).toBe(0);
});
