/** A new Account, Budget or Goal whose save had to wait: its form ends as an Entry's does (#700). */
import { SAVED_TEXT } from '@/shared/lib/common-texts';
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';

type App = Awaited<ReturnType<typeof openKeptApp>>;
let opened: App | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

describe.each([
  {
    form: 'Add account',
    path: '/accounts/new',
    name: 'Name',
    amount: 'Current balance (optional)',
    rows: 'SELECT name FROM accounts WHERE is_default = 0',
  },
  {
    form: 'New budget',
    path: '/plan/budgets/new',
    name: 'Budget name',
    amount: 'Amount',
    rows: 'SELECT name FROM budgets',
  },
  {
    form: 'New goal',
    path: '/plan/goals/new',
    name: 'Goal name',
    amount: 'Target amount',
    rows: 'SELECT name FROM goals',
  },
])('$form, saved while storage refuses', ({ form, path, name, amount, rows }) => {
  const editor = () => screen.queryByRole('dialog', { name: form });
  const inside = () => within(screen.getByRole('dialog', { name: form }));
  const save = () => inside().getByRole('button', { name: 'Save' });

  const saveRefused = async () => {
    const app = await openKeptApp('/accounts', []);
    opened = app;
    await screen.findByRole('navigation', { name: 'Workspaces' });
    await app.go(path);
    await screen.findByRole('dialog', { name: form });
    await app.user.type(await inside().findByLabelText(name), 'Travel');
    await app.user.type(inside().getByLabelText(amount), '50');
    app.refuse();
    await app.user.click(save());
    await app.settle();
    expect(app.unsaved()).toBe(1);
    return app;
  };

  it('takes no second Save while it waits, then closes and says once that it is saved', async () => {
    const app = await saveRefused();
    expect(save()).toBeDisabled();
    expect(inside().getByRole('button', { name: 'Cancel' })).toBeEnabled();

    await app.mend();
    expect(await app.query(rows)).toEqual([{ name: 'Travel' }]);
    expect(app.unsaved()).toBe(0);
    expect(editor()).toBeNull();
    expect(screen.getAllByText(SAVED_TEXT)).toHaveLength(1);
  });

  it('asks nothing when it is left while it waits, and is saved all the same', async () => {
    const app = await saveRefused();
    await app.user.click(inside().getByRole('button', { name: 'Cancel' }));
    await app.settle();
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).toBeNull();
    expect(editor()).toBeNull();
    await app.mend();
    expect(await app.query(rows)).toEqual([{ name: 'Travel' }]);
  });

  it('no press after it is stored leaves a change that can never be saved', async () => {
    const app = await saveRefused();
    await app.mend();
    // A form that is still open takes one more name and one more Save.
    if (editor() !== null) {
      await app.user.type(inside().getByLabelText(name), ' fund');
      await app.user.click(save());
      await app.settle();
    }
    await app.retry();
    await app.retry();
    expect(app.unsaved()).toBe(0);
  });
});
