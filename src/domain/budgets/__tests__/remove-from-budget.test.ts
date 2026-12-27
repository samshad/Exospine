import { describe, expect, it } from 'vitest';
import { EXCLUDED_BUDGETS_MAX, planRemoveFromBudget } from '../..';
import { standardEntry } from '../../__tests__/standard-entry-fixtures';

const many = (n: number, ...extra: string[]) => [
  ...Array.from({ length: n }, (_, i) => `b${String(i)}`),
  ...extra,
];

describe('planRemoveFromBudget (story 94, ADR 0019)', () => {
  it('clears a Manual link to this Budget', () => {
    const row = standardEntry({ manualBudgetId: 'trip' });
    expect(planRemoveFromBudget([row], 'trip')).toEqual({
      clearLink: [row],
      exclude: [],
      atCap: 0,
    });
  });

  it('excludes an Automatic Entry, and an Entry linked by hand to another Budget', () => {
    const plain = standardEntry();
    const other = standardEntry({ manualBudgetId: 'other' });
    const plan = planRemoveFromBudget([plain, other], 'trip');
    expect(plan.exclude).toEqual([plain, other]);
    expect(plan.clearLink).toEqual([]);
  });

  it('adds up to the cap: the 100th is allowed, an Entry at 100 is skipped and counted', () => {
    const room = standardEntry({ excludedBudgetIds: many(EXCLUDED_BUDGETS_MAX - 1) });
    const full = standardEntry({ excludedBudgetIds: many(EXCLUDED_BUDGETS_MAX) });
    const plan = planRemoveFromBudget([room, full, full], 'trip');
    expect(plan.exclude).toEqual([room]);
    expect(plan.atCap).toBe(2);
  });

  it('leaves an Entry that already excludes the Budget alone, even at the cap', () => {
    const row = standardEntry({ excludedBudgetIds: many(EXCLUDED_BUDGETS_MAX - 1, 'trip') });
    expect(planRemoveFromBudget([row], 'trip')).toEqual({ clearLink: [], exclude: [], atCap: 0 });
  });
});
