import type { Account } from '../accounts/account';
import { accountLabels, labelFor } from '../accounts/account-label';
import type { Category } from '../categories/category';
import { categoryPathLabel } from '../categories/category-label';
import type { Entry } from './entry';

/** One Entry with the names its list row shows. */
export interface NamedEntry {
  readonly entry: Entry;
  readonly accountName: string;
  readonly categoryName: string | null;
}

/** The builder of {@link NamedEntry} rows: the Account labels are made once, then used per Entry. */
export function namedEntryBuilder(
  accounts: readonly Account[],
  categories: readonly Category[],
): (entry: Entry) => NamedEntry {
  const labels = accountLabels(accounts);
  return (entry) => ({
    entry,
    accountName: labelFor(entry.accountId, labels),
    categoryName: categoryPathLabel(entry.categoryId, entry.subcategoryId, categories),
  });
}
