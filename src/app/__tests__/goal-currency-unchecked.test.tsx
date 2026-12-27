/** A Goal's edit that cannot be checked, or that lands after its form was cancelled (#700). */
import { heldRows } from '@/components/domain/held-rows';
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

const LOCKED = 'Currency is locked because this goal has contributions.';
/** The read of one Goal: the check after its write, and the read of its form. */
const GOAL_READ = 'FROM goals WHERE id = ?';
const ROW = 'SELECT name, currency FROM goals';
const [CONTRIBUTION] = entrySeed([
  testEntry({
    id: 'e1' as EntryId,
    goalId: 'goal-1',
    direction: 'inflow',
    categoryId: null,
    amount: 5000 as MinorUnits,
  }),
]);

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const inside = () => within(screen.getByRole('dialog', { name: 'Edit goal' }));
const closed = () => screen.queryByRole('dialog', { name: 'Edit goal' }) === null;
const wait = (ms: number) => act(() => new Promise<void>((done) => setTimeout(done, ms)));

/** The Goal's form with the name "Japan" (and EUR when `eur`), not yet saved. */
async function typedEdit(eur = false) {
  const app = await openKeptApp('/plan/goals', [
    accountStatement(testAccount({ id: 'acc-eur' as AccountId, currency: 'EUR' as CurrencyCode })),
    goalStatement(testGoal()),
  ]);
  opened = app;
  await screen.findByRole('link', { name: 'Holiday' });
  const edit = async () => {
    await app.go('/plan/goals/goal-1/edit');
    await screen.findByRole('dialog', { name: 'Edit goal' });
    await inside().findByLabelText('Goal name');
  };
  await edit();
  await app.user.clear(inside().getByLabelText('Goal name'));
  await app.user.type(inside().getByLabelText('Goal name'), 'Japan');
  if (eur) await app.user.click(inside().getByRole('radio', { name: /^EUR/ }));
  const save = async () => {
    await app.user.click(inside().getByRole('button', { name: 'Save' }));
    await app.settle();
  };
  return { ...app, edit, save };
}

it.each([
  ['a press somebody waits on', false],
  ['a kept change that lands', true],
])('says once that it could not check, and is not locked for good: %s', async (_what, kept) => {
  const app = await typedEdit();
  if (kept) {
    app.refuse();
    await app.save();
  }
  app.failNext(1000, GOAL_READ);
  if (kept) await app.mend();
  else await app.save();
  // Past the three tries of the check.
  await wait(2000);

  expect(screen.getAllByText(PAGE_UNCHECKED_TEXT)).toHaveLength(1);
  expect(screen.queryByText(SAVED_TEXT)).toBeNull();
  expect(heldRows.holdsAny(['goal-1'])).toBe(false);
  expect(await app.query(ROW)).toEqual([{ name: 'Japan', currency: 'CAD' }]);

  app.readAgain();
  // A handover gives the check that still waits its last try.
  await app.finish();
  await app.settle();
  expect(screen.getAllByText(PAGE_UNCHECKED_TEXT)).toHaveLength(1);
  expect(screen.queryByText(SAVED_TEXT)).toBeNull();
  if (!closed()) {
    // Still on the form, whose own read failed too: "Close" asks about what was typed.
    await app.user.click(inside().getByRole('button', { name: 'Close' }));
    await app.user.click(await screen.findByRole('button', { name: 'Discard' }));
    await app.settle();
  }
  await app.edit();
  await waitFor(() => {
    expect(inside().getByRole('button', { name: 'Save' })).toBeEnabled();
  });
  expect(inside().getByLabelText('Goal name')).toBeEnabled();
  expect(inside().getByLabelText('Goal name')).toHaveValue('Japan');
});

it('tells once, after Cancel, that the edit saved and the currency stayed', async () => {
  const app = await typedEdit(true);
  app.refuse();
  await app.save();
  if (CONTRIBUTION === undefined) throw new Error('no contribution');
  await act(async () => {
    try {
      await app.write('contribution', CONTRIBUTION);
    } catch {
      // Kept: "Not saved yet".
    }
  });
  await app.user.click(inside().getByRole('button', { name: 'Cancel' }));
  await app.settle();
  expect(closed()).toBe(true);

  await app.mend();
  // What goes last is tried on the next pass.
  await app.retry();
  await waitFor(() => {
    expect(app.unsaved()).toBe(0);
  });

  expect(screen.getAllByText(LOCKED, { exact: false })).toHaveLength(1);
  expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  expect(await app.query(ROW)).toEqual([{ name: 'Japan', currency: 'CAD' }]);
});
