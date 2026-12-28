// @vitest-environment node
import {
  type CategoryId,
  checkLoanEdit,
  type Entry,
  type Loan,
  type LoanId,
  loanForgiven,
  loanPaymentsMade,
  loanPaid,
  loanRemaining,
  loanStarted,
  loanTotals,
  type MinorUnits,
  TOO_LARGE,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { readLoanEdit } from '../repositories/loan-save-repository';
import { listLoans, listLoanTotals } from '../repositories/loans-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const amount = (n: number) => n as MinorUnits;
const LENT = testLoan({ id: 'l1' as LoanId, principal: amount(100000) });
const OWED = testLoan({ id: 'l2' as LoanId, direction: 'borrowed', principal: amount(50000) });
const USD = testLoan({
  id: 'l3' as LoanId,
  currency: 'USD' as Loan['currency'],
  principal: amount(9000),
});
const interest = (value: number) => ({ loanInterestAmount: amount(value) });
const WAITING = { status: 'scheduled', dueOn: '2026-12-20' as Entry['dueOn'] } as const;
const row = (
  key: string,
  loanId: string,
  kind: Entry['kind'],
  value: number,
  over: Partial<Entry> = {},
) => made(key, '2026-12-05', { kind, loanId, amount: amount(value), categoryId: null, ...over });

const CASES: [string, Loan[], Entry[]][] = [
  ['no Entries', [LENT, OWED], []],
  ['a Principal row replaces the Principal', [LENT], [row('p', 'l1', 'loan-principal', 120000)]],
  [
    'payments and forgiveness',
    [LENT, OWED],
    [
      row('p', 'l1', 'loan-principal', 100000),
      row('a', 'l1', 'loan-payment', 30000),
      row('f', 'l1', 'loan-forgiveness', 20000),
      row('b', 'l2', 'loan-payment', 50000),
    ],
  ],
  [
    'Scheduled and Skipped rows never count',
    [LENT],
    [
      row('s', 'l1', 'loan-payment', 1000, {
        status: 'scheduled',
        dueOn: '2026-12-20' as Entry['dueOn'],
      }),
      row('k', 'l1', 'loan-payment', 2000, { status: 'skipped' }),
    ],
  ],
  [
    'another currency never counts',
    [LENT, USD],
    [
      row('a', 'l1', 'loan-payment', 1000),
      row('u', 'l1', 'loan-payment', 4000, { currency: 'USD' as Entry['currency'] }),
      row('v', 'l3', 'loan-payment', 4000, { currency: 'USD' as Entry['currency'] }),
    ],
  ],
  ['paid past Started floors at zero', [LENT], [row('a', 'l1', 'loan-payment', 150000)]],
  [
    'payments with interest, beside one without',
    [LENT, OWED],
    [
      row('a', 'l1', 'loan-payment', 88000, interest(4667)),
      row('b', 'l1', 'loan-payment', 1000),
      row('c', 'l2', 'loan-payment', 45000, interest(5000)),
      row('s', 'l1', 'loan-payment', 88000, { ...WAITING, ...interest(4667) }),
    ],
  ],
];

const readFirst = async (entries: readonly Entry[], loan = LENT) => {
  client = await openLedger(entries);
  await client.transaction([loanStatement(loan)]);
  return (await listLoans(client, { kind: 'all' }))[0];
};

describe('the interest of a Loan', () => {
  it('is $560.00 after the 12 payments of the $880.00 example, and Paid is the Loan', async () => {
    const payments = Array.from({ length: 12 }, (_, n) =>
      row(`p${String(n)}`, 'l1', 'loan-payment', 88000, interest(n === 11 ? 4663 : 4667)),
    );
    const item = await readFirst(payments, testLoan({ ...LENT, principal: amount(1000000) }));
    expect(item).toMatchObject({ paid: 1000000, remaining: 0 });
    expect(item).toMatchObject({ interestPaid: 56000, hasInterest: true });
  });

  it('is $0.00 paid, and there, while only a waiting Installment has it', async () => {
    const item = await readFirst([
      row('a', 'l1', 'loan-payment', 1000),
      row('s', 'l1', 'loan-payment', 88000, { ...WAITING, ...interest(4667) }),
    ]);
    expect(item).toMatchObject({ paid: 1000, interestPaid: 0, hasInterest: true });
  });

  it('is none without it, and a Skipped or other-currency row does not give it', async () => {
    const item = await readFirst([
      row('a', 'l1', 'loan-payment', 1000),
      row('k', 'l1', 'loan-payment', 2000, { status: 'skipped', ...interest(100) }),
      row('u', 'l1', 'loan-payment', 4000, {
        currency: 'USD' as Entry['currency'],
        ...interest(200),
      }),
      row('s', 'l1', 'loan-payment', 1000, WAITING),
    ]);
    expect(item).toMatchObject({ paid: 1000, interestPaid: 0, hasInterest: false });
  });

  it('reads as too large on its own, beside a Paid that is not', async () => {
    const big = Number.MAX_SAFE_INTEGER - 1;
    const item = await readFirst(
      [1, 2, 3].map((n) => row(`h${String(n)}`, 'l1', 'loan-payment', big, interest(big - 1))),
    );
    expect(item).toMatchObject({ paid: 3, interestPaid: TOO_LARGE, hasInterest: true });
  });

  it('reaches the check of a save: the Category of a payment with interest stays', async () => {
    const stored = { interestCategoryId: 'cat-groceries' as CategoryId };
    const start = { startMode: 'account', accountId: testAccount().id } as const;
    const loan = testLoan({ ...LENT, ...start, ...stored });
    await readFirst([row('a', 'l1', 'loan-payment', 88000, interest(4667))], loan);
    await client.transaction([accountStatement(testAccount())]);
    const basis = await readLoanEdit(client, loan.id);
    if (basis === null) throw new Error('missing loan');
    const startOn = '2026-12-01' as Entry['occurredOn'];
    const save = (next: Loan) => checkLoanEdit({ loan: next, startOn }, basis.read, basis.lists);
    expect(save({ ...loan, interestCategoryId: null })).toMatchObject({
      error: { reason: 'invalid', problems: ['interest-category-in-use'] },
    });
    expect(save({ ...loan, name: 'Sam' })).toMatchObject({ ok: true });
  });
});

describe('SQL Loan totals agree with the domain', () => {
  it.each(CASES)('%s', async (_name, loans, entries) => {
    client = await openLedger(entries);
    await client.transaction(loans.map(loanStatement));
    const items = await listLoans(client, { kind: 'all' });
    expect(items).toHaveLength(loans.length);
    const expected = loans.map((loan) => {
      const started = loanStarted(loan, entries.map(asLoanEntry));
      const paid = loanPaid(loan, entries.map(asLoanEntry));
      const forgiven = loanForgiven(loan, entries.map(asLoanEntry));
      const paymentsMade = loanPaymentsMade(loan, entries.map(asLoanEntry));
      const remaining = loanRemaining(started, paid, forgiven);
      return { loan, started, paid, forgiven, remaining, paymentsMade };
    });
    for (const want of expected) {
      expect(items.find((item) => item.loan.id === want.loan.id)).toMatchObject({
        started: want.started,
        paid: want.paid,
        forgiven: want.forgiven,
        remaining: want.remaining,
        paymentsMade: want.paymentsMade,
      });
    }
    const totals = loanTotals(
      expected.map((want) => ({
        direction: want.loan.direction,
        currency: want.loan.currency,
        remaining: want.remaining,
        nextDue: soonest(want.loan, entries),
      })),
    );
    expect(await listLoanTotals(client, { kind: 'all' })).toEqual(totals);
  });

  it('counts the Posted rows besides the first Principal and reads the Start date (S2)', async () => {
    const entries = [
      row('p1', 'l1', 'loan-principal', 100000, {
        occurredOn: '2026-12-03' as Entry['occurredOn'],
      }),
      row('p2', 'l1', 'loan-principal', 20000, { occurredOn: '2026-12-09' as Entry['occurredOn'] }),
      row('p3', 'l2', 'loan-principal', 50000),
      row('f', 'l2', 'loan-forgiveness', 1000),
      row('s', 'l2', 'loan-payment', 1000, {
        status: 'scheduled',
        dueOn: '2026-12-20' as Entry['dueOn'],
      }),
    ];
    client = await openLedger(entries);
    await client.transaction([loanStatement(LENT), loanStatement(OWED)]);
    const items = await listLoans(client, { kind: 'all' });
    const of = (id: string) => items.find((item) => item.loan.id === id);
    expect(of('l1')).toMatchObject({ otherRows: 1, startDate: '2026-12-03' });
    expect(of('l2')).toMatchObject({ otherRows: 1, startDate: '2026-12-05' });
  });

  it('agrees on a too-large Paid', async () => {
    const big = Number.MAX_SAFE_INTEGER - 1;
    const entries = [1, 2, 3].map((n) => row(`h${String(n)}`, 'l1', 'loan-payment', big));
    client = await openLedger(entries);
    await client.transaction([loanStatement(LENT)]);
    const [item] = await listLoans(client, { kind: 'all' });
    expect(item?.paid).toBe(TOO_LARGE);
    expect(loanPaid(LENT, entries.map(asLoanEntry))).toBe(TOO_LARGE);
  });
});

const asLoanEntry = (e: Entry) => ({
  loanId: e.loanId,
  kind: e.kind,
  status: e.status,
  currency: e.currency,
  amount: e.amount,
  loanInterestAmount: e.loanInterestAmount,
});

/** The soonest due date of the Loan's waiting Installments, the way the domain is handed it. */
function soonest(loan: Loan, entries: readonly Entry[]) {
  const dues = entries
    .filter((e) => e.loanId === loan.id && e.status === 'scheduled' && e.kind === 'loan-payment')
    .flatMap((e) => (e.dueOn === null ? [] : [e.dueOn]))
    .sort();
  return dues[0] ?? null;
}
