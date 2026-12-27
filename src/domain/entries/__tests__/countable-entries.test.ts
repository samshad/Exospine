import { describe, expect, it } from 'vitest';
import { countableEntries } from '../..';
import { m } from '../../__tests__/entry-fixtures';
import { category, standardEntry } from '../../__tests__/standard-entry-fixtures';

describe('countableEntries', () => {
  const categories = [category('food', { kind: 'expense' }), category('pay', { kind: 'income' })];

  it("carries each Entry's Category Kind, null when it has none or the Category is unknown", () => {
    const rows = [
      standardEntry({ categoryId: category('food').id }),
      standardEntry({ categoryId: category('pay').id }),
      standardEntry({ categoryId: null }),
      standardEntry({ categoryId: category('gone').id }),
    ];
    expect(countableEntries(rows, categories).map((e) => e.categoryKind)).toEqual([
      'expense',
      'income',
      null,
      null,
    ]);
  });

  it('keeps order and the amount facts', () => {
    const rows = [standardEntry({ amount: m(700) }), standardEntry({ amount: m(90) })];
    expect(countableEntries(rows, categories).map((e) => e.amount)).toEqual([700, 90]);
  });
});
