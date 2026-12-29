/** One thing that can use an item: its count key and how it reads. */
export interface UsageLabel<K extends string = string> {
  readonly check: K;
  readonly singular: string;
  readonly plural: string;
}

/** `'3 entries'`: the count with its singular or plural label. */
export const countedLabel = (n: number, label: Pick<UsageLabel, 'singular' | 'plural'>): string =>
  `${String(n)} ${n === 1 ? label.singular : label.plural}`;

/** `'3 entries, 1 budget and 1 loan use it.'`; counts of 0 are left out, and none at all gives ''. */
export function usageMessage<K extends string>(
  counts: Readonly<Partial<Record<K, number>>>,
  labels: readonly UsageLabel<K>[],
): string {
  const listed = labels
    .map((label) => ({ ...label, n: counts[label.check] ?? 0 }))
    .filter((label) => label.n > 0);
  const items = listed.map((label) => countedLabel(label.n, label));
  const last = items.pop();
  if (last === undefined) return '';
  const total = listed.reduce((sum, label) => sum + label.n, 0);
  const list = items.length === 0 ? last : `${items.join(', ')} and ${last}`;
  return `${list} ${total === 1 ? 'uses' : 'use'} it.`;
}

/** The "Can't delete" dialog title for an Account, Book, Category or Subcategory. */
export const cantDeleteTitle = (name: string): string => `Can't delete "${name}"`;

/** The usage labels Book and Category delete share (03 §2.4.4). */
export const ENTRIES_USAGE_LABEL = {
  check: 'entries',
  singular: 'entry',
  plural: 'entries',
} as const satisfies UsageLabel<'entries'>;

export const BUDGETS_USAGE_LABEL = {
  check: 'budgets',
  singular: 'budget',
  plural: 'budgets',
} as const satisfies UsageLabel<'budgets'>;

export const LOANS_USAGE_LABEL = {
  check: 'loans',
  singular: 'loan',
  plural: 'loans',
} as const satisfies UsageLabel<'loans'>;

export const TAX_FILINGS_USAGE_LABEL = {
  check: 'taxFilings',
  singular: 'tax filing',
  plural: 'tax filings',
} as const satisfies UsageLabel<'taxFilings'>;

export const DELETED_ITEMS_USAGE_LABEL = {
  check: 'deletedItems',
  singular: 'deleted item in Recently Deleted',
  plural: 'deleted items in Recently Deleted',
} as const satisfies UsageLabel<'deletedItems'>;

/** The Saved Titles page's name and the plural in the usage label. */
export const SAVED_TITLES_TEXT = 'Saved Titles';

export const SAVED_TITLES_USAGE_LABEL = {
  check: 'savedTitles',
  singular: 'Saved Title',
  plural: SAVED_TITLES_TEXT,
} as const satisfies UsageLabel<'savedTitles'>;
