import { describe, expect, it } from 'vitest';
import {
  HOME_BOOK_ID,
  minorUnits,
  parseAccountId,
  parseBookId,
  parseBudgetId,
  parseCategoryId,
  validateBudget,
  type Budget,
  type BudgetContext,
} from '../..';
import { account, day, EUR, USD } from '../../__tests__/standard-entry-fixtures';

function must<T>(r: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!r.ok) throw new Error('fixture');
  return r.value;
}

const acc = (id: string) => must(parseAccountId(id));
const cat = (id: string) => must(parseCategoryId(id));

function budget(over: Partial<Budget> = {}): Budget {
  return {
    id: must(parseBudgetId('bud1')),
    name: 'Groceries',
    currency: USD,
    bookId: HOME_BOOK_ID,
    kind: 'automatic',
    side: 'expense',
    amount: must(minorUnits(50000)),
    limitMode: 'fixed',
    periodUnit: 'monthly',
    periodLength: 1,
    startDate: day('2026-01-01'),
    endDate: null,
    accountIds: [],
    includedCategoryIds: [],
    excludedCategoryIds: [],
    countBalanceCorrections: false,
    countLoanEntries: false,
    countGoalDeposits: false,
    colour: null,
    isPinned: true,
    isArchived: false,
    sortOrder: 0,
    ...over,
  };
}

const ctx: BudgetContext = {
  books: [{ id: HOME_BOOK_ID }, { id: must(parseBookId('biz')) }],
  accounts: [
    account({ id: acc('usd1'), currency: USD }),
    account({ id: acc('usd2'), currency: USD }),
    account({ id: acc('eur1'), currency: EUR }),
  ],
  categories: [{ id: cat('food') }, { id: cat('fun') }, { id: cat('rent') }],
};

describe('validateBudget', () => {
  it('accepts a complete Budget', () => {
    expect(validateBudget(budget(), ctx)).toEqual([]);
    expect(
      validateBudget(
        budget({
          accountIds: [acc('usd1'), acc('usd2')],
          includedCategoryIds: [cat('food')],
          excludedCategoryIds: [cat('fun')],
          endDate: day('2026-01-01'),
          bookId: must(parseBookId('biz')),
        }),
        ctx,
      ),
    ).toEqual([]);
  });

  it('refuses a blank or spaces-only name (story 15)', () => {
    expect(validateBudget(budget({ name: '' }), ctx)).toEqual(['name-required']);
    expect(validateBudget(budget({ name: '   ' }), ctx)).toEqual(['name-required']);
  });

  it('refuses an amount of zero or below (story 16)', () => {
    expect(validateBudget(budget({ amount: 0 as Budget['amount'] }), ctx)).toEqual([
      'amount-not-positive',
    ]);
    expect(validateBudget(budget({ amount: -5 as Budget['amount'] }), ctx)).toEqual([
      'amount-not-positive',
    ]);
    expect(validateBudget(budget({ amount: 1 as Budget['amount'] }), ctx)).toEqual([]);
  });

  it('refuses a currency that is not a code', () => {
    for (const bad of ['', 'U', 'usd', 'US D']) {
      expect(validateBudget(budget({ currency: bad as Budget['currency'] }), ctx)).toEqual([
        'currency-invalid',
      ]);
    }
  });

  it('keeps the repeat length from 1 to the cap of its unit (story 32)', () => {
    const at = (periodUnit: Budget['periodUnit'], periodLength: number) =>
      validateBudget(budget({ periodUnit, periodLength }), ctx);
    expect(at('daily', 1000)).toEqual([]);
    expect(at('daily', 1001)).toEqual(['repeat-length-out-of-range']);
    expect(at('weekly', 500)).toEqual([]);
    expect(at('weekly', 501)).toEqual(['repeat-length-out-of-range']);
    expect(at('monthly', 100)).toEqual([]);
    expect(at('monthly', 101)).toEqual(['repeat-length-out-of-range']);
    expect(at('yearly', 10)).toEqual([]);
    expect(at('yearly', 11)).toEqual(['repeat-length-out-of-range']);
    expect(at('monthly', 0)).toEqual(['repeat-length-out-of-range']);
    expect(at('monthly', 1.5)).toEqual(['repeat-length-out-of-range']);
    expect(at('custom', 1)).toEqual([]);
  });

  it('refuses an end date before the start and allows the same day (story 22)', () => {
    expect(validateBudget(budget({ endDate: day('2025-12-31') }), ctx)).toEqual([
      'end-before-start',
    ]);
    expect(validateBudget(budget({ endDate: day('2026-01-01') }), ctx)).toEqual([]);
  });

  it('refuses a missing Book', () => {
    expect(validateBudget(budget({ bookId: must(parseBookId('gone')) }), ctx)).toEqual([
      'book-missing',
    ]);
  });

  it('refuses a missing Account and an Account in another currency', () => {
    expect(validateBudget(budget({ accountIds: [acc('nope')] }), ctx)).toEqual(['account-missing']);
    expect(validateBudget(budget({ accountIds: [acc('usd1'), acc('eur1')] }), ctx)).toEqual([
      'account-currency',
    ]);
    expect(validateBudget(budget({ accountIds: [acc('eur1'), acc('nope')] }), ctx)).toEqual([
      'account-missing',
      'account-currency',
    ]);
  });

  it('refuses include and exclude lists with a missing Category', () => {
    expect(validateBudget(budget({ includedCategoryIds: [cat('nope')] }), ctx)).toEqual([
      'category-missing',
    ]);
    expect(validateBudget(budget({ excludedCategoryIds: [cat('nope')] }), ctx)).toEqual([
      'category-missing',
    ]);
  });

  describe('goneCategoriesPass, for the edit of a stored Budget', () => {
    const passing: BudgetContext = { ...ctx, goneCategoriesPass: true };
    const gone = cat('nope');

    it('needs a living pick in "Only selected"', () => {
      expect(validateBudget(budget({ includedCategoryIds: [gone] }), passing)).toEqual([
        'category-missing',
      ]);
      expect(validateBudget(budget({ includedCategoryIds: [gone, cat('food')] }), passing)).toEqual(
        [],
      );
    });

    it('passes "All except" with only a gone Category', () => {
      expect(validateBudget(budget({ excludedCategoryIds: [gone] }), passing)).toEqual([]);
    });
  });

  it('refuses a Category in both lists', () => {
    const problems = validateBudget(
      budget({ includedCategoryIds: [cat('food'), cat('fun')], excludedCategoryIds: [cat('fun')] }),
      ctx,
    );
    expect(problems).toEqual(['categories-overlap']);
  });

  it('reports every problem once, in a fixed order', () => {
    const problems = validateBudget(
      budget({
        name: ' ',
        amount: 0 as Budget['amount'],
        periodLength: 0,
        endDate: day('2025-01-01'),
        bookId: must(parseBookId('gone')),
        accountIds: [acc('nope'), acc('nope')],
      }),
      ctx,
    );
    expect(problems).toEqual([
      'name-required',
      'amount-not-positive',
      'repeat-length-out-of-range',
      'end-before-start',
      'book-missing',
      'account-missing',
    ]);
  });
});
