import type { Category, CategoryId, SavedTitle, SavedTitleId } from '@/domain';
import { utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { titleSuggestions } from '../model/title-suggestions';

const cat = (id: string, kind: 'expense' | 'income', isArchived = false): Category => ({
  id: id as CategoryId,
  name: id,
  kind,
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived,
});
const categories = [cat('food', 'expense'), cat('pay', 'income'), cat('old', 'expense', true)];
const rule = (pattern: string, categoryId: string): SavedTitle => ({
  id: pattern as SavedTitleId,
  pattern,
  matchMode: 'contains',
  categoryId: categoryId as CategoryId,
  subcategoryId: null,
  sortOrder: 0,
  createdAt: utcMillis(1),
});
const patterns = (list: readonly SavedTitle[]) => list.map((r) => r.pattern);

describe('titleSuggestions', () => {
  it("offers only the mode's Kind and skips archived Categories", () => {
    const rules = [rule('Star Cafe', 'food'), rule('Star Pay', 'pay'), rule('Star Old', 'old')];
    expect(patterns(titleSuggestions('star', 'expense', rules, categories))).toEqual(['Star Cafe']);
    expect(patterns(titleSuggestions('star', 'income', rules, categories))).toEqual(['Star Pay']);
  });

  it('shows at most 5 and hides the one already typed', () => {
    const rules = ['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].map((p) => rule(p, 'food'));
    expect(titleSuggestions('a', 'expense', rules, categories)).toHaveLength(5);
    expect(patterns(titleSuggestions('a1', 'expense', rules, categories))).toEqual([]);
  });
});
