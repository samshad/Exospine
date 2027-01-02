import type { Category } from '@/domain';
import { describe, expect, it } from 'vitest';

import { category } from '../../../__tests__/standard-entry-fixtures';
import { findFull as full, findOld as old, FULL_LIST, HAIRCUT, OLD_TWELVE } from './people';

const withOwn = (people: readonly Category[], name: string): Category[] => [
  ...people,
  category('cat-own', { name, sortOrder: 99 }),
];

describe('one slip in a word (R3.3)', () => {
  it.each([
    ['a letter too many', 'haircutt'],
    ['a letter missing', 'harcut'],
    ['a letter changed', 'haircot'],
    ['two letters swapped', 'hiarcut'],
  ])('forgives %s: "%s"', (_form, text) => {
    expect(full(text)).toEqual([HAIRCUT]);
  });

  it.each([
    ['a letter too many', 'haircutt downtown'],
    ['a letter missing', 'harcut downtown'],
    ['a letter changed', 'haircot downtown'],
    ['two letters swapped', 'hiarcut downtown'],
  ])('forgives %s beside a word nothing matches: "%s" (R3.5)', (_form, text) => {
    expect(full(text)).toEqual([HAIRCUT]);
  });

  it.each(['harcutt', 'hiarcot', 'harcutt downtown', 'hiarcot downtown'])(
    'refuses two slips in one word: "%s"',
    (text) => {
      expect(full(text)).toEqual([]);
    },
  );

  it('forgives a slip in a word of four letters: "retn" finds Rent', () => {
    expect(full('retn')).toContain('Rent in Housing');
  });

  it.each([
    ['vet', 'vte', 'Vet in Pets'],
    ['bus', 'bsu', 'Bus, subway and train in Transport'],
  ])('forgives no slip in the three letters of "%s": "%s"', (right, slipped, name) => {
    expect(full(right)).toContain(name);
    expect(full(slipped)).toEqual([]);
  });
});

describe('a word of the list is no slip, an own Category is still found (R11)', () => {
  it.each([
    ['kids', 'Kidz'],
    ['pets', 'Petz'],
    ['gifts', 'Giftz'],
    ['holiday', 'Holliday'],
  ])('with the old 12, "%s" finds the own Category %s alone', (text, name) => {
    expect(old(text)).toEqual([]);
    expect(old(text, withOwn(OLD_TWELVE, name))).toEqual([name]);
  });

  it.each([
    ['kids', 'Kidz', 'Children'],
    ['pets', 'Petz', 'Pets'],
    ['gifts', 'Giftz', 'Gifts and Giving'],
    ['holiday', 'Holliday', 'Holiday gifts in Gifts and Giving'],
  ])('with the full list, "%s" shows the exact match, not the own %s', (text, own, exact) => {
    const people = withOwn(FULL_LIST, own);
    expect(full(own, people)).toContain(own);
    const found = full(text, people);
    expect(found).toContain(exact);
    expect(found).not.toContain(own);
  });

  it('with the old 12, takes no word of the list for a slip in half a text: "pets downtown" (R3.5)', () => {
    expect(old('pets downtown')).toEqual([]);
    expect(old('pets downtown', withOwn(OLD_TWELVE, 'Petz'))).toEqual(['Petz']);
  });

  it('keeps the slip of the other word beside a word of the list: "pet groomng"', () => {
    expect(full('pet groomng')).toEqual(['Grooming in Pets']);
  });

  it('keeps the slip of the other word for an own Category too: "kids campp"', () => {
    const people = withOwn(OLD_TWELVE, 'Kidz camp');
    expect(old('kids campp', people)).toEqual(['Kidz camp']);
  });
});
