/** #707: the save of a Loan edit while an Account it stands on is closed, on the real database. */
import { describe, expect, it } from 'vitest';

import { type AccountId, type CivilDate, type CurrencyCode, type MinorUnits } from '@/domain';

import { accountStatement, testAccount } from '../testing/account-fixture';
import { testLoan } from '../testing/loan-fixture';
import { openSaveApp } from './store-financed-save-setup';
import { COSTS } from './tax-gap-setup';

/** 50,000.00 borrowed into Bank, in 4 monthly Installments of 12,500.00. */
const loan = testLoan({
  direction: 'borrowed',
  principal: 5000000 as MinorUnits,
  startMode: 'account',
  accountId: 'acc-bank' as AccountId,
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: '2027-01-05' as CivilDate,
  monthlyPayment: 1250000 as MinorUnits,
});
const corrected = { ...loan, principal: 500000 as MinorUnits };
const renamed = { ...loan, name: 'Car loan' };
const moved = { ...loan, accountId: 'acc-two' as AccountId };

/** What the first Entry's Closed Account fixes, besides the amount. */
const FIXED = [
  ['side', { ...loan, direction: 'lent' as const }],
  ['currency', { ...loan, currency: 'EUR' as CurrencyCode, accountId: 'acc-eur' as AccountId }],
  [
    'start mode',
    { ...loan, startMode: 'none' as const, accountId: null, countedCategoryId: COSTS },
  ],
] as const;

const close = (id: string) => ({
  sql: 'UPDATE accounts SET is_closed = 1, updated_at = updated_at + 1 WHERE id = ?',
  params: [id],
});

/** Each way to lock the amount: the statements run after the Loan is created. */
const CASES = [
  ['the Loan’s Account is closed', 'acc-bank', [close('acc-bank')]],
  [
    'only the first Entry’s Account is closed',
    'acc-old',
    [
      {
        sql: `UPDATE entries SET account_id = 'acc-old' WHERE loan_id = ? AND kind = 'loan-principal'`,
        params: [loan.id],
      },
      close('acc-old'),
    ],
  ],
] as const;

describe.each(CASES)('saving a Loan edit while %s', (_, closed, then) => {
  async function open() {
    const app = await openSaveApp([
      accountStatement(testAccount({ id: 'acc-bank' as AccountId, name: 'Bank' })),
      accountStatement(testAccount({ id: 'acc-old' as AccountId, name: 'Old' })),
      accountStatement(testAccount({ id: 'acc-two' as AccountId, name: 'Two' })),
      accountStatement(
        testAccount({ id: 'acc-eur' as AccountId, name: 'Euro', currency: 'EUR' as CurrencyCode }),
      ),
    ]);
    await app.create(loan);
    await app.write(then);
    app.disk.writes = 0;
    const loans = () => app.client.query('SELECT * FROM loans ORDER BY id');
    const entries = () => app.client.query('SELECT * FROM entries ORDER BY id');
    /** The closed Account's balance, from its Posted Entries. */
    const balance = async () =>
      (
        await app.client.query<{ total: number }>(
          `SELECT coalesce(sum(CASE direction WHEN 'inflow' THEN amount ELSE -amount END), 0)
             AS total FROM entries WHERE account_id = ? AND status = 'posted'`,
          [closed],
        )
      )[0]?.total;
    return { ...app, loans, entries, balance };
  }

  it('refuses a changed amount and leaves the Loan, its rows and stamps as stored', async () => {
    const app = await open();
    const before = [await app.loans(), await app.entries()];
    expect(await app.balance()).toBe(5000000);
    let outcome: unknown;
    try {
      outcome = await app.save(corrected);
    } catch (error) {
      outcome = error;
    }
    expect(JSON.stringify(outcome)).toContain('account-closed');
    await app.tracker.flush();
    expect(app.disk.writes).toBe(0);
    expect([await app.loans(), await app.entries()]).toEqual(before);
  });

  it('stores a new name once, with the amount and the balance as before', async () => {
    const app = await open();
    await app.save(renamed);
    await app.tracker.flush();
    expect(app.disk.writes).toBe(1);
    expect(await app.loanNow(loan.id)).toMatchObject({ name: 'Car loan', principal: 5000000 });
    expect(await app.start(loan.id)).toMatchObject({ amount: 5000000 });
    expect(await app.balance()).toBe(5000000);
  });

  it.each(FIXED)('refuses a changed %s and leaves everything as stored', async (_name, wish) => {
    const app = await open();
    const before = [await app.loans(), await app.entries()];
    const outcome = await app.save(wish);
    expect(outcome).toMatchObject({ kind: 'refused', refusal: { reason: 'account-closed' } });
    await app.tracker.flush();
    expect(app.disk.writes).toBe(0);
    expect([await app.loans(), await app.entries()]).toEqual(before);
  });

  it('moves the Loan to another Account once, with the first Entry where it was', async () => {
    const app = await open();
    await app.save(moved);
    await app.tracker.flush();
    expect(app.disk.writes).toBe(1);
    expect(await app.loanNow(loan.id)).toMatchObject({ accountId: 'acc-two', principal: 5000000 });
    expect(await app.start(loan.id)).toMatchObject({ account_id: closed, amount: 5000000 });
    expect(await app.balance()).toBe(5000000);
  });
});
