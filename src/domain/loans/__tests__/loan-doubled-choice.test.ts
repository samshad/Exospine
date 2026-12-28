import { describe, expect, it } from 'vitest';

import {
  type AccountId,
  type CategoryId,
  doubledChoice,
  type DoubledChoice,
  type Entry,
  type Loan,
  type LoanEditLists,
  loanFault,
  loanForgiven,
  loanPaid,
  loanPaymentsMade,
  loanStarted,
  type LoanSums,
  planPayment,
  utcMillis,
} from '../..';
import { account } from '../../__tests__/standard-entry-fixtures';
import { homeBook } from '../../schedule/__tests__/schedule-fixtures';
import {
  FOUR,
  installment,
  paid,
  planLoan,
  planOf,
  principal,
  STORED,
} from './loan-fault-fixtures';
import { day, entryId, m } from './loan-fixtures';

const TRANSPORT = 'transport' as CategoryId;
const lists: LoanEditLists = { accounts: [], books: [homeBook()] };

const sumsOf = (loan: Loan, rows: readonly Entry[]): LoanSums => ({
  loan,
  started: loanStarted(loan, rows),
  paid: loanPaid(loan, rows),
  forgiven: loanForgiven(loan, rows),
  paymentsMade: loanPaymentsMade(loan, rows),
  otherRows: rows.filter((row) => row.status === 'posted' && row.kind !== 'loan-principal').length,
});

/** The choice on a Loan with these rows, the first Principal row added. */
function choose(
  rows: readonly Entry[],
  over: Partial<Loan> = {},
  books = lists,
  startOn = '2026-02-01',
): DoubledChoice {
  const loan = planLoan({ countedCategoryId: TRANSPORT, ...over });
  const all = [principal({ currency: loan.currency, amount: loan.principal }), ...rows];
  const fault = loanFault(loan, all);
  if (fault?.kind !== 'doubled') throw new Error('not doubled');
  return doubledChoice(fault, sumsOf(loan, all), day(startOn), books);
}

/** `one 1>9`: the set written at 1 stays, the one written at 9 goes. */
function named(choice: DoubledChoice): string {
  const sets = choice.options.map(
    ({ stays, goes }) => `${String(stays.createdAt)}>${String(goes.createdAt)}`,
  );
  return [choice.kind, ...sets].join(' ');
}

const LATER = ['02-15', '03-15', '04-15', '05-15'] as const;
const OLD = planOf(1, FOUR);
const NEW = planOf(9, FOUR);
const MOVED = ['01-10', '02-14', '03-10', '04-10'] as const;
const PAID = paid('p');
const small = (id: string) => paid(id, { amount: m(5000) });
const FOUR_SMALL = ['a', 'b', 'c', 'd'].map(small);
/** Every row of a set, 200.00 each. */
const of200 = (time: number) => planOf(time, FOUR, { amount: m(20000) });
/** 300.00 each, with this interest per row: 1,000.00 pays back the Loan when it sums to 200.00. */
const at300 = (time: number, interests: readonly number[]) =>
  FOUR.map((date, n) =>
    installment(`2027-${date}`, time, {
      amount: m(30000),
      loanInterestAmount: m(interests[n] ?? 0),
    }),
  );
const EVEN_INTEREST = [5000, 5000, 5000, 5000] as const;
/** 1,000.00 as 400, 200, 200, 200. */
const uneven = (time: number) =>
  FOUR.map((date, n) => installment(`2027-${date}`, time, { amount: m(n === 0 ? 40000 : 20000) }));

type Case = [name: string, rows: readonly Entry[], result: string, over?: Partial<Loan>];

