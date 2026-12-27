/** What the payment window does when a save cannot go through as typed (#706). */
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { startClock } from './helpers/schedule-app';
import {
  account,
  amountField,
  openTaxPage,
  payments,
  pressRecord,
  pressSave,
  type TaxPageApp,
} from './helpers/tax-payment';
import { KEPT_LINE } from './helpers/kept-app';

let app: TaxPageApp | undefined;
beforeEach(startClock);
afterEach(() => {
  app?.stop();
  app = undefined;
  vi.useRealTimers();
});

const OWED = { collected: 15000, paid: 3000 };
const inWindow = () => within(screen.getByRole('dialog'));
const save = () => inWindow().getByRole('button', { name: 'Save' });
const field = (name: string) => inWindow().getByRole('combobox', { name });
const note = () => inWindow().getByLabelText<HTMLInputElement>(/^Note/);
const date = () => inWindow().getByLabelText<HTMLInputElement>('Pick a date');
const closed = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
  });

async function open(options: Parameters<typeof openTaxPage>[0] = OWED) {
  app = await openTaxPage(options);
  await pressRecord(app, 'Record payment');
  return app;
}

describe('A refused payment', () => {
  it.each([
    ['Account', 'closeChosenAccount', 'Choose an account', /Savings/],
    ['Book', 'archiveChosenBook', 'Choose a book', /Side/],
  ] as const)('keeps date, amount and note: %s', async (label, refuse, words, other) => {
    const app = await open({ ...OWED, twoBooks: true });
    await app.pick('Book', /Studio/);
    await app.user.clear(amountField());
    await app.user.type(amountField(), '70');
    await app.user.type(note(), 'by cheque');
    fireEvent.change(date(), { target: { value: '2026-12-01' } });
    await app[refuse]();
    // The window's lists still hold the choice, so only the write itself can refuse this.
    expect(field(label)).not.toHaveAccessibleDescription(words);
    expect(screen.queryByText(words)).toBeNull();
    await pressSave(app);
    expect(await screen.findByText("Couldn't save.")).toBeVisible();
    await waitFor(() => {
      expect(field(label)).toHaveAccessibleDescription(words);
    });
    expect(amountField()).toHaveValue('70');
    expect(note()).toHaveValue('by cheque');
    expect(date()).toHaveValue('2026-12-01');
    await app.pick(label, other);
    await pressSave(app);
    await closed();
    expect(await payments(app)).toMatchObject([{ amount: 7000, note: 'by cheque' }]);
  });
});

it('cannot be saved with no open Account', async () => {
  app = await openTaxPage({ ...OWED, seed: [{ sql: 'UPDATE accounts SET is_closed = 1' }] });
  await app.user.click(screen.getByRole('button', { name: /^Record payment/ }));
  await app.settle();
  expect(save()).toBeDisabled();
  expect(
    inWindow().getByText(/^Penalties, interest and income tax don't belong here\./),
  ).toBeVisible();
});

describe('A payment that still waits to be saved', () => {
  it('is in no line, and the window opened again does not count it', async () => {
    const app = await open();
    app.refuse();
    await pressSave(app);
    expect(await inWindow().findByText(KEPT_LINE)).toBeVisible();
    expect(amountField()).toHaveValue('120.00');
    expect(amountField()).toBeDisabled();
    expect(screen.queryByText(/^Paid /)).toBeNull();
    await app.user.click(inWindow().getByRole('button', { name: 'Cancel' }));
    await closed();
    await pressRecord(app, 'Record payment');
    expect(amountField()).toHaveValue('');
    expect(screen.queryByText(/^Paid /)).toBeNull();
    // The first payment lands under the open window, which counts it from then on.
    await app.mend();
    await waitFor(() => {
      expect(amountField()).toHaveValue('');
    });
    expect(screen.getByText('Paid $120.00 CAD')).toBeInTheDocument();
    expect(await payments(app)).toMatchObject([{ amount: 12000 }]);
  });

  it('closes the window once storage works again, saved once', async () => {
    const app = await open();
    app.refuse();
    await pressSave(app);
    await inWindow().findByText(KEPT_LINE);
    await pressSave(app);
    await app.mend();
    await closed();
    expect(await payments(app)).toMatchObject([{ amount: 12000 }]);
  });

  it('is dropped when another tab takes over, and nothing is stored', async () => {
    const app = await open();
    app.refuse();
    await pressSave(app);
    await inWindow().findByText(KEPT_LINE);
    app.stop();
    await app.mend();
    expect(await payments(app)).toHaveLength(0);
  });
});

describe('Several Books and currencies', () => {
  it('asks for the Book', async () => {
    const app = await open({ ...OWED, twoBooks: true });
    await pressSave(app);
    expect(field('Book')).toHaveAccessibleDescription('Choose a book');
    expect(await payments(app)).toHaveLength(0);
  });

  it('empties an untouched amount and keeps a typed one when the Account changes', async () => {
    const app = await open({ ...OWED, seed: [account('usd', 'Dollars', 'USD')] });
    await app.pick('Account', /Dollars/);
    expect(amountField()).toHaveValue('');
    await app.pick('Account', /Savings/);
    expect(amountField()).toHaveValue('120.00');
    await app.user.clear(amountField());
    await app.user.type(amountField(), '55');
    await app.pick('Account', /Dollars/);
    expect(amountField()).toHaveValue('55');
    await pressSave(app);
    await closed();
    expect(await payments(app)).toMatchObject([{ amount: 5500, currency: 'USD' }]);
  });
});

describe('Focus after the window closes', () => {
  const button = () => screen.getByRole('button', { name: /^Record payment/ });

  it('returns to the pressed button, after Cancel and after a save', async () => {
    const app = await open();
    await app.user.click(inWindow().getByRole('button', { name: 'Cancel' }));
    await closed();
    await waitFor(() => {
      expect(button()).toHaveFocus();
    });
    await pressRecord(app, 'Record payment');
    await pressSave(app);
    await closed();
    await waitFor(() => {
      expect(button()).toHaveFocus();
    });
  });

  it('goes to the heading of the filing when the button has gone', async () => {
    const app = await open();
    await app.user.clear(amountField());
    await app.user.type(amountField(), '130');
    await pressSave(app);
    await closed();
    await pressRecord(app, 'Record refund');
    await pressSave(app);
    await closed();
    await waitFor(() => {
      expect(screen.queryByRole('button', { name: /^Record refund/ })).toBeNull();
    });
    const heading = screen.getByRole('heading', { name: 'Filed on Oct 15, 2026' });
    await waitFor(() => {
      expect(heading).toHaveFocus();
    });
  });
});
