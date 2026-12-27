import type { BudgetId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { filteredBudgetId } from '../selection-bar';

const id = (value: string) => value as BudgetId;

describe('filteredBudgetId', () => {
  it('is the Budget id when the filter holds exactly one Budget and not "No budget"', () => {
    expect(filteredBudgetId({ budgetIds: [id('b1')], noBudget: false })).toBe('b1');
  });

  it('is null with none, several, or "No budget" on', () => {
    expect(filteredBudgetId({ budgetIds: [], noBudget: false })).toBeNull();
    expect(filteredBudgetId({ budgetIds: [id('b1'), id('b2')], noBudget: false })).toBeNull();
    expect(filteredBudgetId({ budgetIds: [id('b1')], noBudget: true })).toBeNull();
  });
});
