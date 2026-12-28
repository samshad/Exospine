/** #707 F and G: side, start mode, currency and Account in Edit loan. */
import { within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  balanceOf,
  closeAccount,
  expectClosedRefusal,
  FIRST_ENTRY_ACCOUNT_CLOSED,
  LOAN_ACCOUNT_CLOSED,
  moveToSavings,
  offeredAccounts,
  openClosedLoan,
  ROW_NOTE,
  SAVINGS,
  setDecemberClock,
} from './helpers/loan-amount-closed-setup';
import { FOUR, openAccountLoan } from './helpers/loan-amount-save-setup';
import { SAVED } from './helpers/loan-edit-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
setDecemberClock();

const PLANS = [
  ['a Flexible Loan', {}, LOAN_ACCOUNT_CLOSED, 'acc-bank'],
  ['an Installments Loan', FOUR, LOAN_ACCOUNT_CLOSED, 'acc-bank'],
  ['a Loan whose first Entry alone is closed', {}, FIRST_ENTRY_ACCOUNT_CLOSED, 'acc-old'],
] as const;

type App = Awaited<ReturnType<typeof openAccountLoan>>;

const radios = (app: App, name: string | RegExp) =>
  within(app.editor().getByRole('radiogroup', { name })).getAllByRole('radio');

const sideAndStart = (app: App) => [
  ...radios(app, 'Lent or borrowed'),
  ...radios(app, /^Where did the money/),
];

/** The currency pills, where the form shows them. */
const currencies = (app: App) =>
  app
    .editor()
    .queryAllByRole('radiogroup', { name: 'Currency' })
    .flatMap((group) => within(group).getAllByRole('radio'));

/** The Loan's Account and where its first Entry stands. */
const accounts = async (app: App) =>
  (
    await app.query<{ loan: string; row: string }>(
      `SELECT l.account_id AS loan, e.account_id AS row FROM loans l JOIN entries e
       ON e.loan_id = l.id AND e.kind = 'loan-principal' WHERE l.id = 'l1'`,
    )
  )[0];

const everything = async (app: App) => [
  await app.query('SELECT * FROM loans ORDER BY id'),
  await app.query('SELECT * FROM entries ORDER BY id'),
];

describe.each(PLANS)('Edit loan on %s, with no payments', (_, plan, more, closed) => {
  const open = () => openClosedLoan(plan, [...more, SAVINGS]);

  it('has side and start mode read-only, with the note', async () => {
    const app = await open();
    expect(app.editor().getByText(ROW_NOTE)).toBeVisible();
    for (const radio of sideAndStart(app)) expect(radio).toBeDisabled();
  });

  it('offers no way to another currency', async () => {
    const app = await open();
    for (const radio of currencies(app)) expect(radio).toBeDisabled();
    const offered = await offeredAccounts(app);
    expect(offered.filter((name) => name.startsWith('Euro'))).toEqual([]);
    expect(offered.some((name) => name.startsWith('Savings'))).toBe(true);
  });

  it('moves to another Account and leaves the first Entry where it was', async () => {
    const app = await open();
    await moveToSavings(app);
    await app.save();
    await app.closed();
    expect(app.said()).toEqual([SAVED]);
    expect(await accounts(app)).toEqual({ loan: 'acc-two', row: closed });
    expect(await balanceOf(app, closed)).toBe(5000000);
  });
});

describe('Edit loan while the Account is open', () => {
  it('leaves side, start mode and currency free, with no note', async () => {
    const app = await openAccountLoan({}, [SAVINGS]);
    expect(app.editor().queryByText(ROW_NOTE)).toBeNull();
    for (const radio of sideAndStart(app)) expect(radio).toBeEnabled();
    const offered = await offeredAccounts(app);
    expect(offered.some((name) => name.startsWith('Euro'))).toBe(true);
  });

  it('moves the first Entry with the Loan', async () => {
    const app = await openAccountLoan({}, [SAVINGS]);
    await moveToSavings(app);
    await app.save();
    await app.closed();
    expect(app.said()).toEqual([SAVED]);
    expect(await accounts(app)).toEqual({ loan: 'acc-two', row: 'acc-two' });
    expect(await balanceOf(app, 'acc-bank')).toBe(0);
    expect(await balanceOf(app, 'acc-two')).toBe(5000000);
  });
});

describe('the Account is closed while a changed side is typed', () => {
  it('refuses with one message and changes nothing', async () => {
    const app = await openAccountLoan();
    const other = radios(app, 'Lent or borrowed').find(
      (radio) => radio.getAttribute('aria-checked') !== 'true',
    );
    if (other === undefined) throw new Error('no other side');
    await app.user.click(other);
    expect(other).toBeChecked();
    const before = await everything(app);
    await app.meanwhile([closeAccount('acc-bank')]);
    await app.save();
    expectClosedRefusal(app.said());
    expect(await everything(app)).toEqual(before);
    expect(await balanceOf(app, 'acc-bank')).toBe(5000000);
  });
});
