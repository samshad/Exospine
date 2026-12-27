import { describe, expect, it } from 'vitest';
import {
  canExcludeMore,
  EXCLUDED_BUDGETS_MAX,
  validateStandardEntry,
  type EntryContext,
} from '../..';
import { account, category, standardEntry } from '../../__tests__/standard-entry-fixtures';

const ctx: EntryContext = {
  accounts: [account()],
  categories: [category('food')],
  books: [],
  stored: null,
};
const ids = (n: number) => Array.from({ length: n }, (_, i) => `b${String(i)}`);

describe('validateStandardEntry Excluded Budgets cap (story 94)', () => {
  it('accepts exactly the cap', () => {
    const entry = standardEntry({ excludedBudgetIds: ids(EXCLUDED_BUDGETS_MAX) });
    expect(validateStandardEntry(entry, ctx).ok).toBe(true);
  });

  it('refuses one more than the cap, so Save re-checks it', () => {
    const entry = standardEntry({ excludedBudgetIds: ids(EXCLUDED_BUDGETS_MAX + 1) });
    const result = validateStandardEntry(entry, ctx);
    expect(result.ok ? [] : result.error).toEqual(['excluded-budgets-too-many']);
  });
});

describe('canExcludeMore', () => {
  it('is true up to one below the cap and false at it', () => {
    expect(canExcludeMore(ids(EXCLUDED_BUDGETS_MAX - 1))).toBe(true);
    expect(canExcludeMore(ids(EXCLUDED_BUDGETS_MAX))).toBe(false);
  });
});
