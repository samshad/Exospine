/** What the Budget editor says of a save after a merge or delete that it did not know of (#738). */
import { categorySeed, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { accountStatement, testAccount } from '@/db/testing/account-fixture';
import type { AccountId, BudgetId, CategoryId, CurrencyCode } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { expectKept, openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const PETS = 'x-pets' as CategoryId;
const VET = 'x-vet' as CategoryId;
const CHECK = 'EXISTS (SELECT 1 FROM delete_markers';
const NOT_SAVED = "Couldn't save Zed Food. Nothing was changed.";
const GONE = 'The category you chose was merged or deleted.';
const UNCHECKED = "Couldn't check if this was saved. Look at this page before you do it again.";
const drop = (id: string) => ({ sql: 'DELETE FROM categories WHERE id = ?', params: [id] });
/** What a merge of "Zed Pets" into "Zed Vet" leaves of the Budget. */
const merged = [
  { sql: 'UPDATE budgets SET included_category_ids = ?', params: [JSON.stringify([VET])] },
  drop(PETS),
];

const ACCOUNTS = ['Zed Old', 'Zed Card', 'Zed Bank'].map((name) =>
  testAccount({ id: name as AccountId, name }),
);
const ACCOUNT_GONE = 'The account you chose was merged or deleted.';
/** What a merge of "Zed Old" into "Zed Bank" leaves of the Budget. */
const accountsMerged = [
  {
    sql: 'UPDATE budgets SET account_ids = ?',
    params: [JSON.stringify(['Zed Card', 'Zed Bank'])],
  },
  { sql: 'DELETE FROM accounts WHERE id = ?', params: ['Zed Old'] },
];

/** The editor of a Budget that counts `picked` (none: all Categories), in `accounts` (none: in all). */
async function openEditor(accounts: typeof ACCOUNTS = [], picked = [PETS, VET]) {
  const app = await openKeptApp('/plan/budgets/b-1/edit', [
    ...categorySeed([
      testCategory({ id: PETS, name: 'Zed Pets' }),
      testCategory({ id: VET, name: 'Zed Vet' }),
    ]),
    accountStatement(
      testAccount({ id: 'x-usd' as AccountId, currency: 'USD' as CurrencyCode, isDefault: false }),
    ),
    ...accounts.map(accountStatement),
    budgetStatement(
      testBudget({
        id: 'b-1' as BudgetId,
        name: 'Food',
        accountIds: accounts.map(({ id }) => id),
        includedCategoryIds: picked,
      }),
    ),
  ]);
  const dialog = within(await screen.findByRole('dialog', { name: 'Edit budget' }));
  const name = await dialog.findByLabelText('Budget name');
  await app.user.clear(name);
  await app.user.type(name, 'Zed Food');
  return {
    ...app,
    dialog,
    dollars: () => app.user.click(dialog.getByRole('radio', { name: 'USD' })),
    takeOutVet: async () =>
      app.user.click(await dialog.findByRole('checkbox', { name: 'Zed Vet' })),
    save: () => app.user.click(dialog.getByRole('button', { name: 'Save' })),
    stored: () => app.query('SELECT name, included_category_ids AS ids FROM budgets'),
  };
}

it('says only "Saved." when all that was picked is there', async () => {
  const app = await openEditor();
  await app.save();
  expect(await screen.findByText('Saved.')).toBeVisible();
  expect(screen.queryByText(GONE)).toBeNull();
  expect(await app.stored()).toEqual([{ name: 'Zed Food', ids: JSON.stringify([PETS, VET]) }]);
});

it('says under "Saved." that a picked Category is gone, and stores the rest', async () => {
  const app = await openEditor();
  await app.takeOutVet();
  await app.meanwhile(merged);
  await app.save();
  expect(await screen.findByText('Saved.')).toBeVisible();
  expect(screen.getByText(GONE)).toBeVisible();
  expect(await app.stored()).toEqual([{ name: 'Zed Food', ids: JSON.stringify([VET]) }]);
});

it('says the same of an Account that is gone when another one is taken out', async () => {
  const app = await openEditor(ACCOUNTS);
  await app.user.click(app.dialog.getByRole('checkbox', { name: 'Zed Card' }));
  await app.meanwhile(accountsMerged);
  await app.save();
  expect(await screen.findByText('Saved.')).toBeVisible();
  expect(screen.getByText(ACCOUNT_GONE)).toBeVisible();
  expect(await app.query('SELECT name, account_ids AS ids FROM budgets')).toEqual([
    { name: 'Zed Food', ids: JSON.stringify(['Zed Bank']) },
  ]);
});

it.each([
  ['with the editor open', false],
  ['with the editor left', true],
])('tells the same of a kept save once it is tried again, %s', async (_name, left) => {
  const app = await openEditor();
  await app.takeOutVet();
  app.refuse();
  await app.save();
  await expectKept('Edit budget', 'Save');
  if (left) {
    await app.go('/accounts');
    const discard = screen.queryByRole('button', { name: 'Discard' });
    if (discard !== null) await app.user.click(discard);
  }
  await app.meanwhile(merged);
  await app.mend();
  expect(await screen.findByText(GONE)).toBeVisible();
  expect(screen.getAllByText('Saved.')).toHaveLength(1);
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
  expect(app.unsavedAtNextStart()).toBe('0');
});

it.each([
  ['waited for', false],
  ['kept', true],
])('says once that nothing was changed when the currency changed too, %s', async (_name, kept) => {
  const app = await openEditor();
  await app.dollars();
  if (kept) {
    app.refuse();
    await app.save();
    await expectKept('Edit budget', 'Save');
    await app.meanwhile(merged);
    await app.mend();
  } else {
    await app.meanwhile(merged);
    await app.save();
  }
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  expect(screen.getAllByText(NOT_SAVED)).toHaveLength(1);
  expect(screen.queryByText('Saved.')).toBeNull();
  expect(await app.stored()).toEqual([{ name: 'Food', ids: JSON.stringify([VET]) }]);
  expect(app.unsavedAtNextStart()).toBe('0');
});

it.each([
  ['the only pick, waited for', ['Zed Pets'], false],
  ['the only pick, kept', ['Zed Pets'], true],
  ['one of two picks, waited for', ['Zed Pets', 'Zed Vet'], false],
])('from "All" to "Only selected" with a gone Category: %s', async (_name, picks, kept) => {
  const app = await openEditor([], []);
  await app.user.click(app.dialog.getByRole('radio', { name: 'Only selected' }));
  for (const name of picks) await app.user.click(await app.dialog.findByRole('checkbox', { name }));
  if (kept) {
    app.refuse();
    await app.save();
    await expectKept('Edit budget', 'Save');
  }
  await app.meanwhile([drop(PETS)]);
  await (kept ? app.mend() : app.save());
  if (picks.length === 1) {
    expect(await screen.findByText(NOT_SAVED)).toBeVisible();
    expect(screen.queryByText('Saved.')).toBeNull();
    expect(await app.stored()).toEqual([{ name: 'Food', ids: '[]' }]);
  } else {
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(screen.getByText(GONE)).toBeVisible();
    expect(await app.stored()).toEqual([{ name: 'Zed Food', ids: JSON.stringify([VET]) }]);
  }
});

it.each([
  ['waited for', false],
  ['kept', true],
])('an old form of a Budget that counts all by now, with a gone pick: %s', async (_name, kept) => {
  const app = await openEditor([], [VET]);
  await app.user.click(await app.dialog.findByRole('checkbox', { name: 'Zed Pets' }));
  if (kept) {
    app.refuse();
    await app.save();
    await expectKept('Edit budget', 'Save');
  }
  await app.meanwhile([
    { sql: "UPDATE budgets SET included_category_ids = '[]'", params: [] },
    drop(PETS),
  ]);
  await (kept ? app.mend() : app.save());
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  expect(screen.queryByText('Saved.')).toBeNull();
  expect(await app.stored()).toEqual([{ name: 'Food', ids: '[]' }]);
});

it('a check that fails three times is told alone, and never as "Nothing was changed"', async () => {
  const app = await openEditor();
  app.failNext(Infinity, CHECK);
  await app.save();
  expect(await screen.findByText(UNCHECKED, {}, { timeout: 4000 })).toBeVisible();
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
  expect(screen.queryByText('Saved.')).toBeNull();
  expect(await app.stored()).toMatchObject([{ name: 'Zed Food' }]);
});

it('an editor open while the merge lands follows it when its list was not touched', async () => {
  const app = await openEditor();
  await app.meanwhile(merged);
  await app.lookAgain();
  await app.save();
  expect(await screen.findByText('Saved.')).toBeVisible();
  expect(screen.queryByText(GONE)).toBeNull();
  expect(await app.stored()).toEqual([{ name: 'Zed Food', ids: JSON.stringify([VET]) }]);
});

it('a kept save whose check keeps failing is silent, and its result is told when the check answers', async () => {
  const app = await openEditor();
  await app.dollars();
  app.refuse();
  await app.save();
  await expectKept('Edit budget', 'Save');
  await app.meanwhile(merged);
  app.failNext(3, CHECK);
  await app.mend();
  // Three tries take 1.5 s.
  await new Promise((go) => setTimeout(go, 1800));
  expect(screen.queryByText(UNCHECKED)).toBeNull();
  expect(screen.queryByText(NOT_SAVED)).toBeNull();
  // A handover tries once more, and the next start counts what was not written.
  await app.finish();
  expect(await screen.findByText(NOT_SAVED)).toBeVisible();
  expect(app.unsavedAtNextStart()).toBe('1');
});
