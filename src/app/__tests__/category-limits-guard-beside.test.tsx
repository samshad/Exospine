/** What the guard must leave alone, and a Budget deleted while its switch waits (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { asAmount, openLimitsApp } from './helpers/limits-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const doubled = { sql: 'UPDATE budgets SET amount = 200000, updated_at = updated_at + 1' };

describe('typed text in the limit dialog stays', () => {
  it('when a new amount of the Budget lands', async () => {
    const app = await openLimitsApp();
    const open = await app.openDialog();
    await open.type('123');
    await app.write('amount', doubled);
    await app.lookAgain();
    expect(open.field()).toHaveValue('123');
  });

  it('when the Budget is read again and its limit changed', async () => {
    const app = await openLimitsApp('fixed', 30000);
    const open = await app.openDialog();
    await open.type('123');
    await app.meanwhile([{ sql: 'UPDATE budget_category_limits SET limit_amount = 500' }]);
    await app.lookAgain();
    expect(open.field()).toHaveValue('123');
  });

  it('over midnight', async () => {
    vi.setSystemTime(new Date(2026, 0, 31, 23, 59, 50));
    const app = await openLimitsApp();
    const open = await app.openDialog();
    await open.type('123');
    vi.setSystemTime(new Date(2026, 1, 1, 0, 0, 10));
    await app.lookAgain();
    expect(open.field()).toHaveValue('123');
  });
});

it('the Budget form opened in Amount, saved after Percent landed, leaves Percent', async () => {
  const app = await openLimitsApp('fixed', 30000);
  await app.go('/plan/budgets/b-1/edit');
  const form = within(await screen.findByRole('dialog', { name: 'Edit budget' }));
  const name = await form.findByLabelText('Budget name');
  await app.user.clear(name);
  await app.user.type(name, 'Zed Food');
  // The switch lands behind the open form, as its statements write it.
  await app.meanwhile([
    { sql: "UPDATE budgets SET limit_mode = 'percentage', updated_at = updated_at + 1" },
    { sql: 'UPDATE budget_category_limits SET limit_amount = NULL, limit_share = 3000' },
  ]);
  await app.lookAgain();
  await app.user.click(form.getByRole('button', { name: 'Save' }));
  await app.settle();
  expect(await app.query('SELECT name, limit_mode AS mode FROM budgets')).toEqual([
    { name: 'Zed Food', mode: 'percentage' },
  ]);
});

it('a Budget deleted while its switch waits is binned, and brought back, as it was', async () => {
  const app = await openLimitsApp('fixed', 30000);
  app.refuse();
  await app.pressMode('Percent');
  await app.go('/plan/budgets');
  const row = (await screen.findByRole('link', { name: 'Groceries' })).closest('li');
  if (row === null) throw new Error('No row');
  await app.user.click(within(row).getByRole('button', { name: 'Delete budget' }));
  await app.settle();
  await app.mend();
  await app.lookAgain();
  expect(await app.stands()).toEqual({ budgets: [], limits: [] });
  expect(app.unsaved()).toBe(0);
  const [binned] = await app.query<{ json: string }>(
    'SELECT rows_json AS json FROM recently_deleted',
  );
  const json = binned?.json;
  expect(json).toMatch(/"limit_mode":"fixed"/);
  expect(json).toMatch(/"limit_amount":30000,"limit_share":null/);
  // A delete that waited has no Undo toast: it comes back from Recently Deleted.
  await app.go('/settings/recently-deleted');
  await app.user.click(await screen.findByRole('button', { name: 'Restore' }));
  await app.settle();
  expect(await app.stands()).toEqual(asAmount(30000));
});
