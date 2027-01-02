/** A Category that is gone while the Budget form is open leaves its pick list (#700). */
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

let opened: Awaited<ReturnType<typeof openKeptApp>> | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const ROW =
  "SELECT included_category_ids AS i, excluded_category_ids AS e FROM budgets WHERE id = 'trip'";
const form = () => within(screen.getByRole('dialog', { name: 'Edit budget' }));

/** The form with `picks` ticked under `mode`, then `gone` deleted behind it. */
async function pickThenDelete(mode: string, picks: string[], gone: string) {
  const app = await openKeptApp('/accounts', [
    budgetStatement(testBudget({ id: 'trip' as BudgetId, name: 'Trip' })),
  ]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  await app.go('/plan/budgets/trip/edit');
  await screen.findByRole('dialog', { name: 'Edit budget' });
  await app.user.click(await form().findByRole('radio', { name: mode }));
  // The list comes once the use and the spending of the Categories are read (#984).
  for (const name of picks) await app.user.click(await form().findByRole('checkbox', { name }));
  await app.meanwhile([{ sql: 'DELETE FROM categories WHERE name = ?', params: [gone] }]);
  await app.lookAgain();
  await waitFor(() => {
    expect(form().queryByRole('checkbox', { name: gone })).toBeNull();
  });
  return app;
}

async function save() {
  const button = form().getByRole('button', { name: 'Save' });
  expect(button).toBeEnabled();
  await opened?.user.click(button);
  await opened?.settle();
}

const idOf = async (name: string) => {
  const rows = await opened?.query('SELECT id FROM categories WHERE name = ?', [name]);
  return rows?.[0]?.id as string;
};

describe('A pick that is gone', () => {
  it('leaves "All except", which can be saved', async () => {
    const app = await pickThenDelete('All except', ['Health'], 'Health');
    await save();
    expect(await app.query(ROW)).toEqual([{ i: '[]', e: '[]' }]);
  });

  it('leaves "Only selected" when others are picked, and they are saved', async () => {
    const app = await pickThenDelete('Only selected', ['Health', 'Dining Out'], 'Health');
    const kept = await idOf('Dining Out');
    await save();
    expect(await app.query(ROW)).toEqual([{ i: JSON.stringify([kept]), e: '[]' }]);
  });

  it('keeps Save off when it was the only one of "Only selected": never saved as all', async () => {
    const app = await pickThenDelete('Only selected', ['Health'], 'Health');
    expect(form().getByRole('button', { name: 'Save' })).toBeDisabled();
    expect(form().queryByText(/every category counts/)).toBeNull();
    expect(await app.query(ROW)).toEqual([{ i: '[]', e: '[]' }]);
  });
});

/** The form of a stored Budget that already names a Category that is gone, and `living` ones. */
async function openStored(list: 'included' | 'excluded', living: string[]) {
  const app = await openKeptApp('/accounts', [
    budgetStatement(testBudget({ id: 'trip' as BudgetId, name: 'Trip' })),
  ]);
  opened = app;
  await screen.findByRole('navigation', { name: 'Workspaces' });
  const ids = ['gone'];
  for (const name of living) ids.push(await idOf(name));
  await app.meanwhile([
    {
      sql: `UPDATE budgets SET ${list}_category_ids = ? WHERE id = 'trip'`,
      params: [JSON.stringify(ids)],
    },
  ]);
  await app.go('/plan/budgets/trip/edit');
  await screen.findByRole('dialog', { name: 'Edit budget' });
  await form().findByRole('radio', { name: list === 'included' ? 'Only selected' : 'All except' });
  return app;
}

const asks = () => screen.queryByRole('dialog', { name: 'Discard changes?' });

describe.each([
  { story: '"Only selected", gone beside living', list: 'included', living: ['Health'] },
  { story: '"All except", gone beside living', list: 'excluded', living: ['Health'] },
  { story: '"All except", gone alone', list: 'excluded', living: [] },
] as const)('A stored pick that is gone: $story', ({ list, living }) => {
  it('asks nothing when nothing was touched, and Save stays on', async () => {
    const app = await openStored(list, [...living]);
    expect(form().getByRole('button', { name: 'Save' })).toBeEnabled();
    await app.user.click(form().getByRole('button', { name: 'Cancel' }));
    await app.settle();
    expect(asks()).toBeNull();
    expect(screen.queryByRole('dialog', { name: 'Edit budget' })).toBeNull();
  });

  it('still asks after a real change', async () => {
    const app = await openStored(list, [...living]);
    await app.user.type(form().getByLabelText('Budget name'), 'x');
    await app.user.click(form().getByRole('button', { name: 'Cancel' }));
    await app.settle();
    expect(asks()).toBeVisible();
  });
});
