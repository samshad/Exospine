/** The payment window while an earlier payment of the same filing is not saved yet (#706). */
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { KEPT_LINE } from './helpers/kept-app';
import { startClock } from './helpers/schedule-app';
import {
  account,
  amountField,
  figure,
  openTaxPage,
  payments,
  pressRecord,
  pressSave,
  type TaxPageApp,
} from './helpers/tax-payment';
import { PAGE } from './helpers/tax-filing-screen';

let opened: TaxPageApp | undefined;
beforeEach(startClock);
afterEach(() => {
  opened?.stop();
  opened = undefined;
  vi.useRealTimers();
});

const inWindow = () => within(screen.getByRole('dialog'));

async function cancel(app: TaxPageApp) {
  await app.user.click(inWindow().getByRole('button', { name: 'Cancel' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
}

async function type(app: TaxPageApp, amount: string) {
  await app.user.clear(amountField());
  await app.user.type(amountField(), amount);
}

/** Storage refuses a payment, of all that is left or of `amount`, and the window is left. */
async function leaveWaiting(options: Parameters<typeof openTaxPage>[0] = {}, amount?: string) {
  const app = await openTaxPage({ collected: 15000, paid: 3000, ...options });
  opened = app;
  await pressRecord(app, 'Record payment');
  if (amount !== undefined) await type(app, amount);
  app.refuse();
  await pressSave(app);
  await inWindow().findByText(KEPT_LINE);
  await cancel(app);
  return app;
}

describe('While a payment of the filing waits to be saved', () => {
  it('opens empty, so that a second press stores nothing twice', async () => {
    const app = await leaveWaiting();
    await pressRecord(app, 'Record payment');
    expect(amountField()).toHaveValue('');
    await pressSave(app);
    expect(screen.getByText('Enter an amount above zero')).toBeVisible();

    await app.mend();
    expect(await screen.findByText('Paid $120.00 CAD')).toBeInTheDocument();
    expect(await payments(app)).toMatchObject([{ amount: 12000 }]);
  });

  it('opens empty after the page was left and opened again', async () => {
    const app = await leaveWaiting();
    await app.go('/entries');
    await waitFor(() => {
      expect(screen.queryByRole('region', { name: 'Tax Report' })).toBeNull();
    });
    await app.go(PAGE);
    await pressRecord(app, 'Record payment');
    expect(amountField()).toHaveValue('');
  });

  it('opens empty for every currency and in both directions', async () => {
    const app = await leaveWaiting({
      figures: [figure(15000, 3000), figure(0, 5000, 'USD')],
      seed: [account('usd', 'Dollars', 'USD')],
    });
    await pressRecord(app, 'Record refund');
    expect(inWindow().getByRole('combobox', { name: 'Account' })).toHaveTextContent('Dollars');
    expect(amountField()).toHaveValue('');
  });

  it('saves a second payment with an amount the person typed', async () => {
    const app = await leaveWaiting({}, '100');
    await pressRecord(app, 'Record payment');
    await type(app, '20');
    await pressSave(app);
    await app.mend();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await screen.findByText('Paid $120.00 CAD')).toBeVisible();
    expect(await payments(app)).toMatchObject([{ amount: 10000 }, { amount: 2000 }]);
  });
});

describe('Once the waiting payment has ended', () => {
  it('offers what is left when it was stored, and never the full amount', async () => {
    const app = await leaveWaiting({}, '100');
    await pressRecord(app, 'Record payment');
    const shown: string[] = [];
    const watcher = new MutationObserver(() => shown.push(amountField().value));
    watcher.observe(amountField(), { attributes: true });
    await app.mend();
    await waitFor(() => {
      expect(amountField()).toHaveValue('20.00');
    });
    watcher.disconnect();
    expect(shown).not.toContain('120.00');
  });

  it('offers the full amount again when it failed for good', async () => {
    const app = await leaveWaiting();
    app.stop();
    await app.settle();
    await pressRecord(app, 'Record payment');
    expect(amountField()).toHaveValue('120.00');
  });
});

it('drops a filled-in amount when a refused payment moves to another currency', async () => {
  opened = await openTaxPage({
    collected: 15000,
    paid: 3000,
    seed: [account('usd', 'Dollars', 'USD')],
  });
  await pressRecord(opened, 'Record payment');
  await opened.closeChosenAccount();
  await pressSave(opened);
  await screen.findAllByText('Choose an account');
  expect(amountField()).toHaveValue('120.00');
  await opened.pick('Account', /Dollars/);
  expect(amountField()).toHaveValue('');
  await opened.pick('Account', /Savings/);
  expect(amountField()).toHaveValue('120.00');
});

it('cannot be saved without a choice when the Book of the filing is archived', async () => {
  opened = await openTaxPage({
    collected: 15000,
    paid: 3000,
    seed: [{ sql: "UPDATE books SET is_archived = 1 WHERE kind = 'business'" }],
  });
  await pressRecord(opened, 'Record payment');
  await pressSave(opened);
  expect(screen.getAllByText('Choose a book')).toHaveLength(2);
  expect(await payments(opened)).toEqual([]);
});
