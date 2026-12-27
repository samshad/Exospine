/** What a person sees of a Category Limit after a currency change, also one that waits (#700). */
import { screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import {
  type App,
  changeCurrency,
  openPlan,
  storedCurrency,
  storedLimit,
} from './helpers/limit-currency';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

it('0.30 CAD reads ¥1, not "No limit", and Save keeps it', async () => {
  const app = await openPlan(30);
  await changeCurrency(app, 'JPY', '400');
  await app.go('/plan/budgets/b-1/limits');
  const row = await screen.findByRole('button', { name: /Zed Pets/ });
  expect(row).toHaveTextContent('¥1');
  expect(row).not.toHaveTextContent('No limit');
  await app.user.click(row);
  const dialog = within(await screen.findByRole('dialog', { name: 'Category limit' }));
  await app.user.click(dialog.getByRole('button', { name: 'Save' }));
  await app.settle();
  expect((await storedLimit(app))?.limit_amount).toBe(1);
});

async function switchMode(app: App, name: 'Amount' | 'Percent') {
  await app.go('/plan/budgets/b-1/limits');
  await app.user.click(await screen.findByRole('radio', { name }));
  await app.settle();
}

describe.each([
  ['Amount', 'Percent', { limit_amount: null, limit_share: 7500 }],
  ['Percent', 'Amount', { limit_amount: 300, limit_share: null }],
] as const)('a currency change and a switch from %s to %s wait together', (from, to, wanted) => {
  const open = () =>
    from === 'Amount' ? openPlan(30000) : openPlan(null, 7500, { limitMode: 'percentage' });

  it('the currency change pressed first', async () => {
    const app = await open();
    app.refuse();
    await changeCurrency(app, 'JPY', '400');
    await switchMode(app, to);
    await screen.findAllByText(/not saved\. Retrying/);
    await app.mend();
    await app.settle();
    expect(app.unsaved()).toBe(0);
    expect(await storedCurrency(app)).toBe('JPY');
    expect(await storedLimit(app)).toMatchObject(wanted);
  });

  // So the other order cannot be pressed.
  it('the currency cannot be changed while the switch waits', async () => {
    const app = await open();
    app.refuse();
    await switchMode(app, to);
    await app.go('/plan/budgets/b-1/edit');
    const dialog = within(await screen.findByRole('dialog', { name: 'Edit budget' }));
    expect(dialog.getByRole('textbox', { name: /amount/i })).toBeDisabled();
    expect(app.unsaved()).toBe(1);
    // Nothing may still wait when the next test opens its app.
    await app.mend();
    await app.settle();
  });
});

it('a Budget deleted while its currency change waits keeps JPY and 300', async () => {
  const app = await openPlan(30000);
  app.refuse();
  await changeCurrency(app, 'JPY', '400');
  await screen.findAllByText(KEPT_LINE);
  await app.go('/plan/budgets');
  const row = (await screen.findByRole('link', { name: 'Zed Plan' })).closest('li');
  if (row === null) throw new Error('No row');
  await app.user.click(within(row).getByRole('button', { name: 'Delete budget' }));
  await app.settle();
  await app.mend();
  await app.settle();
  expect(app.unsaved()).toBe(0);
  const [binned] = await app.query<{ json: string }>(
    'SELECT rows_json AS json FROM recently_deleted',
  );
  expect(binned?.json).toMatch(/"currency":"JPY"/);
  expect(binned?.json).toMatch(/"limit_amount":300,/);
});
