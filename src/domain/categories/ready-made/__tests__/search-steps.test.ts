import type { CategoryKind } from '@/domain';
import { describe, expect, it } from 'vitest';

import { category } from '../../../__tests__/standard-entry-fixtures';
import { findFull, FULL_LIST, HAIRCUT, id, labels, search } from './people';

/** What a person without a business Book sees, sorted where the spec fixes no order. */
const find = (text: string, kind: CategoryKind = 'expense') =>
  labels(search(FULL_LIST, text, { kind })).sort();

describe('what a Category is found by (R2, R4)', () => {
  it.each([
    ['hydro', ['Electricity in Bills and Utilities']],
    ['vet', ['Pet insurance in Pets', 'Vet in Pets']],
    ['gas', ['Gas or fuel in Car', 'Heating and gas in Bills and Utilities']],
  ])('"%s" shows every meaning of the word (R2, R4)', (text, expected) => {
    expect(find(text)).toEqual(expected);
  });

  it.each([
    ['housing storage', 'Storage in Housing'],
    ['kids babysitter', 'Babysitter in Children'],
    ['auto tolls', 'Tolls in Car'],
  ])('"%s" joins a word of the Category with one of its own (R2)', (text, expected) => {
    expect(find(text)).toEqual([expected]);
  });

  it.each(['HYDRO', 'Hydro', 'hýdró'])('"%s" finds what "hydro" finds (R2)', (text) => {
    expect(find(text)).toEqual(['Electricity in Bills and Utilities']);
  });

  it.each(["children's clothes", 'children’s clothes', 'childrens clothes'])(
    '"%s" finds the name with an apostrophe (R2)',
    (text) => {
      expect(find(text)).toEqual(["Children's clothes in Children"]);
    },
  );

  it.each(["workers' compensation", 'workers compensation'])(
    '"%s" finds Workers\' compensation (R2)',
    (text) => {
      expect(find(text, 'income')).toEqual(["Workers' compensation in Government Benefits"]);
    },
  );

  it.each([
    ['cabs', 'Taxi and ride share in Transport'],
    ['tire', 'Tires in Car'],
    ['haircuts', HAIRCUT],
    ['battery', 'Hearing aids in Health'],
  ])('"%s" is found in the singular and the plural (R2)', (text, expected) => {
    expect(find(text)).toEqual([expected]);
  });

  it('finds a name with accents by the text without them: "eleve" (R2)', () => {
    const own = category('own-eleve', { name: 'Élève', sortOrder: 99 });
    expect(findFull('eleve', [...FULL_LIST, own])).toEqual(['Élève']);
  });
});

