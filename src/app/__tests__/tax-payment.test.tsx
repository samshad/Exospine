/** "Record payment" and "Record refund" on a filed period of the Tax page (#706). */
import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  amountField,
  openTaxPage,
  payments,
  pressRecord,
  pressSave,
  type TaxPageApp,
} from './helpers/tax-payment';
import { startClock } from './helpers/schedule-app';

let app: TaxPageApp | undefined;
beforeEach(startClock);
afterEach(() => {
  app?.stop();
  app = undefined;
  vi.useRealTimers();
});

describe('A filed period that owes tax', () => {
  it('pays in part, then the rest, and the next window starts empty', async () => {
    app = await openTaxPage({ collected: 15000, paid: 3000 });
    await pressRecord(app, 'Record payment');
    expect(amountField()).toHaveValue('120.00');
    await app.user.clear(amountField());
    await app.user.type(amountField(), '100');
    await pressSave(app);
    expect(await screen.findByText('Paid $100.00 CAD, $20.00 CAD left')).toBeVisible();

    await pressRecord(app, 'Record payment');
    expect(amountField()).toHaveValue('20.00');
    await pressSave(app);
    expect(await screen.findByText('Paid $120.00 CAD')).toBeVisible();

    await pressRecord(app, 'Record payment');
    expect(amountField()).toHaveValue('');
    await pressSave(app);
    expect(screen.getByText('Enter an amount above zero')).toBeVisible();
    expect(await payments(app)).toMatchObject([
      {
        amount: 10000,
        direction: 'outflow',
        title: expect.stringMatching(/^Tax payment, /) as string,
      },
      { amount: 2000 },
    ]);
  });

  it('offers the difference back when more was paid than owed', async () => {
    app = await openTaxPage({ collected: 15000, paid: 3000 });
    await pressRecord(app, 'Record payment');
    await app.user.clear(amountField());
    await app.user.type(amountField(), '130');
    await pressSave(app);
    expect(await screen.findByText('Paid $130.00 CAD, $10.00 CAD more than owed')).toBeVisible();
    await pressRecord(app, 'Record refund');
    expect(amountField()).toHaveValue('10.00');
  });
});

describe('A filed period that gets tax back', () => {
  it('records a refund in part', async () => {
    app = await openTaxPage({ collected: 3000, paid: 15000 });
    expect(screen.queryByRole('button', { name: /^Record payment/ })).toBeNull();
    await pressRecord(app, 'Record refund');
    await app.user.clear(amountField());
    await app.user.type(amountField(), '100');
    await pressSave(app);
    expect(await screen.findByText('Received $100.00 CAD, $20.00 CAD still to come')).toBeVisible();
    expect(await payments(app)).toMatchObject([
      { direction: 'inflow', title: expect.stringMatching(/^Tax refund, /) as string },
    ]);
  });
});

it('shows no button for a net of zero with nothing paid', async () => {
  app = await openTaxPage({ collected: 3000, paid: 3000 });
  await screen.findByRole('button', { name: /^Unmark/ });
  expect(screen.queryByRole('button', { name: /^Record/ })).toBeNull();
});

it('locks the window after a lost answer until the retry has closed it', async () => {
  app = await openTaxPage({ collected: 15000, paid: 3000 });
  await pressRecord(app, 'Record payment');
  app.loseAnswer();
  await pressSave(app);
  await waitFor(() => {
    expect(amountField()).toBeDisabled();
  });
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  await app.user.type(amountField(), '50');
  await pressSave(app);
  expect(amountField()).toHaveValue('120.00');
  await app.retry();
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  expect(await payments(app)).toMatchObject([{ amount: 12000 }]);
});

it('locks while a save is on its way', async () => {
  app = await openTaxPage({ collected: 15000, paid: 3000 });
  await pressRecord(app, 'Record payment');
  const release = app.holdWrites();
  await pressSave(app);
  expect(amountField()).toBeDisabled();
  expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  release();
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

it.each([
  ['Account', 'closeChosenAccount', 'Choose an account'],
  ['Book', 'archiveChosenBook', 'Choose a book'],
] as const)('goes from a refused %s to a save with another', async (label, refuse, words) => {
  app = await openTaxPage({ collected: 15000, paid: 3000, twoBooks: true });
  await pressRecord(app, 'Record payment');
  await app.pick('Book', /Studio/);
  await app[refuse]();
  await pressSave(app);
  expect(await screen.findAllByText(words)).not.toHaveLength(0);
  expect(amountField()).toHaveValue('120.00');
  expect(await payments(app)).toHaveLength(0);
  await app.pick(label, label === 'Account' ? /Savings/ : /Side/);
  await pressSave(app);
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });
  expect(await payments(app)).toHaveLength(1);
});
