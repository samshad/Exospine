import { describe, expect, it } from 'vitest';

import { testAccount, testCategory, testEntry } from '../testing';
import {
  asTaxPayment,
  canBecomeTaxPayment,
  showsTaxPaymentButton,
  HOME_BOOK_ID,
  utcMillis,
  type CategoryId,
  type MinorUnits,
  type Entry,
  type BookId,
  type CivilDate,
} from '@/domain';

const account = testAccount();
const categories = [
  testCategory({ id: 'food' as CategoryId, kind: 'expense' }),
  testCategory({ id: 'pay' as CategoryId, kind: 'income' }),
];
const expense = (over: Partial<Entry> = {}): Entry =>
  testEntry({ accountId: account.id, categoryId: 'food' as CategoryId, ...over });
const reason = (entry: Entry, closed = false) =>
  canBecomeTaxPayment(entry, { accounts: [{ ...account, isClosed: closed }], categories });

const NOT_OFFERED: readonly [string, Partial<Entry>, string][] = [
  ['with tax', { taxAmount: 5 as MinorUnits }, 'has-tax'],
  ['with a tax label only', { taxLabel: 'GST' }, 'has-tax'],
  ['itself a Refund', { direction: 'inflow' }, 'refund'],
  ['a refund of income', { categoryId: 'pay' as CategoryId }, 'refund'],
  ['in a Goal', { goalId: 'g' }, 'goal'],
  ['in a Loan', { loanId: 'l' }, 'loan'],
  ['a Transfer half', { kind: 'transfer', transferGroup: 't', categoryId: null }, 'other-kind'],
  ['of another kind', { kind: 'balance-correction' }, 'other-kind'],
  ['tied to a Transfer by its group only', { transferGroup: 't' }, 'other-kind'],
  ['repeating with no interval', { scheduleKind: 'repeating' }, 'repeating'],
  ['repeating', { scheduleKind: 'repeating', repeatEvery: 1 }, 'repeating'],
  ['a paid repeating one', { seriesId: 's' }, 'repeating'],
  ['a subscription', { scheduleKind: 'subscription' }, 'subscription'],
  ['not Posted', { status: 'scheduled' }, 'not-posted'],
  ['money in', { direction: 'inflow', categoryId: 'pay' as CategoryId }, 'money-in'],
  ['money in with no Category', { direction: 'inflow', categoryId: null }, 'money-in'],
  ['with no Category', { categoryId: null }, 'not-expense'],
  ['of amount 0', { amount: 0 as MinorUnits }, 'amount-zero'],
];

describe('which saved Entry can become a tax payment (#706)', () => {
  it('takes a Posted expense, also a paid one-time bill', () => {
    expect(reason(expense())).toBeNull();
    const bill = expense({ scheduleKind: 'upcoming', dueOn: '2026-04-30' as CivilDate });
    expect(reason(bill)).toBeNull();
  });

  it.each(NOT_OFFERED)('refuses one %s', (_, over, why) => {
    expect(reason(expense(over))).toBe(why);
  });

  it('refuses one on a Closed Account, or with none', () => {
    expect(reason(expense(), true)).toBe('account-closed');
    expect(reason(expense({ accountId: null }))).toBe('account-closed');
  });

  it('says "has tax" only when nothing else stands in the way', () => {
    for (const [, over, why] of NOT_OFFERED) {
      if (why === 'has-tax') continue;
      expect(reason(expense({ ...over, taxAmount: 5 as MinorUnits }))).toBe(why);
    }
    expect(reason(expense({ taxAmount: 5 as MinorUnits }), true)).toBe('account-closed');
  });
});

describe('the button (#706)', () => {
  const shop = 'shop' as BookId;
  it.each([
    [null, HOME_BOOK_ID, 0, false],
    [null, HOME_BOOK_ID, 1, true],
    [null, shop, 0, true],
    ['has-tax', shop, 0, true],
    ['has-tax', HOME_BOOK_ID, 1, false],
    ['goal', shop, 1, false],
  ] as const)('reason %s in Book %s with %i periods: %s', (why, bookId, periods, shown) => {
    expect(showsTaxPaymentButton(why, bookId, periods)).toBe(shown);
  });
});

describe('the new row (#706)', () => {
  it('changes only what a tax payment may not carry', () => {
    const before = expense({
      categoryId: 'food' as CategoryId,
      subcategoryId: 'food' as CategoryId,
      manualBudgetId: 'b',
      excludedBudgetIds: ['c'],
      scheduleKind: 'upcoming',
      dueOn: '2026-04-30' as CivilDate,
      nextOccurrenceCreated: true,
      title: 'Tax office',
      note: 'Q1',
    });
    expect(asTaxPayment(before, 'q1', utcMillis(before.updatedAt + 1))).toEqual({
      ...before,
      kind: 'tax-settlement',
      taxFilingId: 'q1',
      updatedAt: before.updatedAt + 1,
      categoryId: null,
      subcategoryId: null,
      manualBudgetId: null,
      excludedBudgetIds: [],
      scheduleKind: null,
      dueOn: null,
      nextOccurrenceCreated: false,
    });
  });
});
