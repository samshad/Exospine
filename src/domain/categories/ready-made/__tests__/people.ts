import { hiddenCategories, type Category, type CategoryId, type CategoryKind } from '@/domain';

import { category } from '../../../__tests__/standard-entry-fixtures';
import { READY_MADE } from '../list';
import { searchCategories, type CategoryMatch } from '../search';

export const id = (text: string): CategoryId => text as CategoryId;

/** The 12 Categories people have today, in the order of their list. None has a Subcategory. */
const OLD: readonly (readonly [string, string, CategoryKind])[] = [
  ['cat-groceries', 'Groceries', 'expense'],
  ['cat-dining-out', 'Dining Out', 'expense'],
  ['cat-transport', 'Transport', 'expense'],
  ['cat-housing', 'Housing', 'expense'],
  ['cat-utilities', 'Utilities', 'expense'],
  ['cat-health', 'Health', 'expense'],
  ['cat-shopping', 'Shopping', 'expense'],
  ['cat-entertainment', 'Entertainment', 'expense'],
  ['cat-other-expense', 'Other Expense', 'expense'],
  ['cat-salary', 'Salary', 'income'],
  ['cat-business-income', 'Business Income', 'income'],
  ['cat-other-income', 'Other Income', 'income'],
];

/** A person with the old 12. */
export const OLD_TWELVE: readonly Category[] = OLD.map(([key, name, kind], sortOrder) =>
  category(key, { name, kind, sortOrder }),
);

/** A new person: every ready-made Category and Subcategory, in the order of the list. */
export const FULL_LIST: readonly Category[] = READY_MADE.flatMap((main, sortOrder) => [
  category(main.id, { name: main.name, kind: main.kind, sortOrder }),
  ...main.subs.map((sub, place) =>
    category(sub.id, { name: sub.name, kind: main.kind, parentId: main.id, sortOrder: place }),
  ),
]);

export const NOTHING_HIDDEN: ReadonlySet<CategoryId> = new Set();

/** What the app hides from a person without a business Book (R22), as it hands it to the search. */
export const BUSINESS_COSTS_HIDDEN: ReadonlySet<CategoryId> = hiddenCategories(
  FULL_LIST,
  { recent: new Map(), everUsed: new Set(), hasBusinessBook: false },
  { keep: [], filter: false },
);

/** The same people with some rows changed, by id. */
export const withChanged = (
  people: readonly Category[],
  changes: Readonly<Record<string, Partial<Category>>>,
): Category[] => people.map((row) => ({ ...row, ...changes[row.id] }));

/** "Haircut and salon in Personal Care", or the name alone for a main Category (R5). */
export const labels = (matches: readonly CategoryMatch[]): string[] =>
  matches.map((match) =>
    match.parent === null ? match.category.name : `${match.category.name} in ${match.parent.name}`,
  );

type SearchOptions = Parameters<typeof searchCategories>[2];

/** A search; unless said otherwise, for an Expense and without a business Book. */
export const search = (
  people: readonly Category[],
  text: string,
  options: Partial<SearchOptions> = {},
): CategoryMatch[] =>
  searchCategories(people, text, { kind: 'expense', hidden: BUSINESS_COSTS_HIDDEN, ...options });

/** What a new person with the full list reads. */
export const findFull = (text: string, people: readonly Category[] = FULL_LIST): string[] =>
  labels(search(people, text));

/** What a person with the old 12 reads. They have no Business Costs to hide. */
export const findOld = (text: string, people: readonly Category[] = OLD_TWELVE): string[] =>
  labels(search(people, text, { hidden: NOTHING_HIDDEN }));

export const HAIRCUT = 'Haircut and salon in Personal Care';
