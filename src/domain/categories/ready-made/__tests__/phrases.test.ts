import type { CategoryKind } from '@/domain';
import { describe, expect, it } from 'vitest';

import { searchCategories } from '../search';
import { BUSINESS_COSTS_HIDDEN, FULL_LIST, NOTHING_HIDDEN } from './people';
import phrases from './phrases.json';

/** A person sees this many matches before "Show all" (R7). */
const SHOWN = 8;

const cases = phrases.map((row) => ({
  phrase: row.phrase,
  kind: row.kind as CategoryKind,
  ids: row.ids,
  businessBook: row.businessBook === true,
}));

const shown = (phrase: string, kind: CategoryKind, hidden: typeof NOTHING_HIDDEN) =>
  searchCategories(FULL_LIST, phrase, { kind, hidden })
    .slice(0, SHOWN)
    .map((match) => match.category.id);

describe('what people type finds its Category among the first 8, with the full list', () => {
  it('has all 261 phrases, 5 of them for a business Book, and each names a Category', () => {
    expect(cases).toHaveLength(261);
    expect(cases.filter((row) => row.businessBook)).toHaveLength(5);
    expect(cases.filter((row) => row.ids.length === 0)).toEqual([]);
  });

  it.each(cases)('$kind: "$phrase" shows $ids', ({ phrase, kind, ids, businessBook }) => {
    const hidden = businessBook ? NOTHING_HIDDEN : BUSINESS_COSTS_HIDDEN;
    expect(shown(phrase, kind, hidden)).toEqual(expect.arrayContaining(ids));
  });
});
