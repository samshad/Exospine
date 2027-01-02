import type { CategoryKind } from '@/domain';
import { describe, expect, it } from 'vitest';

import { searchCategories } from '../search';
import rows from './known-words.json';
import { BUSINESS_COSTS_HIDDEN, FULL_LIST, labels, NOTHING_HIDDEN, OLD_TWELVE } from './people';

/** The table names at most this many matches of the other Kind. */
const NAMED = 3;

const cases = rows.flatMap((group) =>
  Object.entries(group.words).map(([word, other]) => ({
    list: group.list,
    kind: group.kind as CategoryKind,
    word,
    other,
  })),
);

const found = (list: string, kind: CategoryKind, word: string) =>
  labels(
    searchCategories(list === 'old' ? OLD_TWELVE : FULL_LIST, word, {
      kind,
      hidden: list === 'old' ? NOTHING_HIDDEN : BUSINESS_COSTS_HIDDEN,
    }),
  );

describe('a word of the ready-made list is never taken for a slip of another one (R11)', () => {
  it('has all 109 reviewed words', () => {
    expect(cases).toHaveLength(109);
  });

  it.each(cases)('$list list, $kind: "$word" finds nothing', ({ list, kind, word }) => {
    expect(found(list, kind, word)).toEqual([]);
  });

  it.each(cases)(
    '$list list, $kind: "$word" finds $other under the other Kind (R9)',
    ({ list, kind, word, other }) => {
      const matches = found(list, kind === 'expense' ? 'income' : 'expense', word);
      expect(matches.slice(0, NAMED)).toEqual(other);
    },
  );
});
