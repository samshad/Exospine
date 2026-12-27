/** What a person reads when a Goal's kept change meets a contribution (#700). */
import { accountStatement, entrySeed, testAccount, testEntry } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { AccountId, CurrencyCode, EntryId, MinorUnits } from '@/domain';
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

const LOCKED = 'Currency is locked because this goal has contributions.';
const TARGET_KEPT = 'The target amount was not changed.';
const ROW = 'SELECT name, currency, target_amount AS target FROM goals';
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

/** The Goal renamed to "Japan" (and more), saved while storage refuses. */
async function keptEdit(over: { eur?: boolean; target?: string } = {}) {
  const app = await openKeptApp('/plan/goals', [
    accountStatement(testAccount({ id: 'acc-eur' as AccountId, currency: 'EUR' as CurrencyCode })),
    goalStatement(testGoal()),
  ]);
  opened = app;
  await screen.findByRole('link', { name: 'Holiday' });
  await app.go('/plan/goals/goal-1/edit');
  await screen.findByRole('dialog', { name: 'Edit goal' });
  const name = await inside().findByLabelText('Goal name');
  await app.user.clear(name);
  await app.user.type(name, 'Japan');
  if (over.eur === true) await app.user.click(inside().getByRole('radio', { name: /^EUR/ }));
  if (over.target !== undefined) {
    const target = inside().getByLabelText('Target amount');
    await app.user.clear(target);
    await app.user.type(target, over.target);
  }
  app.refuse();
  await app.user.click(inside().getByRole('button', { name: 'Save' }));
  await app.settle();
  return app;
}

/** A contribution typed while the edit waits: it waits behind it, as in the app. */
async function contribute(app: Awaited<ReturnType<typeof keptEdit>>) {
  if (CONTRIBUTION === undefined) throw new Error('no contribution');
  await act(async () => {
    try {
      await app.write('contribution', CONTRIBUTION);
    } catch {
      // Kept: "Not saved yet".
    }
  });
}

async function land(app: Awaited<ReturnType<typeof keptEdit>>) {
  await app.mend();
  // What goes last is tried on the next pass.
  await app.retry();
  await waitFor(() => {
    expect(app.unsaved()).toBe(0);
  });
}

it.each([
  ['the currency', undefined, 0],
  ['the currency and the target', '700', 1],
])('says once that it saved and that the currency stayed (%s)', async (_what, target, targets) => {
  const app = await keptEdit({ eur: true, ...(target === undefined ? {} : { target }) });
  await contribute(app);
  await land(app);

  expect(closed()).toBe(true);
  expect(screen.queryAllByText(LOCKED, { exact: false })).toHaveLength(1);
  expect(screen.queryAllByText(TARGET_KEPT, { exact: false })).toHaveLength(targets);
  // The one "Saved." is the title of that message, not a second, plain one.
  expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  expect(await app.query(ROW)).toEqual([{ name: 'Japan', currency: 'CAD', target: 100000 }]);
});

it('says only "Saved." when nothing was contributed and the currency changed', async () => {
  const app = await keptEdit({ eur: true, target: '700' });
  await land(app);

  expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  expect(screen.queryByText(LOCKED, { exact: false })).toBeNull();
  expect(screen.queryByText(TARGET_KEPT, { exact: false })).toBeNull();
  expect(await app.query(ROW)).toEqual([{ name: 'Japan', currency: 'EUR', target: 70000 }]);
});

/** Cancels the waiting form and presses `button` on the Goal's row of the Manage list. */
async function pressOnRow(app: Awaited<ReturnType<typeof keptEdit>>, button: string) {
  await app.user.click(inside().getByRole('button', { name: 'Cancel' }));
  await app.settle();
  const row = (await screen.findByRole('link', { name: 'Holiday' })).closest('li');
  if (row === null) throw new Error('no row');
  const found = within(row).getByRole('button', { name: button });
  // A button that keeps the focus while off says so with `aria-disabled`.
  const off = found.hasAttribute('disabled') || found.getAttribute('aria-disabled') === 'true';
  if (!off) await app.user.click(found);
  await app.settle();
  return off;
}

it('loses no edit to a Delete from the Manage list while it waits', async () => {
  const app = await keptEdit();
  const off = await pressOnRow(app, 'Delete goal');
  await land(app);

  if (off) {
    expect(await app.query(ROW)).toMatchObject([{ name: 'Japan' }]);
  } else {
    expect(await app.query(ROW)).toEqual([]);
    const bin = await app.query('SELECT rows_json FROM recently_deleted');
    expect(bin).toHaveLength(1);
    expect(JSON.stringify(bin)).toContain('Japan');
  }
});

it('stores both the waiting edit and an Archive from the Manage list', async () => {
  const app = await keptEdit();
  const off = await pressOnRow(app, 'Archive goal');
  await land(app);

  expect(await app.query('SELECT name, is_archived FROM goals')).toEqual([
    { name: 'Japan', is_archived: off ? 0 : 1 },
  ]);
});
