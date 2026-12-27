import { describe, expect, it } from 'vitest';
import { validateStandardEntry, type Entry, type EntryContext } from '../..';
import {
  account,
  category,
  EUR,
  standardEntry,
  USD,
} from '../../__tests__/standard-entry-fixtures';

const food = category('food');
const base: EntryContext = { accounts: [account()], categories: [food], books: [], stored: null };
const withBudgets: EntryContext = {
  ...base,
  budgets: [
    { id: 'trip', currency: USD },
    { id: 'euro', currency: EUR },
  ],
};

function problems(entry: Entry, ctx: EntryContext): readonly string[] {
  const r = validateStandardEntry(entry, ctx);
  return r.ok ? [] : r.error;
}

describe('validateStandardEntry Budget link (story 68)', () => {
  it('accepts a link to a Budget of the Entry currency', () => {
    expect(problems(standardEntry({ manualBudgetId: 'trip' }), withBudgets)).toEqual([]);
  });
  it('refuses a link to a Budget that is gone', () => {
    expect(problems(standardEntry({ manualBudgetId: 'gone' }), withBudgets)).toEqual([
      'budget-missing',
    ]);
  });
  it('refuses a link to a Budget of another currency', () => {
    expect(problems(standardEntry({ manualBudgetId: 'euro' }), withBudgets)).toEqual([
      'budget-currency',
    ]);
  });
  it('without budgets in the context nothing changes', () => {
    expect(problems(standardEntry({ manualBudgetId: 'gone' }), base)).toEqual([]);
  });
  it('no link, no problem', () => {
    expect(problems(standardEntry(), withBudgets)).toEqual([]);
  });
});
