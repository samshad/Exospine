/** A payment with interest that is kept: all of it is written once, or nothing (#800, plan 7.4). */
import type { AccountId, CategoryId, EntryId, MinorUnits } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { usePayLoan } from '../hooks/use-loan-actions';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { wrapperFor } from '../testing/query-wrapper';
import { setUp } from './installment-race-setup';
import { date, LOAN } from './loan-action-setup';

const ACCOUNT = 'acc-1' as AccountId;
const BANK = 'bank' as CategoryId;
const TODAY = date('2027-02-20');

/** 10,000.00 over 12 months from an Account, with no interest Category and no payment yet. */
async function open() {
  const setup = await setUp(undefined, {
    startMode: 'account',
    accountId: ACCOUNT,
    principal: 1_000_000 as MinorUnits,
    planKind: 'installments',
    installmentCount: 12,
    intervalCount: 1,
    intervalUnit: 'monthly',
    firstDueDate: date('2027-01-10'),
  });
  const { db, database, disk, first } = setup;
  await db.transaction([
    accountStatement(testAccount({ id: ACCOUNT })),
    ...categorySeed([testCategory({ id: BANK, name: 'Bank costs' })]),
  ]);
  const works = db.transaction.bind(db);
  const posted = () =>
    db.query<{ amount: number; interest: number | null; category: string | null }>(
      `SELECT amount, loan_interest_amount AS interest, category_id AS category FROM entries
       WHERE loan_id = ? AND kind = 'loan-payment' AND status = 'posted' ORDER BY created_at`,
      [LOAN],
    );
  const waiting = () =>
    db.query<{ id: EntryId }>(
      `SELECT id FROM entries WHERE loan_id = ? AND status = 'scheduled' ORDER BY occurred_on`,
      [LOAN],
    );
  const category = async () =>
    (
      await db.query<{ id: string | null }>(
        'SELECT interest_category_id AS id FROM loans WHERE id = ?',
        [LOAN],
      )
    )[0]?.id;
  const { result } = renderHook(() => usePayLoan(), { wrapper: wrapperFor(database) });
  /** Record payment of 880.00 with 46.67 of interest on the first Installment; `exact` is Pay now. */
  const pay = (exact = false) =>
    result.current.mutateAsync({
      loanId: LOAN,
      seen: null,
      amount: 88000,
      interest: 4667,
      interestCategoryId: BANK,
      date: TODAY,
      today: TODAY,
      accountId: ACCOUNT,
      paying: first.id,
      exact,
    });
  const flush = () => act(() => database.tracker.flush());
  const unsaved = () => database.tracker.getState().unsavedCount;
  return { database, db, disk, works, first, pay, posted, waiting, category, flush, unsaved };
}

type Setup = Awaited<ReturnType<typeof open>>;

/** The press writes nothing, so it is kept; `meanwhile` runs before it is tried again. */
async function keptThen(setup: Setup, exact: boolean, meanwhile: () => Promise<unknown>) {
  setup.disk.failing = true;
  await act(() => expect(setup.pay(exact)).rejects.toThrow('Not saved yet'));
  expect(await setup.posted()).toEqual([]);
  expect(await setup.category()).toBeNull();
  setup.disk.failing = false;
  await meanwhile();
  await setup.flush();
  expect(setup.unsaved()).toBe(0);
}

const PAID = { amount: 88000, interest: 4667, category: BANK };

/** Another press, not through the hook, pays the same Installment 500.00 with no interest. */
const paidElsewhere = (setup: Setup) => () =>
  setup.works([
    {
      sql: `UPDATE entries SET status = 'posted', amount = 50000, updated_at = 999 WHERE id = ?`,
      params: [setup.first.id],
    },
  ]);

describe('a payment with interest that is kept', () => {
  it('is written with its Category once storage recovers', async () => {
    const setup = await open();
    await keptThen(setup, false, () => Promise.resolve());
    expect(await setup.posted()).toEqual([PAID]);
    expect(await setup.category()).toBe(BANK);
    expect(await setup.waiting()).toHaveLength(11);
  });

  it('is written once when its answer is lost and it is sent again', async () => {
    const setup = await open();
    let kept: readonly Statement[] | null = null;
    setup.db.transaction = async (statements) => {
      kept ??= statements;
      await setup.works(statements);
      if (statements === kept) throw new Error('answer lost');
    };
    await act(() => expect(setup.pay()).rejects.toThrow('Not saved yet'));
    setup.db.transaction = setup.works;
    await setup.flush();
    expect(await setup.posted()).toEqual([PAID]);
    expect(await setup.category()).toBe(BANK);
    expect(await setup.waiting()).toHaveLength(11);
    expect(setup.unsaved()).toBe(0);
  });

  it('takes the next Installment with the typed interest when its own is paid meanwhile', async () => {
    const setup = await open();
    await keptThen(setup, false, paidElsewhere(setup));
    expect(await setup.posted()).toContainEqual(PAID);
    expect(await setup.posted()).toHaveLength(2);
    expect(await setup.category()).toBe(BANK);
    expect(await setup.waiting()).toHaveLength(10);
  });

  it('writes nothing for Pay now when its Installment is paid meanwhile', async () => {
    const setup = await open();
    await keptThen(setup, true, paidElsewhere(setup));
    expect(await setup.posted()).toEqual([{ amount: 50000, interest: null, category: null }]);
    expect(await setup.category()).toBeNull();
  });

  it('writes nothing, and no Category, when the Loan is deleted meanwhile', async () => {
    const setup = await open();
    await keptThen(setup, false, () =>
      setup.works([
        { sql: 'DELETE FROM entries WHERE loan_id = ?', params: [LOAN] },
        { sql: 'DELETE FROM loans WHERE id = ?', params: [LOAN] },
      ]),
    );
    expect(await setup.posted()).toEqual([]);
  });
});
