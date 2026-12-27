import { describe, expect, it } from 'vitest';
import { categoriesInScope } from '../..';
import { budget, catId } from './budget-fixtures';
import { cat, sub } from './limit-fixtures';

const categories = [cat('food'), sub('out', 'food'), cat('fun'), cat('pay', { kind: 'income' })];
const names = (list: readonly { name: string }[]) => list.map((c) => c.name);

describe('categoriesInScope', () => {
  it("is every Category of the Budget's Side with no lists", () => {
    expect(names(categoriesInScope(budget(), categories))).toEqual(['food', 'out', 'fun']);
  });

  it('drops excluded Categories, and the Subcategories of an excluded main one', () => {
    const b = budget({ excludedCategoryIds: [catId('food')] });
    expect(names(categoriesInScope(b, categories))).toEqual(['fun']);
  });

  it('keeps only included Categories when the include list is set', () => {
    const b = budget({ includedCategoryIds: [catId('fun')] });
    expect(names(categoriesInScope(b, categories))).toEqual(['fun']);
    const bySub = budget({ includedCategoryIds: [catId('out')] });
    expect(names(categoriesInScope(bySub, categories))).toEqual(['food', 'out']);
  });

  it('uses every Category of the Side for a Manual Budget, whatever the lists say', () => {
    const b = budget({ kind: 'manual', excludedCategoryIds: [catId('food')] });
    expect(names(categoriesInScope(b, categories))).toEqual(['food', 'out', 'fun']);
  });

  it('follows the Side', () => {
    expect(names(categoriesInScope(budget({ side: 'income' }), categories))).toEqual(['pay']);
  });
});
