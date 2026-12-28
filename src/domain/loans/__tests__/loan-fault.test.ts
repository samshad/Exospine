import { describe, expect, it } from 'vitest';

import { type AccountId, type CurrencyCode, MAX_MINOR_UNITS, type Entry, type Loan } from '../..';
import { loanFault, lostLoans } from '../loan-faults';
import {
  FOUR,
  installment,
  paid,
  planLoan,
  planOf,
  principal,
  STORED,
} from './loan-fault-fixtures';
import { day, entryId, EUR, m } from './loan-fixtures';

type Case = [name: string, rows: readonly Entry[], over?: Partial<Loan>];

const JPY = 'JPY' as CurrencyCode;
const TWICE = [...planOf(1, FOUR), ...planOf(9, FOUR)];
/** Doubled, but for one row of the second plan. */
const twiceBut = (over: Partial<Entry>) => [
  ...planOf(1, FOUR),
  ...planOf(9, FOUR.slice(1)),
  installment('2027-01-10', 9, over),
];
const AFTER_ONE = FOUR.slice(1);
/** One date moved by hand. */
const MOVED = ['01-10', '02-14', '03-10', '04-10'] as const;
const byHand = (...dates: string[]) => dates.flatMap((date, n) => planOf(20 + n, [date]));

describe('loanFault finds', () => {
  it('two plans, with what the notice needs', () => {
    const fault = loanFault(planLoan(), TWICE);
    expect(fault).toMatchObject({ kind: 'doubled', waiting: 200000, left: 100000, made: 0 });
    expect(fault).toMatchObject({
      canRemoveSet: true,
      sets: [
        { createdAt: 1, total: 100000, fitsInterval: true, rows: TWICE.slice(0, 4) },
        { createdAt: 9, total: 100000, fitsInterval: true, rows: TWICE.slice(4) },
      ],
    });
  });

  it.each([
    ['archived in one tab, saved in another', STORED.doubledArchived, 240000, 120000],
    ['respread twice', STORED.doubledRespread, 200000, 100000],
  ])('stored doubled: %s', (_, { loan, rows }, waiting, left) => {
    const fault = loanFault(loan, rows);
    expect(fault).toMatchObject({ kind: 'doubled', waiting, left, made: 0, canRemoveSet: true });
  });

  it.each([
    ['currency', STORED.mixedCurrency],
    ['side', STORED.mixedSide],
  ])('stored mixed: %s', (_, { loan, rows }) => {
    const payments = rows.filter((row) => row.id === 'wrong');
    expect(loanFault(loan, rows)).toEqual({ kind: 'mixed', payments });
  });

  it('mixed alone when the plan is doubled too', () => {
    const wrong = paid('wrong', { currency: EUR });
    expect(loanFault(planLoan(), [...TWICE, wrong])).toEqual({ kind: 'mixed', payments: [wrong] });
  });

  it.each<Case>([
    ['on a Flexible Loan', [], { planKind: 'flexible', installmentCount: null }],
    ['on an archived Loan', [], { isArchived: true }],
  ])('mixed %s', (_, rows, over) => {
    const wrong = paid('wrong', { direction: 'outflow' });
    expect(loanFault(planLoan(over), [...rows, wrong])?.kind).toBe('mixed');
  });

  it.each<Case>([
    ['a third plan', [...TWICE, ...planOf(12, FOUR)]],
    ['one extra row', [...TWICE, ...byHand('06-01')]],
    ['an older plan that could stay but does not fit', [...planOf(1, MOVED), ...planOf(9, FOUR)]],
    ['a newer plan that could stay but does not fit', [...planOf(1, FOUR), ...planOf(9, MOVED)]],
    ['no plan that adds up to what is left', [paid('p', { amount: m(5000) }), ...TWICE]],
  ])('two plans, with no set to remove: %s', (_, rows) => {
    expect(loanFault(planLoan(), rows)).toMatchObject({ kind: 'doubled', canRemoveSet: false });
  });

  it.each<Case>([
    ['older', [...planOf(1, MOVED.slice(0, 2)), ...planOf(9, FOUR)]],
    ['newer', [...planOf(1, FOUR), ...planOf(9, MOVED.slice(0, 2))]],
  ])('a set to remove when only the %s plan, which cannot stay, does not fit', (_, rows) => {
    expect(loanFault(planLoan(), rows)).toMatchObject({ kind: 'doubled', canRemoveSet: true });
  });
});