describe('doubledChoice: which set stays', () => {
  it.each<Case>([
    ['A1: the same plan twice, the older stays', [...OLD, ...NEW], 'one 1>9'],
    ['A1: whatever the order of the rows', [...NEW, ...OLD], 'one 1>9'],
    ['A1: an uneven plan twice', [...uneven(1), ...uneven(9)], 'one 1>9'],
    ['A1: four small payments', [...FOUR_SMALL, ...of200(1), ...of200(9)], 'one 1>9'],
    ['A2: one paid out of the older set', [PAID, ...OLD.slice(1), ...NEW], 'one 1>9'],
    ['A2: one paid out of the newer set', [PAID, ...OLD, ...NEW.slice(1)], 'one 9>1'],
    ['A3: other dates', [...OLD, ...planOf(9, LATER)], 'two 1>9 9>1'],
    ['A3: an uneven older set', [...uneven(1), ...NEW], 'two 1>9 9>1'],
    [
      'A3: another number of payments',
      [...OLD, ...planOf(9, FOUR.slice(0, 2), { amount: m(50000) })],
      'two 1>9 9>1',
    ],
    [
      'A3: twins in another Account',
      [...OLD, ...planOf(9, FOUR, { accountId: 'other' as AccountId })],
      'two 1>9 9>1',
    ],
    [
      'A3: twins in another Category',
      [...OLD, ...planOf(9, FOUR, { categoryId: 'other' as CategoryId })],
      'two 1>9 9>1',
    ],
    [
      'A3: twins with another interest',
      [...at300(1, EVEN_INTEREST), ...at300(9, [4000, 6000, 5000, 5000])],
      'two 1>9 9>1',
    ],
    [
      'A1: the same plan with interest twice',
      [...at300(1, EVEN_INTEREST), ...at300(9, EVEN_INTEREST)],
      'one 1>9',
    ],
    ['A4: other dates, one paid', [PAID, ...OLD.slice(1), ...planOf(9, LATER)], 'only 1>9'],
    [
      'A4: twins in another Account, one paid',
      [PAID, ...OLD, ...planOf(9, FOUR.slice(1), { accountId: 'other' as AccountId })],
      'only 9>1',
    ],
    [
      'A4: more rows go than were paid',
      [PAID, ...OLD.slice(1), ...NEW, installment('2027-05-10', 9)],
      'only 1>9',
    ],
    ['A5: one paid out of each set', [PAID, paid('q'), ...OLD.slice(1), ...NEW.slice(1)], 'none'],
    ['A5: a payment of another amount', [small('a'), ...OLD, ...NEW], 'none'],
    ['A5: all paid', [paid('p', { amount: m(100000) }), ...OLD, ...NEW], 'none'],
    [
      'A5: all forgiven',
      [
        paid('f', { kind: 'loan-forgiveness', direction: 'outflow', amount: m(100000) }),
        ...OLD,
        ...NEW,
      ],
      'none',
    ],
    ['A5: a third set', [...OLD, ...NEW, ...planOf(12, FOUR)], 'none'],
    ['A5: one row more, by hand', [...OLD, ...NEW, installment('2027-06-01', 12)], 'none'],
  ])('%s', (_, rows, result, over) => {
    expect(named(choose(rows, over))).toBe(result);
  });

  it.each<Case>([
    ['A2, in the set that stays', [PAID, ...planOf(1, MOVED).slice(1), ...NEW], 'none'],
    ['A2, in the set that goes', [PAID, ...OLD.slice(1), ...planOf(9, MOVED)], 'only 1>9'],
    [
      'A4, in the set that stays',
      [PAID, ...planOf(1, MOVED.slice(1)), ...planOf(9, LATER)],
      'none',
    ],
    [
      'A4, in the set that goes',
      [PAID, ...OLD.slice(1), ...planOf(9, ['02-15', '03-20', '04-15', '05-15'])],
      'only 1>9',
    ],
    ['both sums fit, in the older set', [...planOf(1, MOVED), ...NEW], 'none'],
    ['both sums fit, in the newer set', [...OLD, ...planOf(9, MOVED)], 'none'],
  ])('a row moved by hand: %s', (_, rows, result) => {
    expect(named(choose(rows))).toBe(result);
  });

  it('the stored Loans: respread twice, and archived while saved', () => {
    const { doubledRespread: respread, doubledArchived: archived } = STORED;
    const later = '1800439380000';
    const waits = (rows: readonly Entry[]) => rows.filter((row) => row.status === 'scheduled');
    expect(named(choose(waits(respread.rows), respread.loan))).toBe(`one 1>${later}`);
    const over = { ...archived.loan, countedCategoryId: TRANSPORT };
    const earlier = '1800439320000';
    expect(named(choose(waits(archived.rows), over))).toBe(
      `two ${earlier}>${later} ${later}>${earlier}`,
    );
  });

  // Both April rows are due last; the app reads the newer one last, so it takes the 150.00 not paid.
  it.each([
    [1, 'none'],
    [9, 'only 9>1'],
  ])('100.00 paid on the January row of the set written at %i', (time, result) => {
    const waiting = [...OLD, ...NEW]
      .map((row) => ({ ...row, dueOn: row.occurredOn, interest: row.loanInterestAmount }))
      .sort((a, b) => a.dueOn.localeCompare(b.dueOn) || a.createdAt - b.createdAt);
    const paying = entryId(`w-${String(time)}-2027-01-10`);
    const plan = planPayment({
      loan: planLoan({ countedCategoryId: TRANSPORT }),
      remaining: m(100000),
      amount: 10000,
      date: day('2027-01-10'),
      today: day('2027-01-10'),
      accountId: null,
      waiting,
      paying,
    });
    if (!plan.ok) throw new Error(plan.error);
    const amounts = new Map(plan.value.changes.map(({ id, amount }) => [id, amount]));
    const after = waiting
      .filter((row) => row.id !== paying)
      .map((row) => ({ ...row, amount: amounts.get(row.id) ?? row.amount }));
    expect(named(choose([paid('p', { amount: m(10000) }), ...after]))).toBe(result);
  });

  it('never names a Posted row, and no row on both sides', () => {
    // Written at the same moment as the older set.
    const posted = paid('same', { createdAt: utcMillis(1) });
    const loans = [
      [...OLD, ...NEW],
      [PAID, ...OLD, ...NEW.slice(1)],
      [...OLD, ...planOf(9, LATER)],
      [posted, ...OLD.slice(1), ...planOf(9, LATER)],
    ];
    for (const rows of loans) {
      const waiting = rows.filter((row) => row.status === 'scheduled').map((row) => row.id);
      const { options } = choose(rows);
      expect(options.length).toBeGreaterThan(0);
      for (const { stays, goes } of options) {
        const ids = [...stays.rows, ...goes.rows].map((row) => row.id);
        expect(ids.toSorted()).toEqual(waiting.toSorted());
      }
    }
  });
});

