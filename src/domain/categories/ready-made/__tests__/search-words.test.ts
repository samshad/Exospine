import { describe, expect, it } from 'vitest';

import { READY_MADE } from '../list';
import { searchCategories } from '../search';
import { BUSINESS_COSTS_HIDDEN, FULL_LIST, labels, NOTHING_HIDDEN, OLD_TWELVE } from './people';

const find = (text: string, hidden = BUSINESS_COSTS_HIDDEN) =>
  labels(searchCategories(FULL_LIST, text, { kind: 'expense', hidden }));

const old = (text: string) =>
  labels(searchCategories(OLD_TWELVE, text, { kind: 'expense', hidden: NOTHING_HIDDEN }));

describe('the new search words (R2)', () => {
  it.each([
    ['utils', 'Bills and Utilities'],
    ['doc', 'Doctor in Health'],
    ['docs', 'Doctor in Health'],
    ['meds', 'Prescriptions in Health'],
  ])('"%s" finds %s', (text, expected) => {
    expect(find(text)).toEqual([expected]);
  });

  it('"ad" finds Advertising with a business Book', () => {
    expect(find('ad', NOTHING_HIDDEN)).toContain('Advertising in Business Costs');
  });

  it('"ads" finds Advertising, and only with a business Book (R22)', () => {
    expect(find('ads', NOTHING_HIDDEN)).toEqual(['Advertising in Business Costs']);
    expect(find('ads')).not.toContain('Advertising in Business Costs');
  });
});

describe('a person with the old 12 still gets an answer (R11)', () => {
  it('"dentist" finds Health', () => {
    expect(old('dentist')).toEqual(['Health']);
  });

  it('"haircut" finds nothing', () => {
    expect(find('haircut')).toEqual(['Haircut and salon in Personal Care']);
    expect(old('haircut')).toEqual([]);
  });

  it.each([
    ['petrol', 'Car', 'Transport'],
    ['tolls', 'Car', 'Transport'],
    ['furniture', 'House and Garden', 'Housing'],
    ['plumber', 'House and Garden', 'Housing'],
    ['shoes', 'Clothing', 'Shopping'],
    ['tailor', 'Clothing', 'Shopping'],
    ['yoga', 'Hobbies and Sports', 'Entertainment'],
    ['piano', 'Hobbies and Sports', 'Entertainment'],
  ])('"%s", a word of %s, leads to %s', (text, _lacking, expected) => {
    expect(old(text)).toEqual([expected]);
  });
});

describe('the ready-made list (R24)', () => {
  const subs = READY_MADE.flatMap((main) => main.subs.map((sub) => ({ main: main.id, sub })));

  it('has 30 Categories and 242 Subcategories', () => {
    expect(READY_MADE).toHaveLength(30);
    expect(subs).toHaveLength(242);
  });

  it('has no id twice', () => {
    const ids = [...READY_MADE.map((main) => main.id), ...subs.map(({ sub }) => sub.id)];
    expect(ids).toHaveLength(272);
    expect(new Set(ids).size).toBe(272);
  });

  it("gives each Subcategory its Category's id, a hyphen and a short name", () => {
    const wrong = subs.filter(
      ({ main, sub }) =>
        !sub.id.startsWith(`${main}-`) ||
        !/^[a-z0-9]+(-[a-z0-9]+)*$/.test(sub.id.slice(main.length + 1)),
    );
    expect(wrong).toEqual([]);
  });
});
