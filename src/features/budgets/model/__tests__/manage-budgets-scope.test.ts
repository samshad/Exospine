import { testBudget } from '@/db/testing/budget-fixture';
import type { CategoryId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { scopeText } from '../manage-budgets';

const ids = (...list: string[]) => list as CategoryId[];

describe('scopeText', () => {
  it.each([
    ['All categories', {}],
    ['1 category', { includedCategoryIds: ids('food') }],
    ['2 categories', { includedCategoryIds: ids('food', 'fun') }],
    ['All except 1 category', { excludedCategoryIds: ids('food') }],
    ['All except 2 categories', { excludedCategoryIds: ids('food', 'fun') }],
    ['Manual budget', { kind: 'manual' as const }],
  ])('says "%s"', (text, over) => {
    expect(scopeText(testBudget(over))).toBe(text);
  });
});