describe('doubledChoice: the terms the Loan then has', () => {
  type TermsCase = [
    name: string,
    rows: readonly Entry[],
    over: Partial<Loan>,
    terms: readonly (null | readonly [count: number, firstDue: string])[],
  ];
  it.each<TermsCase>([
    ['none when they fit', [...OLD, ...NEW], {}, [null]],
    [
      'the count made and waiting',
      [...FOUR_SMALL, ...of200(1), ...of200(9)],
      {},
      [[8, '2027-01-10']],
    ],
    [
      'the first due date of the set that stays, with no payment made',
      [...OLD, ...planOf(9, LATER)],
      { firstDueDate: day('2027-02-15') },
      [[4, '2027-01-10'], null],
    ],
    [
      'the first due date left alone once a payment is made',
      [PAID, ...OLD.slice(1), ...planOf(9, LATER)],
      { firstDueDate: day('2027-02-15') },
      [null],
    ],
    [
      'the count of each set, where they differ',
      [...OLD, ...planOf(9, FOUR.slice(0, 2), { amount: m(50000) })],
      { installmentCount: 2 },
      [[4, '2027-01-10'], null],
    ],
  ])('%s', (_, rows, over, terms) => {
    const wanted = terms.map(
      (term) => term && { installmentCount: term[0], firstDueDate: term[1] },
    );
    expect(choose(rows, over).options.map((option) => option.terms)).toEqual(wanted);
  });

  // 0.07 lent, three payments of 0.01: 0.04 is left, to share over the payments still to make.
  const CENTS = ['a', 'b', 'c'].map((id) => paid(id, { amount: m(1) }));
  const cents = (time: number, count: number) =>
    planOf(time, FOUR.slice(0, count), { amount: m(4 / count) });
  it.each<Case>([
    [
      'a count that splits over the payments still to make',
      [...CENTS, ...cents(1, 2), ...cents(9, 2)],
      'one 1>9',
      { installmentCount: 4 },
    ],
    [
      'the same count, stored already',
      [...CENTS, ...cents(1, 2), ...cents(9, 2)],
      'one 1>9',
      { installmentCount: 5 },
    ],
    [
      'two sets, the older shorter, each splitting over its payments to make',
      [...CENTS, ...cents(1, 2), ...cents(9, 4)],
      'two 1>9 9>1',
      { installmentCount: 7 },
    ],
    [
      'two sets, the newer shorter, each splitting over its payments to make',
      [...CENTS, ...cents(1, 4), ...cents(9, 2)],
      'two 1>9 9>1',
      { installmentCount: 7 },
    ],
    [
      'no name, so both of two sets are refused',
      [...CENTS, ...cents(1, 2), ...cents(9, 4)],
      'none',
      { installmentCount: 7, name: '' },
    ],
  ])("the Loan's own rules: %s", (_, rows, result, over) => {
    expect(named(choose(rows, { principal: m(7), ...over }))).toBe(result);
  });

  // The Loan started on 1 February; the set that stays is first due on 10 January.
  it('offers the repair when the First due date it sets is before the Start date', () => {
    const rows = [...OLD, ...planOf(9, LATER)];
    const choice = choose(rows, { firstDueDate: day('2027-02-15') }, lists, '2027-02-01');
    expect(named(choice)).toBe('two 1>9 9>1');
  });

  it("the Loan's own rules hold an archived Book of its own, and refuse one that is gone", () => {
    const rows = [...FOUR_SMALL, ...of200(1), ...of200(9)];
    const archived = { accounts: [], books: [homeBook({ isArchived: true })] };
    expect(choose(rows, {}, archived).kind).toBe('one');
    expect(choose(rows, {}, { accounts: [], books: [] }).kind).toBe('none');
  });
});

describe('doubledChoice with interest', () => {
  it('can keep an uneven set: the repair makes no new set, so no share is asked', () => {
    // 250.00 is the share of 1,000.00 over 4, and the repair sets the count from 2 to 4.
    const own = {
      startMode: 'account',
      accountId: account().id,
      countedCategoryId: null,
      interestCategoryId: 'interest' as CategoryId,
      installmentPaymentAmount: m(20000),
      installmentCount: 2,
    } as const;
    const on = { accounts: [account()], books: [homeBook()] };
    expect(named(choose([...uneven(1), ...uneven(9)], own, on))).toBe('one 1>9');
  });
});
