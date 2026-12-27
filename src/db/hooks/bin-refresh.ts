import { LEDGER_REFRESH } from './ledger-refresh';
import { queryKeys } from './query-keys';

/**
 * Deletes, Undo and restores change the bin, the Entries list and the balances, and a restored
 * Category or Book brings back its Saved Titles, so those lists refresh too.
 */
export const BIN_REFRESH = [
  queryKeys.recentlyDeleted,
  queryKeys.categories,
  queryKeys.savedTitles,
  queryKeys.books,
  queryKeys.budgets,
  queryKeys.goals,
  queryKeys.taxRates,
  queryKeys.savedReports,
  queryKeys.taxFilings,
  queryKeys.devicePreference('customReportLast'),
  ...LEDGER_REFRESH,
];