describe('loanFault with interest (#795)', () => {
  it('counts the Loan part of 12 rows of 880.00 on a Loan of 10,000.00', () => {
    const months = Array.from({ length: 12 }, (_, i) => String(i + 1).padStart(2, '0'));
    const set = (time: number) =>
      months.map((month, i) =>
        installment(`2027-${month}-10`, time, {
          amount: m(88000),
          loanInterestAmount: m(i < 11 ? 4667 : 4663),
        }),
      );
    const twelve = planLoan({ principal: m(1000000), installmentCount: 12 });
    const start = principal({ amount: m(1000000) });
    expect(loanFault(twelve, [start, ...set(1)])).toBeNull();
    expect(loanFault(twelve, [start, ...set(1), ...set(9)])).toMatchObject({
      kind: 'doubled',
      waiting: 2000000,
      left: 1000000,
      canRemoveSet: true,
    });
  });
});

/** Each Loan is silent through one condition only: without it, the Loan is found. */
describe('loanFault is held silent by one condition', () => {
  it.each<Case>([
    [
      '1: no more payments than the count',
      [...planOf(1, ['01-10', '02-10']), ...planOf(9, ['03-10', '04-10'])].map((row) => ({
        ...row,
        amount: m(40000),
      })),
    ],
    ['2: no more waits than is left', TWICE.map((row) => ({ ...row, amount: m(12500) }))],
    ['3: one plan and single rows', [...planOf(1, FOUR), ...byHand('06-01', '07-01')]],
    ['4: a waiting row in another currency', twiceBut({ currency: EUR })],
    ['4: a waiting row on the wrong side', twiceBut({ direction: 'outflow' })],
    ['5: a waiting row of another schedule kind', twiceBut({ scheduleKind: 'repeating' })],
    ['5: repeat unit', twiceBut({ repeatUnit: 'monthly' })],
    ['5: repeat every', twiceBut({ repeatEvery: 1 })],
    ['5: repeat end', twiceBut({ repeatEndOn: day('2027-12-31') })],
    ['5: Series', twiceBut({ seriesId: entryId('s') })],
    ['5: Series day', twiceBut({ seriesDay: 10 })],
    ['5: Series date', twiceBut({ seriesOn: day('2027-01-10') })],
    ['archived', TWICE, { isArchived: true }],
    ['Flexible', TWICE, { planKind: 'flexible' }],
    ['the sum that waits is too large', twiceBut({ amount: m(MAX_MINOR_UNITS) })],
    [
      'what is left is too large',
      [...TWICE, principal({ amount: m(MAX_MINOR_UNITS) }), principal({ id: entryId('more') })],
    ],
    ['rows of another Loan', [...planOf(1, FOUR), ...planOf(9, FOUR, { loanId: 'l2' })]],
    ['(b) a waiting payment, not Posted', planOf(1, FOUR, { currency: EUR })],
    ['(b) other money in another currency', [principal({ currency: EUR })]],
    ['(b) a payment of another Loan', [paid('other', { loanId: 'l2', currency: EUR })]],
  ])('%s', (_, rows, over) => {
    expect(loanFault(planLoan(over), rows)).toBeNull();
  });
});

