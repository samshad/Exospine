import { accountKeys } from './query-keys/accounts';
import { backupKeys } from './query-keys/backup';
import { bookKeys } from './query-keys/books';
import { budgetKeys } from './query-keys/budgets';
import { categoryKeys } from './query-keys/categories';
import { entryKeys } from './query-keys/entries';
import { goalKeys } from './query-keys/goals';
import { loanKeys } from './query-keys/loans';
import { preferenceKeys } from './query-keys/preferences';
import { recentlyDeletedKeys } from './query-keys/recently-deleted';
import { savedReportKeys } from './query-keys/saved-reports';
import { savedTitleKeys } from './query-keys/saved-titles';
import { scheduleKeys } from './query-keys/schedule';
import { settingKeys } from './query-keys/settings';
import { taxKeys } from './query-keys/tax';

/** One spread per area, append only, sorted A to Z. */
export const queryKeys = {
  ...accountKeys,
  ...backupKeys,
  ...bookKeys,
  ...budgetKeys,
  ...categoryKeys,
  ...entryKeys,
  ...goalKeys,
  ...loanKeys,
  ...preferenceKeys,
  ...recentlyDeletedKeys,
  ...savedReportKeys,
  ...savedTitleKeys,
  ...scheduleKeys,
  ...settingKeys,
  ...taxKeys,
};
