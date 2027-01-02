import { describe, expect, it } from 'vitest';
import {
  hiddenCategories,
  HOME_BOOK_ID,
  leadCategory,
  parseBookId,
  withoutHidden,
  type BookId,
  type Category,
  type CategoryId,
} from '@/domain';
import { category } from '../../__tests__/standard-entry-fixtures';
import { FULL_LIST, id, OLD_TWELVE, withChanged } from '../ready-made/__tests__/people';

const SUB = id('cat-business-costs-advertising');

/** Every row that is neither Business Costs nor a Subcategory of it. */
const OTHER_ROWS = FULL_LIST.filter((row) => !row.id.startsWith('cat-business-costs'));

const shopBook = (): BookId => {
  const parsed = parseBookId('book-shop');
  if (!parsed.ok) throw new Error('fixture');
  return parsed.value;
};

type Used = 'without it' | 'has it' | 'null';
const EVER_USED: Readonly<Record<Used, ReadonlySet<CategoryId> | null>> = {
  'without it': new Set([id('cat-groceries')]),
  'has it': new Set([id('cat-groceries'), id('cat-business-costs')]),
  null: null,
};

const hidden = (
  used: Used,
  {
    filter = false,
    keep = [],
    hasBusinessBook = false,
    people = FULL_LIST,
  }: {
    filter?: boolean;
    keep?: readonly CategoryId[];
    hasBusinessBook?: boolean;
    people?: readonly Category[];
  } = {},
): ReadonlySet<CategoryId> =>
  hiddenCategories(
    people,
    { recent: new Map(), everUsed: EVER_USED[used], hasBusinessBook },
    { keep, filter },
  );

const NONE: ReadonlySet<CategoryId> = new Set();

/** What a person is offered: the facts fix these rows, not which ids the hidden set holds. */
const offered = (...args: Parameters<typeof hidden>): Category[] =>
  withoutHidden(FULL_LIST, hidden(...args));

describe('Business Costs without a business Book', () => {
  it.each<Used>(['without it', 'has it', 'null'])(
    'is not offered in a form, with its Subcategories, ever used: %s (R22)',
    (used) => {
      expect(offered(used)).toEqual(OTHER_ROWS);
    },
  );

  it('is not in a filter when no Entry has used it (R22)', () => {
    expect(offered('without it', { filter: true })).toEqual(OTHER_ROWS);
  });

  it('is in a filter once an Entry has used it (R22)', () => {
    expect(hidden('has it', { filter: true })).toEqual(NONE);
  });

  it('is in a filter when it is not known what was used (R22)', () => {
    expect(hidden('null', { filter: true })).toEqual(NONE);
  });

  it.each([false, true])('shows when it is the picked one, filter: %s (R22)', (filter) => {
    const keep = [id('cat-business-costs')];
    expect(hidden('without it', { filter, keep })).toEqual(NONE);
  });

  it.each([false, true])('shows when its Subcategory is picked, filter: %s (R22)', (filter) => {
    expect(hidden('without it', { filter, keep: [SUB] })).toEqual(NONE);
  });

  it('shows when the picked Subcategory of it is archived (R22)', () => {
    const people = withChanged(FULL_LIST, { [SUB]: { isArchived: true } });
    expect(hidden('without it', { people, keep: [SUB] })).toEqual(NONE);
  });

  it('shows when it is archived itself and picked (R22)', () => {
    const people = withChanged(FULL_LIST, { 'cat-business-costs': { isArchived: true } });
    expect(hidden('without it', { people, keep: [id('cat-business-costs')] })).toEqual(NONE);
  });

  it('stays hidden when something else is picked (R22)', () => {
    const keep = [id('cat-groceries'), id('cat-groceries-bakery')];
    expect(offered('without it', { keep })).toEqual(OTHER_ROWS);
  });

  it('takes exactly its 21 rows out of the list and keeps the order (R22)', () => {
    const left = offered('without it');
    expect(left).toEqual(OTHER_ROWS);
    expect(left).toHaveLength(251);
  });

  it("treats the person's own Subcategory of it like the ready-made ones (R22)", () => {
    const own = category('own-1', { name: 'Shop rent', parentId: id('cat-business-costs') });
    const people = [...FULL_LIST, own];
    expect(withoutHidden(people, hidden('without it', { people }))).toEqual(OTHER_ROWS);
    expect(hidden('without it', { people, keep: [own.id] })).toEqual(NONE);
  });

  it('hides nothing from a person who does not have it (R22)', () => {
    expect(hidden('without it', { people: OLD_TWELVE })).toEqual(NONE);
    expect(withoutHidden(OLD_TWELVE, NONE)).toEqual(OLD_TWELVE);
  });
});

describe('Business Costs with a business Book', () => {
  it.each([false, true])('is never hidden, filter: %s (R22)', (filter) => {
    expect(offered('without it', { filter, hasBusinessBook: true })).toEqual(FULL_LIST);
  });
});

const lead = (
  people: readonly Category[],
  kind: Category['kind'] = 'expense',
  bookId: BookId | null = shopBook(),
) => leadCategory(people, kind, bookId);

const MOVED = withChanged(
  FULL_LIST.filter((row) => row.parentId !== id('cat-business-costs')),
  { 'cat-business-costs': { parentId: id('cat-shopping') } },
);

describe('Business Costs moved under another Category', () => {
  it('is not hidden (R22)', () => {
    expect(hidden('without it', { people: MOVED })).toEqual(NONE);
  });

  it('does not lead in a business Book (R23)', () => {
    expect(lead(MOVED)).toBeNull();
  });
});

describe('the Category that leads the Entry form', () => {
  it('is Business Costs for an Expense in a business Book (R23)', () => {
    expect(lead(FULL_LIST)).toMatchObject({ id: 'cat-business-costs', name: 'Business Costs' });
  });

  it('is Business Costs for an old Entry in an archived business Book only if on offer (R23)', () => {
    const stored = offered('without it', { keep: [id('cat-business-costs')] });
    expect(lead(stored)).toMatchObject({ id: 'cat-business-costs' });
    expect(lead(offered('without it'))).toBeNull();
  });

  it('is none for Income (R23)', () => {
    expect(lead(FULL_LIST, 'income')).toBeNull();
  });

  it('is none in Home (R23)', () => {
    expect(lead(FULL_LIST, 'expense', HOME_BOOK_ID)).toBeNull();
  });

  it('is none without a Book (R23)', () => {
    expect(lead(FULL_LIST, 'expense', null)).toBeNull();
  });

  it('is none when Business Costs is missing (R23)', () => {
    expect(lead(FULL_LIST.filter((row) => row.id !== id('cat-business-costs')))).toBeNull();
  });

  it('is none when Business Costs is archived (R23)', () => {
    const people = withChanged(FULL_LIST, { 'cat-business-costs': { isArchived: true } });
    expect(lead(people)).toBeNull();
  });
});
