import { describe, expect, it } from 'vitest';
import { pictureOf } from '@/domain';
import { category } from '../../__tests__/standard-entry-fixtures';

describe('the picture of a Category', () => {
  it('is its own emoji before anything else (R17)', () => {
    const both = category('cat-groceries', { emoji: '🥕', icon: 'Car' });
    expect(pictureOf(both)).toEqual({ kind: 'emoji', text: '🥕' });
  });

  it('is its own icon before that of the starter Category (R17)', () => {
    expect(pictureOf(category('cat-groceries', { icon: 'Car' }))).toEqual({
      kind: 'icon',
      name: 'Car',
    });
  });

  it('is the emoji or icon of an own Category (R17)', () => {
    expect(pictureOf(category('own-1', { emoji: '🎣' }))).toEqual({ kind: 'emoji', text: '🎣' });
    expect(pictureOf(category('own-1', { icon: 'Gift' }))).toEqual({ kind: 'icon', name: 'Gift' });
  });

  it.each([
    ['cat-groceries', 'ShoppingCart'],
    ['cat-dining-out', 'Utensils'],
    ['cat-transport', 'Bus'],
    ['cat-housing', 'House'],
    ['cat-utilities', 'Zap'],
    ['cat-health', 'HeartPulse'],
    ['cat-shopping', 'ShoppingBag'],
    ['cat-entertainment', 'Film'],
    ['cat-other-expense', 'Tag'],
    ['cat-salary', 'Wallet'],
    ['cat-business-income', 'Store'],
    ['cat-other-income', 'CirclePlus'],
  ])('is %s shown with %s when it has none stored (R17)', (key, name) => {
    expect(pictureOf(category(key))).toEqual({ kind: 'icon', name });
  });

  it('stays when a starter Category is renamed (R17)', () => {
    expect(pictureOf(category('cat-groceries', { name: 'Food at home' }))).toEqual({
      kind: 'icon',
      name: 'ShoppingCart',
    });
  });

  it('is none for an own Category named like a starter one (R17)', () => {
    expect(pictureOf(category('own-1', { name: 'Groceries' }))).toBeNull();
  });

  it('is none for a Category outside the 12 without a stored one (R17)', () => {
    expect(pictureOf(category('cat-car', { name: 'Car' }))).toBeNull();
  });
});
