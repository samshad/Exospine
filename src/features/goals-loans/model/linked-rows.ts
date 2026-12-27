import {
  type Account,
  type Category,
  type Entry,
  type ListRow,
  type NamedEntry,
  namedEntryBuilder,
} from '@/domain';

/** One linked Entry of the list, with the names its row shows. A Transfer is the one half its item lists. */
export interface LinkedEntryRow extends NamedEntry {
  readonly row: ListRow;
}

/** The linked Entries as list rows (newest first, as read), each with its Account and Category names. */
export function linkedEntryRows(
  entries: readonly Entry[],
  accounts: readonly Account[],
  categories: readonly Category[],
): LinkedEntryRow[] {
  const named = namedEntryBuilder(accounts, categories);
  return entries.map((entry) => ({ row: { type: 'entry', entry }, ...named(entry) }));
}
