import { describe, expect, it } from 'vitest';
import { EMPTY_FILTER, filterFromSearch, filterToSearch, type EntryFilter } from '../..';
import { must } from './transfer-fixtures';
import {
  parseAccountId,
  parseBudgetId,
  parseCategoryId,
  parseCurrencyCode,
  parseGoalId,
  parseLoanId,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

const full: EntryFilter = {
  ...EMPTY_FILTER,
  accountIds: [must(parseAccountId('acc_x')), must(parseAccountId('acc_y'))],
  budgetIds: [must(parseBudgetId('bud_1')), must(parseBudgetId('bud_2'))],
  noBudget: true,
  goalIds: [must(parseGoalId('goal_1')), must(parseGoalId('goal_2'))],
  noGoal: true,
  loanIds: [must(parseLoanId('loan_1'))],
  noLoan: true,
  categoryIds: [must(parseCategoryId('food'))],
  subcategoryIds: [must(parseCategoryId('coffee'))],
  notTheseCategories: true,
  noSubcategory: true,
  from: day('2026-11-01'),
  to: day('2026-11-30'),
  side: 'expense',
  directions: ['inflow', 'outflow'],
  statuses: ['posted', 'scheduled', 'skipped'],
  types: [
    'normal',
    'transfer',
    'balance-correction',
    'loan',
    'tax-settlement',
    'upcoming',
    'repeating',
    'subscription',
  ],
  currencies: [must(parseCurrencyCode('EUR'))],
  sort: 'largest',
  taxedOnly: true,
};

describe('filter address', () => {
  it('round-trips ids, choices and dates', () => {
    const { search, minAmount, maxAmount, ...rest } = full;
    expect(filterFromSearch(filterToSearch(full))).toEqual(rest);
    expect([search, minAmount, maxAmount]).toEqual(['', '', '']);
  });
  it('writes Goals and Loans by id, and drops repeats and malformed ids', () => {
    const text = filterToSearch({
      ...EMPTY_FILTER,
      goalIds: [must(parseGoalId('goal_1'))],
      noGoal: true,
      loanIds: [must(parseLoanId('loan_1'))],
      noLoan: true,
      types: ['loan'],
    });
    expect(text).toBe('goal=goal_1&loan=loan_1&nogoal=1&noloan=1&type=loan');
    expect(filterFromSearch('goal=bad%20id&goal=goal_1&goal=goal_1&loan=loan_1&nogoal=2')).toEqual({
      goalIds: [must(parseGoalId('goal_1'))],
      loanIds: [must(parseLoanId('loan_1'))],
    });
  });

  it('keys Budgets by id only, never by name', () => {
    const text = filterToSearch({
      ...EMPTY_FILTER,
      budgetIds: [must(parseBudgetId('bud_1'))],
      noBudget: true,
    });
    expect(text).toBe('budget=bud_1&nobudget=1');
    expect(filterFromSearch('budget=bud%201&budget=bud_1&budget=bud_1&nobudget=2')).toEqual({
      budgetIds: [must(parseBudgetId('bud_1'))],
    });
  });
  it('writes nothing for an empty filter and omits newest', () => {
    expect(filterToSearch(EMPTY_FILTER)).toBe('');
    expect(filterToSearch({ ...EMPTY_FILTER, sort: 'oldest' })).toBe('sort=oldest');
  });
  it('writes "Taxed only" as taxed=1 after the other "No ..." words, and reads only that', () => {
    const text = filterToSearch({
      ...EMPTY_FILTER,
      noLoan: true,
      taxedOnly: true,
      from: day('2026-11-01'),
    });
    expect(text).toBe('noloan=1&taxed=1&from=2026-11-01');
    expect(filterFromSearch('taxed=1')).toEqual({ taxedOnly: true });
    expect(filterFromSearch('taxed=2')).toEqual({});
    expect(filterFromSearch('taxed=true')).toEqual({});
  });
  it('never writes search text or amounts', () => {
    const text = filterToSearch({
      ...EMPTY_FILTER,
      search: 'therapist',
      minAmount: '200',
      maxAmount: '900',
    });
    expect(text).toBe('');
  });
  it('accepts a leading question mark', () => {
    expect(filterFromSearch('?side=income')).toEqual({ side: 'income' });
  });
  it('reads unknown or bad values as not set', () => {
    const read = filterFromSearch(
      'from=2026-13-40&to=nope&side=all&dir=sideways&type=x&cur=e&sort=random&account=%20a&notcat=2&nosub=0&q=milk&min=5',
    );
    expect(read).toEqual({});
  });
  it('keeps the good values next to bad ones and drops repeats', () => {
    const read = filterFromSearch('type=transfer&type=bad&type=transfer&dir=in');
    expect(read).toEqual({ types: ['transfer'], directions: ['inflow'] });
  });
});
