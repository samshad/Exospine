import { describe, expect, it } from 'vitest';

import {
  autoFillCategory,
  type Category,
  type CategoryId,
  type CategoryPair,
  savedTitlesOfKind,
  type SavedTitle,
  type SavedTitleId,
  utcMillis,
} from '../..';

const cat = (id: string, kind: 'expense' | 'income'): Category => ({
  id: id as CategoryId,
  name: id,
  kind,
  parentId: null,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
});
const categories = [cat('food', 'expense'), cat('pay', 'income')];
const rule = (pattern: string, categoryId: string): SavedTitle => ({
  id: pattern as SavedTitleId,
  pattern,
  matchMode: 'contains',
  categoryId: categoryId as CategoryId,
  subcategoryId: null,
  sortOrder: 0,
  createdAt: utcMillis(1),
});
const rules = [rule('Star', 'food'), rule('Salary', 'pay')];
const food: CategoryPair = { categoryId: 'food' as CategoryId, subcategoryId: null };
const fresh = { categoryWasAutoFilled: false, titleChanged: true, isNew: true };

describe('autoFillCategory', () => {
  it('fills an empty Category from a matching Saved Title', () => {
    expect(autoFillCategory('Starbucks', 'expense', null, fresh, rules, categories)).toEqual(food);
  });

  it("uses only Saved Titles of the mode's Kind", () => {
    expect(autoFillCategory('Salary', 'expense', null, fresh, rules, categories)).toBeNull();
    expect(autoFillCategory('Salary', 'income', null, fresh, rules, categories)).toEqual({
      categoryId: 'pay',
      subcategoryId: null,
    });
  });

  it('leaves a hand-picked Category alone', () => {
    expect(autoFillCategory('Starbucks', 'expense', food, fresh, rules, categories)).toBeNull();
  });

  it('refills a Category that was auto-filled', () => {
    const state = { ...fresh, categoryWasAutoFilled: true };
    expect(autoFillCategory('Starbucks', 'expense', food, state, rules, categories)).toEqual(food);
  });

  it('on an existing Entry fills only after the title changed', () => {
    const open = { categoryWasAutoFilled: false, titleChanged: false, isNew: false };
    expect(autoFillCategory('Starbucks', 'expense', null, open, rules, categories)).toBeNull();
    expect(
      autoFillCategory(
        'Starbucks',
        'expense',
        null,
        { ...open, titleChanged: true },
        rules,
        categories,
      ),
    ).toEqual(food);
  });

  it('is null when nothing matches', () => {
    expect(autoFillCategory('Rent', 'expense', null, fresh, rules, categories)).toBeNull();
  });
});

describe('savedTitlesOfKind', () => {
  it("keeps only rules on a live Category of the mode's Kind", () => {
    const all = [...categories, { ...cat('old', 'expense'), isArchived: true }];
    const list = [
      rule('Star', 'food'),
      rule('Salary', 'pay'),
      rule('Old', 'old'),
      rule('X', 'gone'),
    ];
    expect(savedTitlesOfKind('expense', list, all).map((r) => r.pattern)).toEqual(['Star']);
    expect(savedTitlesOfKind('income', list, all).map((r) => r.pattern)).toEqual(['Salary']);
  });
});
