import { describe, expect, it } from 'vitest';

import { mergeConfirmBody, mergeConfirmLines } from '../model/category-messages';

describe('mergeConfirmLines count line', () => {
  const count = (entries: number, titles: number) =>
    mergeConfirmLines('Food', false, entries, titles);

  it('uses "moves" for one part with a count of 1', () => {
    expect(count(1, 0)).toEqual(['1 entry moves.']);
    expect(count(0, 1)).toEqual(['1 Saved Title moves.']);
  });

  it('uses "move" for a plural count or two parts', () => {
    expect(count(12, 0)).toEqual(['12 entries move.']);
    expect(count(0, 3)).toEqual(['3 Saved Titles move.']);
    expect(count(1, 1)).toEqual(['1 entry and 1 Saved Title move.']);
    expect(count(12, 1)).toEqual(['12 entries and 1 Saved Title move.']);
  });

  it('leaves the line out at zero and puts the Subcategories line first', () => {
    expect(count(0, 0)).toEqual([]);
    expect(mergeConfirmLines('Food', true, 2, 0)).toEqual([
      'Subcategories with the same name join; the others move under Food.',
      '2 entries move.',
    ]);
  });
});

describe('mergeConfirmBody', () => {
  it('reads "in" for a Category', () => {
    expect(mergeConfirmBody('Shopping', 'Food')).toBe(
      'Every entry in Shopping moves to Food, and Shopping is removed.',
    );
  });
});