describe('loanFault: a healthy Loan stays silent', () => {
  const small = (id: string) => paid(id, { amount: m(5000) });
  it.each<Case>([
    ['untouched', planOf(1, FOUR)],
    [
      'one amount edited',
      [
        ...planOf(1, ['01-10', '03-10', '04-10']),
        installment('2027-02-10', 1, { amount: m(40000) }),
      ],
    ],
    ['one date moved', planOf(1, ['01-10', '02-25', '03-10', '04-10'])],
    ['one row added by hand', [...planOf(1, FOUR), ...byHand('06-01')]],
    ['one row deleted, one added', [...planOf(1, ['01-10', '03-10', '04-10']), ...byHand('06-01')]],
    ['one paid', [paid('p'), ...planOf(1, AFTER_ONE)]],
    [
      'count edited to 6 after a payment',
      [paid('p'), ...planOf(9, [...AFTER_ONE, '05-10', '06-10'], { amount: m(15000) })],
      { installmentCount: 6 },
    ],
    [
      'part paid',
      [
        paid('p', { amount: m(10000) }),
        ...planOf(1, ['02-10', '03-10']),
        installment('2027-04-10', 1, { amount: m(40000) }),
      ],
    ],
    [
      'four small payments, all still waiting',
      [
        ...['a', 'b', 'c', 'd'].map(small),
        ...planOf(1, ['01-10', '02-10', '03-10']),
        installment('2027-04-10', 1, { amount: m(5000) }),
      ],
    ],
    [
      'four rows added one after another',
      [...planOf(1, FOUR), ...byHand('06-01', '07-01', '08-01', '09-01')],
    ],
    [
      'forgiven after a payment',
      [paid('p'), paid('f', { kind: 'loan-forgiveness', direction: 'outflow', amount: m(75000) })],
    ],
    [
      'one paid, the rest deleted and respread: 4 x 187.50',
      [paid('p'), ...planOf(9, FOUR, { amount: m(18750) })],
    ],
    ['overpaid, the plan still waiting', [paid('p', { amount: m(120000) }), ...planOf(1, FOUR)]],
    [
      'side and currency changed, then paid',
      [
        paid('p', { currency: EUR, direction: 'outflow' }),
        ...planOf(1, AFTER_ONE, { currency: EUR, direction: 'outflow' }),
      ],
      { currency: EUR, direction: 'borrowed' },
    ],
    [
      'more lent, then the rest spread again',
      [
        principal(),
        principal({ id: entryId('more'), amount: m(50000) }),
        paid('p'),
        ...planOf(9, AFTER_ONE, { amount: m(41600) }),
        installment('2027-05-10', 9, { amount: m(200) }),
      ],
    ],
    [
      'a payment from another Account, in a currency without decimals',
      [
        principal({ currency: JPY }),
        paid('p', { currency: JPY, accountId: 'other' as AccountId }),
        ...planOf(1, AFTER_ONE, { currency: JPY }),
      ],
      { currency: JPY, startMode: 'account', accountId: 'own' as AccountId },
    ],
    ['Flexible, with payments that wait', TWICE, { planKind: 'flexible', installmentCount: null }],
    ['archived after a payment', [paid('p')], { isArchived: true }],
    ['Flexible', [paid('p')], { planKind: 'flexible', installmentCount: null }],
  ])('%s', (_, rows, over) => {
    expect(loanFault(planLoan(over), rows)).toBeNull();
  });

  it('with three repeating payments that wait, written at one time', () => {
    const next = ['a', 'b', 'c'].map((id) =>
      installment('2027-03-20', 9, {
        id: entryId(`next-${id}`),
        amount: m(5000),
        scheduleKind: 'repeating',
        repeatEvery: 1,
        repeatUnit: 'monthly',
        seriesId: entryId(`series-${id}`),
        seriesOn: day('2027-03-20'),
        seriesDay: 20,
      }),
    );
    const made = ['a', 'b', 'c'].map(small);
    expect(loanFault(planLoan(), [...planOf(1, FOUR), ...made, ...next])).toBeNull();
  });
});

describe('lostLoans', () => {
  const lost = (rows: readonly Entry[], inBin: boolean) => rows.map((entry) => ({ entry, inBin }));

  it('groups the waiting payments by Loan and says which Loan is in Recently Deleted', () => {
    const first = planOf(1, FOUR);
    const second = planOf(1, FOUR, { loanId: 'l2' });
    expect(lostLoans([...lost(first, true), ...lost(second, false)])).toEqual([
      { loanId: 'l1', inBin: true, rows: first },
      { loanId: 'l2', inBin: false, rows: second },
    ]);
  });

  it.each([
    ['a Posted payment', paid('p')],
    ['a waiting row that is no payment', installment('2027-01-10', 1, { kind: 'standard' })],
    ['a row with no Loan', installment('2027-01-10', 1, { loanId: null })],
  ])('leaves out %s', (_, entry) => {
    expect(lostLoans([{ entry, inBin: false }])).toEqual([]);
  });
});
