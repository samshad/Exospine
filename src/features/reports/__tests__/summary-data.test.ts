import { testAccount, testCategory } from '@/db/testing';
import {
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  EMPTY_FILTER,
  periodOf,
  summaryBlocks,
  TOO_LARGE,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  accountChips,
  blocksTooLarge,
  categoryChips,
  idsOfParam,
  isEmptySummarySession,
  isSummarySession,
  knownIds,
  summaryFilter,
} from '../model/summary-data';

const cash = testAccount({ id: 'a' as AccountId, name: 'Cash', sortOrder: 0 });
const shop = testAccount({
  id: 'b' as AccountId,
  name: 'Till',
  defaultBookId: 'shop' as BookId,
  sortOrder: 1,
});
const old = testAccount({ id: 'c' as AccountId, name: 'Old', isClosed: true, sortOrder: 2 });
const ACCOUNTS = [cash, shop, old];

describe('summary session', () => {
  it('accepts only the two modes', () => {
    expect(isSummarySession({ mode: 'net' })).toBe(true);
    expect(isSummarySession({ mode: 'income-expense' })).toBe(true);
    expect(isSummarySession({ mode: 'other' })).toBe(false);
    expect(isSummarySession(null)).toBe(false);
    expect(isEmptySummarySession({ mode: 'income-expense' })).toBe(true);
    expect(isEmptySummarySession({ mode: 'net' })).toBe(false);
  });
});

describe('address ids', () => {
  it('reads a comma list without blanks or repeats, and none for no value', () => {
    expect(idsOfParam('a,,b,a')).toEqual(['a', 'b']);
    expect(idsOfParam(null)).toEqual([]);
    expect(idsOfParam('')).toEqual([]);
  });

  it('keeps only ids that exist, in list order', () => {
    expect(knownIds(['gone', 'b', 'a'], ACCOUNTS)).toEqual(['a', 'b']);
  });
});

describe('accountChips', () => {
  it('lists open Accounts in the Book scope, then closed ones used or chosen', () => {
    const everyBook = { kind: 'all' } as const;
    expect(accountChips(ACCOUNTS, everyBook, [], []).map((c) => c.id)).toEqual(['a', 'b']);
    const used = accountChips(ACCOUNTS, everyBook, ['c' as AccountId], []);
    expect(used.map((c) => [c.id, c.closed])).toEqual([
      ['a', false],
      ['b', false],
      ['c', true],
    ]);
    expect(accountChips(ACCOUNTS, everyBook, [], ['c' as AccountId]).map((c) => c.id)).toContain(
      'c',
    );
  });

  it('leaves out Accounts of other Books', () => {
    const home = { kind: 'one', bookId: 'home' as BookId } as const;
    const ids = accountChips(ACCOUNTS, home, [], []).map((c) => c.id);
    expect(ids).toContain('a');
    expect(ids).not.toContain('b');
  });
});

describe('categoryChips', () => {
  const food = testCategory({ id: 'f' as CategoryId, name: 'Food', sortOrder: 0 });
  const pay = testCategory({ id: 'p' as CategoryId, name: 'Pay', kind: 'income', sortOrder: 1 });
  const sub = testCategory({ id: 's' as CategoryId, name: 'Lunch', parentId: food.id });
  const gone = testCategory({ id: 'g' as CategoryId, name: 'Gone', isArchived: true });

  it('lists main Categories only, Expense first', () => {
    const list = [pay, sub, food];
    expect(categoryChips(list, [], []).map((c) => c.label)).toEqual(['Food', 'Pay']);
  });

  it('shows an archived one only when used or chosen', () => {
    const list = [food, gone];
    expect(categoryChips(list, [], []).map((c) => c.id)).toEqual(['f']);
    expect(categoryChips(list, [gone.id], []).map((c) => c.id)).toEqual(['f', 'g']);
    expect(categoryChips(list, [], [gone.id]).map((c) => c.id)).toEqual(['f', 'g']);
  });
});

describe('blocksTooLarge', () => {
  it('reads tax payments and refunds too', () => {
    const zero = {
      currency: 'CAD' as CurrencyCode,
      income: 0,
      expense: 0,
      net: 0,
      correctionsIn: null,
      correctionsOut: null,
    };
    const [block] = summaryBlocks([zero], [], [], null);
    if (block === undefined) throw new Error('No block');
    expect(blocksTooLarge([block])).toBe(false);
    expect(blocksTooLarge([{ ...block, taxPayments: TOO_LARGE }])).toBe(true);
    expect(blocksTooLarge([{ ...block, taxRefunds: TOO_LARGE }])).toBe(true);
  });
});

describe('summaryFilter', () => {
  it('holds the period days and the chosen chips, nothing else', () => {
    const period = periodOf('month', '2026-12-15' as CivilDate);
    expect(summaryFilter(period, ['a' as AccountId], [])).toEqual({
      ...EMPTY_FILTER,
      from: '2026-12-01',
      to: '2026-12-31',
      accountIds: ['a'],
      categoryIds: [],
    });
  });
});
