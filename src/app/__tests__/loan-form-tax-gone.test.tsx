/** The line that says a stored tax goes with this save, under the choice that takes it (#710). */
import type { Statement } from '@/db';
import { accountStatement, testAccount } from '@/db/testing';
import type { AccountId, CurrencyCode } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BOOKS_SEED, HELP, openLoanTax, SEED, storedTax, till } from './helpers/loan-tax-app';
import { startClock } from './helpers/schedule-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const REMOVED = 'The tax of $150.00 USD will be removed when you save.';
const BOTH = `${REMOVED} The loan amount stays the same.`;

const open = (seed: readonly Statement[] = SEED, ...more: Statement[]) =>
  openLoanTax([...seed, ...till(), storedTax(15000), ...more]);
type App = Awaited<ReturnType<typeof open>>;

/** What the line says; null when there is none, and never two. */
const said = (app: App) => app.editor().queryByText(/will be removed/)?.textContent ?? null;

/** The line stands right under the control of `role` named `name`, and is a status. */
const under = (app: App, role: 'radio' | 'combobox', name: string | RegExp) => {
  const line = app.editor().getByText(/will be removed/);
  expect(line.getAttribute('role')).toBe('status');
  const control = app.editor().getByRole(role, { name });
  expect(line.previousElementSibling?.contains(control)).toBe(true);
};

const lent = (app: App) => app.press('Lent', 'radio');
const borrowed = (app: App) => app.press('Borrowed', 'radio');
const account = (app: App) => app.press('Into one of my accounts', 'radio');
const straight = (app: App) => app.press(/^Straight to a purchase/, 'radio');
const home = (app: App) => app.pickBook(/Personal|Home/);
const shop = (app: App) => app.pickBook(/Shop/);

describe('the line that the tax will be removed', () => {
  it.each([
    ['Lent', lent, borrowed, 'radio', 'Lent'],
    ['the account choice', account, straight, 'radio', 'Into one of my accounts'],
    ['a Home Book', home, shop, 'combobox', /Book/],
  ] as const)('shows under %s and goes when changed back', async (_, away, back, role, name) => {
    const app = await open();
    expect(said(app)).toBeNull();
    await away(app);
    expect(said(app)).toBe(BOTH);
    under(app, role, name);
    await back(app);
    expect(said(app)).toBeNull();
    expect(app.editor().getByText(HELP)).toBeTruthy();
    expect(app.taxField('Tax Amount').value).toBe('150.00');
  });

  it('follows the last choice pressed until none takes the tax', async () => {
    const app = await open();
    await lent(app);
    await home(app);
    expect(said(app)).toBe(BOTH);
    under(app, 'combobox', /Book/);
    await shop(app);
    under(app, 'radio', 'Lent');
    await home(app);
    await borrowed(app);
    under(app, 'combobox', /Book/);
    await shop(app);
    expect(said(app)).toBeNull();
  });

  it('leaves out the second sentence beside a new amount, until it is typed back', async () => {
    const app = await open();
    await lent(app);
    await app.type('Loan amount', '900');
    expect(said(app)).toBe(REMOVED);
    await app.type('Loan amount', '1150');
    expect(said(app)).toBe(BOTH);
  });

  it('leaves it out for an Account in another currency', async () => {
    const euro = testAccount({ id: 'euro' as AccountId, currency: 'EUR' as CurrencyCode });
    const app = await open(SEED, accountStatement({ ...euro, name: 'Euros' }));
    await account(app);
    await app.user.click(app.editor().getByRole('combobox', { name: /Account/ }));
    await app.user.click(await screen.findByRole('option', { name: /Euros/ }));
    await app.settle();
    expect(said(app)).toBe(REMOVED);
  });

  it.each([
    ['Tax on', SEED],
    ['Tax off', BOOKS_SEED],
  ])('is what the save does: no tax, the same amount (%s)', async (_, seed) => {
    const app = await open(seed);
    await home(app);
    expect(said(app)).toBe(BOTH);
    await app.save();
    expect(await app.start()).toMatchObject({ tax_amount: null, amount: 115000 });
  });

  it('writes the tax in the person’s decimal mark', async () => {
    const setting = (key: string, value: string): Statement => ({
      sql: 'INSERT INTO synced_settings (key, value, updated_at) VALUES (?, ?, 1)',
      params: [key, value],
    });
    const app = await openLoanTax([
      ...SEED,
      setting('customNumberFormat', 'true'),
      setting('thousandsSeparator', '.'),
      setting('decimalSeparator', ','),
      ...till('EUR'),
      storedTax(15000),
    ]);
    await lent(app);
    expect(said(app)).toContain('The tax of €150,00 EUR will be removed');
  });

  it.each([
    ['a tax of zero', [storedTax(0)]],
    ['no tax', []],
    ['no start row', [{ sql: "DELETE FROM entries WHERE kind = 'loan-principal'", params: [] }]],
  ])('says nothing for %s', async (_, more) => {
    const app = await openLoanTax([...SEED, ...till(), ...more]);
    await lent(app);
    expect(said(app)).toBeNull();
    await home(app);
    expect(said(app)).toBeNull();
  });

  it('says nothing once the screen takes a tax, though the saved Home Loan did not', async () => {
    const atHome = {
      sql: "UPDATE loans SET book_id = (SELECT id FROM books WHERE kind <> 'business' LIMIT 1)",
      params: [],
    };
    const app = await open(SEED, atHome);
    await lent(app);
    expect(said(app)).toBe(BOTH);
    await borrowed(app);
    await shop(app);
    expect(said(app)).toBeNull();
    expect(app.editor().getByText(HELP)).toBeTruthy();
  });

  it('says nothing for a new Loan', async () => {
    const app = await openLoanTax(SEED, '/plan/loans/new', 'New loan');
    await borrowed(app);
    await straight(app);
    await shop(app);
    await app.press(/^HST/);
    await lent(app);
    expect(app.editor().queryByText(/will be removed/)).toBeNull();
  });
});
