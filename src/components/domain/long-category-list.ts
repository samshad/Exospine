import { type CategoryId, countedLabel } from '@/domain';

/** A list of Categories with more rows than this is long: Subcategories are closed, with a search. */
export const LONG_LIST_ROWS = 30;

export const SUBCATEGORIES_LABEL = { singular: 'subcategory', plural: 'subcategories' };

export const showSubcategoriesText = (n: number) => `Show ${countedLabel(n, SUBCATEGORIES_LABEL)}`;

interface Row {
  readonly id: CategoryId;
}

/** A main Category with its Subcategories. */
export interface CategoryGroup<T extends Row> {
  readonly main: T;
  readonly subs: readonly T[];
}

export interface LongListGroup<T extends Row> extends CategoryGroup<T> {
  /** How many of its Subcategories are still closed. */
  readonly closed: number;
}

export function isLongList<T extends Row>(groups: readonly CategoryGroup<T>[]): boolean {
  return groups.reduce((rows, group) => rows + 1 + group.subs.length, 0) > LONG_LIST_ROWS;
}

/**
 * What a long list draws, in the order of the list. `stay` always shows, `opened` holds the main
 * Categories whose button was pressed, and `found` is null while nothing is searched for.
 */
export function longList<T extends Row>(
  groups: readonly CategoryGroup<T>[],
  {
    stay,
    opened,
    found,
  }: {
    readonly stay: ReadonlySet<CategoryId>;
    readonly opened: ReadonlySet<CategoryId>;
    readonly found: ReadonlySet<CategoryId> | null;
  },
  picked: ReadonlySet<CategoryId>,
): LongListGroup<T>[] {
  const wanted = ({ id }: T) => found === null || found.has(id) || picked.has(id);
  return groups
    .filter(({ main, subs }) => wanted(main) || subs.some(wanted))
    .map(({ main, subs }) => {
      const shown = subs.filter(
        ({ id }) => stay.has(id) || opened.has(main.id) || found?.has(id) === true,
      );
      return { main, subs: shown, closed: subs.length - shown.length };
    });
}
