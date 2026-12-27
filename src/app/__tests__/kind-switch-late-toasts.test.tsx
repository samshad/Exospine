/** What the screen says of a Kind switch that a filed return forbids after the press (#738). */
import { categorySeed, entrySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { KEPT_LINE, openKeptApp } from './helpers/kept-app';
import { BUSINESS_SEED, sale, TAX_ON } from './helpers/tax-entry-seed';
import { taxFiling } from './helpers/tax-filing-seed';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const WORK = 'x-work' as CategoryId;
const SEED = [
  TAX_ON,
  ...BUSINESS_SEED,
  ...categorySeed([testCategory({ id: WORK, name: 'Zed Work', kind: 'income' })]),
  ...entrySeed([sale('a', { categoryId: WORK })]),
];
const TITLE = `Can't switch "Zed Work" to Expense`;
const TEXT =
  '1 entry in this category is in a period you already filed: Q3 2026. Switching would change that return. Make a new category for new entries, or unmark that filing first.';
const NOTHING_CHANGED = /Nothing was changed/;

type App = Awaited<ReturnType<typeof openKeptApp>>;

/** Presses Save on the other Kind and says yes to the question; `name`: a new name in the same save. */
async function switchKind(app: App, before: () => unknown, name?: string) {
  const editor = await screen.findByRole('dialog', { name: 'Edit category' });
  const field = await within(editor).findByLabelText('Category name');
  if (name !== undefined) {
    await app.user.clear(field);
    await app.user.type(field, name);
  }
  await app.user.click(within(editor).getByRole('radio', { name: 'Expense' }));
  await app.user.click(within(editor).getByRole('button', { name: 'Save' }));
  const confirm = await screen.findByRole('button', { name: 'Switch to Expense' });
  await before();
  await app.user.click(confirm);
}

const open = () => openKeptApp(`/settings/categories/${WORK}`, SEED);
const stored = (app: App) => app.query(`SELECT name, kind FROM categories WHERE id = '${WORK}'`);

it.each([
  ['with the editor open', false],
  ['with the editor left', true],
])(
  'a kept switch refused later is told in a toast that names the stored Category, %s',
  async (_name, left) => {
    const app = await open();
    await switchKind(app, app.refuse, 'Zed Consulting');
    await screen.findByText(KEPT_LINE);
    if (left) {
      await app.go('/accounts');
      const discard = screen.queryByRole('button', { name: 'Discard' });
      if (discard !== null) await app.user.click(discard);
    }
    await app.meanwhile([taxFiling('q3')]);
    await app.mend();
    expect(await screen.findByText(TITLE)).toBeVisible();
    expect(screen.getByText(TEXT)).toBeVisible();
    expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    expect(screen.queryByText('Saved.')).toBeNull();
    expect(await stored(app)).toEqual([{ name: 'Zed Work', kind: 'income' }]);
    expect(app.unsavedAtNextStart()).toBe('0');
  },
);

it('the late refusal stays until the person closes it', async () => {
  const app = await open();
  await switchKind(app, app.refuse);
  await screen.findByText(KEPT_LINE);
  await app.meanwhile([taxFiling('q3')]);
  // From here the timers of the toast are fake too, so its usual time passes at once.
  vi.useFakeTimers({ shouldAdvanceTime: true });
  await app.mend();
  const title = await screen.findByText(TITLE);

  await act(() => vi.advanceTimersByTimeAsync(60_000));
  expect(title).toBeVisible();
  expect(screen.getByText(TEXT)).toBeVisible();

  await app.user.click(screen.getByRole('button', { name: 'Close toast' }));
  await waitFor(() => {
    expect(screen.queryByText(TITLE)).toBeNull();
  });
});

it('a filing the screen has not read yet refuses in the dialog of today', async () => {
  const app = await open();

  await switchKind(app, () => app.meanwhile([taxFiling('q3')]));
  const dialog = await screen.findByRole('dialog', { name: TITLE });
  expect(within(dialog).getByText(TEXT)).toBeVisible();
  expect(screen.queryByText('Saved.')).toBeNull();
  expect(await stored(app)).toEqual([{ name: 'Zed Work', kind: 'income' }]);
});

it('a switch whose check fails three times is never told as "Nothing was changed"', async () => {
  const app = await open();
  await switchKind(app, () => {
    // The plan reads the Categories three times; the reads after those are the check.
    app.failNext(50, 'FROM categories', 3);
  });
  expect(
    await screen.findByText(
      "Couldn't check if this was saved. Look at this page before you do it again.",
      undefined,
      { timeout: 4000 },
    ),
  ).toBeVisible();
  expect(screen.queryByText(NOTHING_CHANGED)).toBeNull();
  expect(await stored(app)).toEqual([{ name: 'Zed Work', kind: 'expense' }]);
});