describe('the steps of a search: only the first that finds anything shows (R3)', () => {
  it('finds a begun last word: "hairc" (R3.1)', () => {
    expect(find('hairc')).toEqual([HAIRCUT]);
  });

  it('counts a beginning for the last word only (R3)', () => {
    expect(find('hairdr')).toEqual([HAIRCUT]);
    expect(find('clothes hairdr')).toContain(HAIRCUT);
    const begunFirst = find('hairdr clothes');
    expect(begunFirst).toContain('Clothes in Clothing');
    expect(begunFirst).not.toContain(HAIRCUT);
  });

  it('counts a beginning only as typed: "pets" does not begin "petrol" (R3)', () => {
    expect(find('pet')).toContain('Gas or fuel in Car');
    const pets = find('pets');
    expect(pets).toContain('Pets');
    expect(pets).not.toContain('Gas or fuel in Car');
  });

  it('finds text standing inside a name: "surance" (R3.2)', () => {
    expect(find('surance')).toEqual(
      [
        'Home insurance in Housing',
        'Health insurance in Health',
        'Car insurance in Car',
        'Travel insurance in Travel',
        'Pet insurance in Pets',
        'Insurance',
        'Life insurance in Insurance',
        'Disability or illness insurance in Insurance',
        'Long-term care insurance in Insurance',
        'Other insurance in Insurance',
      ].sort(),
    );
  });

  it('looks inside names only, not inside search words (R3.2)', () => {
    expect(find('surance', 'income')).toEqual(['Insurance payout in Other Income']);
  });

  it('shows no name holding the text while a word matches (R3.1 over R3.2)', () => {
    expect(find('arental', 'income')).toEqual(['Parental leave in Government Benefits']);
    const rent = find('rent', 'income');
    expect(rent).toContain('Rental Income');
    expect(rent).not.toContain('Parental leave in Government Benefits');
  });

  it('shows no slip while a begun word matches: "shov" (R3.1 over R3.3)', () => {
    // One letter changed from "shop", a search word of Shopping.
    expect(find('shoq')).toContain('Shopping');
    expect(find('shov')).toEqual(['Snow removal in House and Garden']);
  });

  it('shows no half match while every word matches: "dog food" (R3.1 over R3.4)', () => {
    expect(find('dog downtown')).toContain('Grooming in Pets');
    expect(find('dog food')).toEqual(['Pet food in Pets']);
  });

  it('shows no slip while a name holds the text: "ating" (R3.2 over R3.3)', () => {
    expect(find('eatimg')).toContain('Restaurant in Dining Out');
    expect(find('ating')).toEqual(['Heating and gas in Bills and Utilities']);
  });

  it('shows no half match while a name holds the text (R3.2 over R3.4)', () => {
    expect(find('insurance downtown')).toContain('Car insurance in Car');
    expect(find('ome insurance')).toEqual(['Home insurance in Housing']);
  });

  it('shows no half match while every word matches with a slip (R3.3 over R3.4)', () => {
    expect(find('wash downtown')).toContain('Car wash in Car');
    expect(find('groomng wash')).toEqual(['Grooming in Pets']);
  });

  it('shows no half match with a slip while half match as typed (R3.4 over R3.5)', () => {
    expect(find('parkng downtown')).toContain('Parking in Car');
    expect(find('parkng cinema')).toEqual(['Movies in Entertainment']);
  });

  it.each(['haircut downtown', 'haircutt', 'haircutt downtown'])(
    '"%s" finds Haircut and salon (R3.3 to R3.5)',
    (text) => {
      expect(find(text)).toEqual([HAIRCUT]);
    },
  );

  it('needs half of the words: two of four are enough, one of four is not (R3.4)', () => {
    expect(find('haircut salon zzzz qqqq')).toEqual([HAIRCUT]);
    expect(find('haircut zzzz qqqq xxxx')).toEqual([]);
  });

  it('needs two words of three: one is less than half (R3.4)', () => {
    expect(find('haircut zzzz qqqq')).toEqual([]);
  });

  it('finds nothing for "downtown" alone (R3)', () => {
    expect(find('downtown')).toEqual([]);
  });
});

describe('short and odd texts (R3)', () => {
  it.each(['h', 'H'])('"%s" finds names that begin with the letter', (text) => {
    const found = search(FULL_LIST, text);
    expect(labels(found)).toEqual(
      expect.arrayContaining(['Housing', 'Health', HAIRCUT, 'Home insurance in Housing']),
    );
    expect(found.map((m) => m.category.name).filter((name) => !/\bh/i.test(name))).toEqual([]);
  });

  it('finds nothing for "H&M", and for "H&M clothes" what "clothes" finds (R3)', () => {
    const clothes = find('clothes');
    expect(clothes).toContain('Clothes in Clothing');
    expect(find('H&M')).toEqual([]);
    expect(find('H&M clothes')).toEqual(clothes);
  });

  it.each([
    ['Category', null, 'H&M'],
    ['Subcategory', 'cat-clothing', 'H&M in Clothing'],
  ])('finds the person\'s own %s "H&M" by "H&M" and by "h" (R3)', (_level, parentId, label) => {
    const own = category('own-shop', {
      name: 'H&M',
      parentId: parentId === null ? null : id(parentId),
      sortOrder: 99,
    });
    const people = [...FULL_LIST, own];
    expect(findFull('H&M', people)).toEqual([label]);
    expect(findFull('h&m', people)).toEqual([label]);
    expect(findFull('h', people)).toContain(label);
  });

  it.each(['', '   ', '&', '- ! ?'])('takes the text "%s" without failing', (text) => {
    expect(() => find(text)).not.toThrow();
  });
});
