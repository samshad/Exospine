import { describe, expect, it } from 'vitest';
import { watchedIn } from '../..';
import { budget, catId } from './budget-fixtures';
import { cat, sub } from './limit-fixtures';

const categories = [
  cat('food'),
  cat('rent'),
  cat('pay', { kind: 'income' }),
  sub('snacks', 'food'),
];

describe('watchedIn (story 106)', () => {
  it('keeps watched ids in scope, in their order', () => {
    expect(watchedIn([catId('rent'), catId('food')], categories, budget())).toEqual([
      catId('rent'),
      catId('food'),
    ]);
  });
  it('drops deleted ids quietly', () => {
    expect(watchedIn([catId('gone'), catId('food')], categories, budget())).toEqual([
      catId('food'),
    ]);
  });
  it('drops ids out of the Budget scope quietly', () => {
    const only = budget({ includedCategoryIds: [catId('food')] });
    expect(watchedIn([catId('rent'), catId('food'), catId('pay')], categories, only)).toEqual([
      catId('food'),
    ]);
  });
});
