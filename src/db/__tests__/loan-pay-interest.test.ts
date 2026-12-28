// @vitest-environment node
/** Payments with interest: the row, the waiting Installments and the Loan's first Category (#800). */
import { type AccountId, type CategoryId, type Loan, type MinorUnits } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import {
  forgiveLoan,
  type LoanActionOutcome,
  payLoan,
  type PayLoanInput,
  readWaitingEntries,
} from '../repositories/loan-actions-repository';
import { getLoan } from '../repositories/loans-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { date, envAt, LOAN, openLoan, TODAY } from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const ACCOUNT = 'acc-1' as AccountId;
const BANK = 'bank' as CategoryId;
const FEES = 'fees' as CategoryId;

/** 10,000.00 over 12 months at 880.00, from an Account: 833.33 of the Loan in each, the rest interest. */
const AT_880: Partial<Loan> = {
  startMode: 'account',
  accountId: ACCOUNT,
  principal: 1_000_000 as MinorUnits,
  planKind: 'installments',
  installmentCount: 12,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: date('2027-01-10'),
  installmentPaymentAmount: 88000 as MinorUnits,
  interestCategoryId: BANK,
};

/** The same Loan before its first interest: no Category, and even Installments of 833.33. */
const NO_CATEGORY: Partial<Loan> = {
  ...AT_880,
  installmentPaymentAmount: null,
  interestCategoryId: null,
};

async function open(overrides: Partial<Loan>): Promise<void> {
  client = await openLoan(overrides);
  await client.transaction([
    accountStatement(testAccount({ id: ACCOUNT })),
    ...categorySeed([
      testCategory({ id: BANK, name: 'Bank costs' }),
      testCategory({ id: FEES, name: 'Fees' }),
    ]),
  ]);
}

const input = (over: Partial<PayLoanInput> = {}): PayLoanInput => ({
  loanId: LOAN,
  seen: null,
  amount: 88000,
  interest: 4667,
  date: TODAY,
  today: TODAY,
  accountId: ACCOUNT,
  paying: null,
  ...over,
});

const pay = (over: Partial<PayLoanInput> = {}, at = 100) =>
  payLoan(client, input(over), envAt(at, `g${String(at)}`));

async function write(outcome: LoanActionOutcome): Promise<void> {
  if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
  await client.transaction(outcome.value.statements);
}

const rows = (status: 'posted' | 'scheduled', kind = 'loan-payment') =>
  client.query<{ amount: number; interest: number | null; category: string | null }>(
    `SELECT amount, loan_interest_amount AS interest, category_id AS category FROM entries
     WHERE loan_id = ? AND kind = ? AND status = ? ORDER BY occurred_on, created_at`,
    [LOAN, kind, status],
  );

const figures = async () => {
  const loan = await getLoan(client, LOAN);
  return {
    left: loan?.remaining,
    paid: loan?.paid,
    interest: loan?.interestPaid,
    category: loan?.loan.interestCategoryId,
  };
};

/** Pays every waiting Installment with its own amount and interest. */
async function payAll(): Promise<void> {
  let at = 100;
  for (;;) {
    const [next] = await readWaitingEntries(client, LOAN);
    if (next === undefined) return;
    at += 1;
    await write(
      await pay(
        { amount: next.amount, interest: next.loanInterestAmount ?? 0, paying: next.id },
        at,
      ),
    );
  }
}

describe('a Loan paid with interest', () => {
  it.each([
    ['borrowed', -56000],
    ['lent', 56000],
  ] as const)('%s: twelve payments of 880.00 settle it and move Checking', async (side, moved) => {
    await open({ ...AT_880, direction: side });
    await payAll();
    expect(await rows('posted')).toHaveLength(12);
    expect(await figures()).toMatchObject({ left: 0, paid: 1_000_000, interest: 56000 });
    expect(await getAccountBalanceOn(client, ACCOUNT, TODAY)).toBe(moved);
  });

  it('forgives only what is left of the Loan; the payment keeps its interest (stories 61, 62)', async () => {
    await open({ ...AT_880, direction: 'lent' });
    await write(await pay());
    await write(
      await forgiveLoan(
        client,
        { loanId: LOAN, seen: null, date: TODAY, categoryId: null, left: 916667 },
        envAt(200, 'f'),
      ),
    );
    expect(await rows('posted', 'loan-forgiveness')).toEqual([
      { amount: 916667, interest: null, category: null },
    ]);
    expect(await rows('scheduled')).toEqual([]);
    expect(await rows('posted')).toEqual([{ amount: 88000, interest: 4667, category: BANK }]);
  });

  it('writes amount, interest and Category on the payment and on the last Installment', async () => {
    await open(AT_880);
    // Less interest than planned: 46.67 more goes to the Loan, so the last one has more of it.
    await write(await pay({ interest: 0 }));
    expect(await rows('posted')).toEqual([{ amount: 88000, interest: null, category: null }]);
    expect((await rows('scheduled')).at(-1)).toEqual({
      amount: 88000,
      interest: 9330,
      category: BANK,
    });
  });

  it('gives an Installment above 880.00 no interest and no Category', async () => {
    await open(AT_880);
    await write(await pay({ amount: 80000 }));
    expect((await rows('scheduled')).at(-1)).toEqual({
      amount: 91337,
      interest: null,
      category: null,
    });
    expect(await figures()).toMatchObject({ left: 924667 });
  });
});

describe('the first interest of a Loan with no interest Category', () => {
  it('gives the Loan the chosen Category with the payment, once', async () => {
    await open(NO_CATEGORY);
    const outcome = await pay({ interestCategoryId: BANK });
    await write(outcome);
    await write(outcome);
    expect(await rows('posted')).toEqual([{ amount: 88000, interest: 4667, category: BANK }]);
    expect(await figures()).toEqual({ left: 916667, paid: 83333, interest: 4667, category: BANK });
  });

  it('leaves the Loan without a Category when the payment has no interest', async () => {
    await open(NO_CATEGORY);
    await write(await pay({ interest: 0, interestCategoryId: BANK }));
    expect(await rows('posted')).toEqual([{ amount: 88000, interest: null, category: null }]);
    expect((await figures()).category).toBeNull();
  });

  it('asks for a Category again when the chosen one is gone at the read', async () => {
    await open(NO_CATEGORY);
    expect(await pay({ interestCategoryId: 'gone' as CategoryId })).toEqual({
      ok: false,
      error: 'interest-category-required',
    });
  });

  it('writes nothing when the chosen Category is deleted before the write', async () => {
    await open(NO_CATEGORY);
    const outcome = await pay({ interestCategoryId: BANK });
    await client.transaction([{ sql: 'DELETE FROM categories WHERE id = ?', params: [BANK] }]);
    await write(outcome);
    expect(await rows('posted')).toEqual([]);
    expect(await rows('scheduled')).toHaveLength(12);
    expect((await figures()).category).toBeNull();
  });

  it('keeps the Category another payment gave the Loan, even when the chosen one is gone', async () => {
    await open(NO_CATEGORY);
    await write(await pay({ interestCategoryId: BANK }));
    await write(await pay({ interestCategoryId: 'gone' as CategoryId }, 200));
    expect((await rows('posted')).map((row) => row.category)).toEqual([BANK, BANK]);
    expect((await figures()).category).toBe(BANK);
  });
});
