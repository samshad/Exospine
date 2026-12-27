import {
  type Account,
  accountLabels,
  type AccountId,
  type Category,
  categoryPathLabel,
  type Entry,
  type EntryId,
  labelFor,
  type ListRow,
} from '@/domain';

export interface RecentItem {
  /** A paired Transfer stands for its From half. */
  readonly entry: Entry;
  readonly accountName: string;
  readonly categoryName: string | null;
  readonly pair?: { readonly fromName: string; readonly toName: string };
}

/** The rows of the Recent Activity card, labelled the way the Entries list labels them. */
export function recentItems(
  rows: readonly ListRow[],
  accounts: readonly Account[],
  categories: readonly Category[],
): RecentItem[] {
  const labels: ReadonlyMap<AccountId, string> = accountLabels(accounts);
  return rows.map((row): RecentItem => {
    if (row.type === 'transfer') {
      return {
        entry: row.from,
        accountName: '',
        categoryName: null,
        pair: {
          fromName: labelFor(row.from.accountId, labels),
          toName: labelFor(row.to.accountId, labels),
        },
      };
    }
    return {
      entry: row.entry,
      accountName: labelFor(row.entry.accountId, labels),
      categoryName: categoryPathLabel(row.entry.categoryId, row.entry.subcategoryId, categories),
    };
  });
}

export interface RecentData {
  /** Undefined until the Entries, Accounts and Categories have loaded. */
  readonly items: readonly RecentItem[] | undefined;
  readonly onOpen: (id: EntryId) => void;
}
