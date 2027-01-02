/** A waiting Budget form and the check that follows its kept save (#700 with #738). */
import { heldRows } from '@/components/domain/held-rows';
import { accountStatement, categorySeed, testAccount, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { AccountId, BudgetId, CategoryId, CurrencyCode } from '@/domain';
import { act, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { expectKept, openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

const PETS = 'x-pets' as CategoryId;
const VET = 'x-vet' as CategoryId;
const CHECK = 'EXISTS (SELECT 1 FROM delete_markers';
const TEXTS = {
  saved: 'Saved.',
  gone: 'The category you chose was merged or deleted.',
  notSaved: "Couldn't save Zed Food. Nothing was changed.",
  unchecked: "Couldn't check if this was saved. Look at this page before you do it again.",
};
const merged = [
  { sql: 'UPDATE budgets SET included_category_ids = ?', params: [JSON.stringify([VET])] },
  { sql: 'DELETE FROM categories WHERE id = ?', params: [PETS] },
];
const SEED = [
  ...categorySeed([
    testCategory({ id: PETS, name: 'Zed Pets' }),
    testCategory({ id: VET, name: 'Zed Vet' }),
  ]),
  accountStatement(
    testAccount({ id: 'x-usd' as AccountId, currency: 'USD' as CurrencyCode, isDefault: false }),
  ),
  budgetStatement(
    testBudget({ id: 'b-1' as BudgetId, name: 'Food', includedCategoryIds: [PETS, VET] }),
  ),
];

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));
/** How often each text stands on the screen; a text that is not there is left out. */
const said = () =>
  Object.fromEntries(
    Object.entries(TEXTS)
      .map(([name, text]) => [name, screen.queryAllByText(text).length] as const)
      .filter(([, times]) => times > 0),
  );
const form = (name = 'Edit budget') => screen.queryByRole('dialog', { name });
const inside = (name = 'Edit budget') => within(screen.getByRole('dialog', { name }));

/** "Food" renamed and `change` made, saved while storage refuses, and the form left when `left`. */
async function keptEdit(change: 'USD' | 'Zed Vet' | null, left: boolean) {
  const app = await openKeptApp('/plan/budgets', SEED);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go('/plan/budgets/b-1/edit');
  await screen.findByRole('dialog', { name: 'Edit budget' });
  const name = await inside().findByLabelText('Budget name');
  await app.user.clear(name);
  await app.user.type(name, 'Zed Food');
  if (change === 'USD') await app.user.click(inside().getByRole('radio', { name: 'USD' }));
  if (change === 'Zed Vet') {
    await app.user.click(await inside().findByRole('checkbox', { name: 'Zed Vet' }));
  }
  app.refuse();
  await app.user.click(inside().getByRole('button', { name: 'Save' }));
  await app.settle();
  await expectKept('Edit budget', 'Save');
  if (left) {
    await app.user.click(inside().getByRole('button', { name: 'Cancel' }));
    await app.settle();
    expect(form()).toBeNull();
  }
  return app;
}

/** Nothing holds the Budget any more, and a form that was not left can save again. */
function expectOnAgain(left: boolean) {
  expect(heldRows.holdsAny(['b-1'])).toBe(false);
  if (left) expect(form()).toBeNull();
  else expect(inside().getByRole('button', { name: 'Save' })).toBeEnabled();
}

describe.each([
  ['with the form open', false],
  ['after Cancel', true],
])('a kept Budget save, %s', (_name, left) => {
  it('that was held back says only that it was not saved', async () => {
    const app = await keptEdit('USD', left);
    await app.meanwhile(merged);
    await app.mend();
    expect(said()).toEqual({ notSaved: 1 });
    expectOnAgain(left);
  });

  it('with a gone pick says "Saved." once, with the reason', async () => {
    const app = await keptEdit('Zed Vet', left);
    await app.meanwhile(merged);
    await app.mend();
    expect(said()).toEqual({ saved: 1, gone: 1 });
    expect(form()).toBeNull();
    expect(heldRows.holdsAny(['b-1'])).toBe(false);
  });

  it('that breaks a rule leaves the reason to the lasting message', async () => {
    const app = await keptEdit(null, left);
    app.refuseForGood();
    await app.retry();
    await app.mend();
    expect(await app.query('SELECT name FROM budgets')).toEqual([{ name: 'Food' }]);
    expect(app.unsaved()).toBe(0);
    expect(said()).toEqual({});
    expectOnAgain(left);
  });

  it('waits on while its check fails, then tells the result alone', async () => {
    const app = await keptEdit('USD', left);
    await app.meanwhile(merged);
    app.failNext(3, CHECK);
    await app.mend();
    await wait(1800);
    expect(said()).toEqual({});
    expect(heldRows.holdsAny(['b-1'])).toBe(true);
    if (!left) expect(inside().getByRole('button', { name: 'Save' })).toBeDisabled();
    // The next try, 30 s later: a handover makes it at once.
    await app.finish();
    await app.settle();
    expect(said()).toEqual({ notSaved: 1 });
    expectOnAgain(left);
  });

  it.each([
    ['before the third try', 0],
    ['after the third try', 1800],
  ])('stops waiting when the tab hands over %s and the check has no answer', async (_at, ms) => {
    const app = await keptEdit(null, left);
    app.failNext(Infinity, CHECK);
    await app.mend();
    await wait(ms);
    expect(said()).toEqual({});
    expect(heldRows.holdsAny(['b-1'])).toBe(true);
    await app.finish();
    await app.settle();
    expect(said()).toEqual({ unchecked: 1 });
    expectOnAgain(left);
  });
});

describe('a new Budget whose first save waits', () => {
  async function keptNew() {
    const app = await openKeptApp('/plan/budgets', SEED);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go('/plan/budgets/new');
    await screen.findByRole('dialog', { name: 'New budget' });
    await app.user.type(await inside('New budget').findByLabelText('Budget name'), 'Zed Food');
    await app.user.type(inside('New budget').getByLabelText('Amount'), '50');
    await app.user.click(inside('New budget').getByRole('radio', { name: 'Only selected' }));
    await app.user.click(await inside('New budget').findByRole('checkbox', { name: 'Zed Pets' }));
    app.refuse();
    await app.user.click(inside('New budget').getByRole('button', { name: 'Save' }));
    await app.settle();
    await expectKept('New budget', 'Save');
    return app;
  }

  it('closes with one "Saved." once it is stored', async () => {
    const app = await keptNew();
    await app.mend();
    expect(said()).toEqual({ saved: 1 });
    expect(form('New budget')).toBeNull();
  });

  it('stays, on again, when it was held back', async () => {
    const app = await keptNew();
    await app.meanwhile(merged);
    await app.mend();
    expect(said()).toEqual({ notSaved: 1 });
    expect(inside('New budget').getByLabelText('Budget name')).toBeEnabled();
  });
});
