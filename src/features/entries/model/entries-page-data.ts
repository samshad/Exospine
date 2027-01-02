import type { LoadStatus } from '@/shared/lib/load-status';
import type {
  Account,
  AccountId,
  Book,
  BookScope,
  Budget,
  BudgetId,
  Category,
  CategoryHelp,
  CategoryId,
  CivilDate,
  CurrencyCode,
  EntryFilter,
  Goal,
  GoalId,
  Loan,
  LoanId,
} from '@/domain';
import type { EntryListItem } from '@/domain/entries/entry-list-items';

import type { BulkCategoryDialogData } from './bulk-category-dialog';
import type {
  BulkAccountDialogData,
  BulkBookDialogData,
  BulkCopyDialogData,
} from './bulk-move-dialog';
import type { Selection, SelectionActions, SummaryRow } from '@/domain';

/** Everything the Entries page shows, loaded and ready for the View. */
export interface EntriesPageData {
  /** `error` shows `ENTRIES_LOAD_FAILED_TEXT` with Retry. */
  status: LoadStatus;
  /** Retries every query that failed to load. */
  retry: () => void;
  /** Day headers and rows, in order. */
  items: EntryListItem[];
  /** The Books the list shows. */
  scope: BookScope;
  /** The filter as the toolbar shows it (search as typed); stale ids already dropped. */
  filter: EntryFilter;
  /** True when the list on screen is narrowed by search or a filter. */
  filtered: boolean;
  /** Summary lines over every match; empty while no search or filter is active or while loading. */
  summary: SummaryRow[];
  /** True when a summary figure or a day Net is too large: the page shows the notice. */
  tooLarge: boolean;
  moreFiltersCount: number;
  names: {
    accounts: ReadonlyMap<AccountId, string>;
    categories: ReadonlyMap<CategoryId, string>;
    budgets: ReadonlyMap<BudgetId, string>;
    goals: ReadonlyMap<GoalId, string>;
    loans: ReadonlyMap<LoanId, string>;
  };
  accounts: readonly Account[];
  /** Currencies the Filters panel offers. */
  currencies: readonly CurrencyCode[];
  setFilter: (filter: EntryFilter) => void;
  /** "Reset Filters": search, dates, Side and filters clear; Sort stays (D13). */
  resetFilters: () => void;
  /** "[name] ••[last4]" per Account. */
  accountLabels: ReadonlyMap<AccountId, string>;
  categories: readonly Category[];
  help: CategoryHelp;
  budgets: readonly Budget[];
  /** The Goals and Loans to filter by (archived ones while picked); empty until needed. */
  goals: readonly Goal[];
  loans: readonly Loan[];
  /** The "More filters" panel; it lives here so the Goal and Loan lists load when it opens. */
  panel: {
    open: boolean;
    setOpen: (open: boolean) => void;
    /** Whether "Taxed only" is offered: Tax is on. */
    showTaxedOnly: boolean;
  };
  /** True until the Tax setting is known: a file could hold Entries the kept choice leaves out. */
  csvShut: boolean;
  books: readonly Book[];
  /** New search words wait for the typing to rest: the items are still those of the old ones. */
  rowsAreOld: boolean;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  fetchNextPage: () => void;
  today: CivilDate;
  isExportingCsv: boolean;
  downloadCsv: () => void;
  selection: Selection;
  /** The Selection bar's actions and its "Saving…" flag. */
  bulk: {
    actions: SelectionActions;
    saving: boolean;
    categoryDialog: BulkCategoryDialogData | null;
    accountDialog: BulkAccountDialogData | null;
    bookDialog: BulkBookDialogData | null;
    copyDialog: BulkCopyDialogData | null;
  };
}
