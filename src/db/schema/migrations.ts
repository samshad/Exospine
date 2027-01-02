import { migration0100Core } from './0100-core';
import { migration0210EntriesCategories } from './0210-entries-categories';
import { migration0230SavedTitles } from './0230-saved-titles';
import { migration0240EntryIndexes } from './0240-entry-indexes';
import { migration0241RecentlyDeleted } from './0241-recently-deleted';
import { migration0270CustomCurrencies } from './0270-custom-currencies';
import { migration0320Budgets } from './0320-budgets';
import { migration0330GoalsLoans } from './0330-goals-loans';
import { migration0331LoanTargetDate } from './0331-loan-target-date';
import { migration0332GoalTakesOut } from './0332-goal-takes-out';
import { migration0333LoanInterest } from './0333-loan-interest';
import { migration0410TaxRates } from './0410-tax-rates';
import { migration0430SavedReports } from './0430-saved-reports';
import { migration0440TaxFilings } from './0440-tax-filings';
import { migration0441TaxFilingFigures } from './0441-tax-filing-figures';
import { migration0442EntryTaxFiling } from './0442-entry-tax-filing';
import { migration0520SyncState } from './0520-sync-state';
import { migration0550EntryAttachments } from './0550-entry-attachments';
import type { Migration } from './migrate';

/** Every migration the app knows. One line each, append only, sorted A to Z by id. */
export const MIGRATIONS: readonly Migration[] = [
  migration0100Core,
  migration0210EntriesCategories,
  migration0230SavedTitles,
  migration0240EntryIndexes,
  migration0241RecentlyDeleted,
  migration0270CustomCurrencies,
  migration0320Budgets,
  migration0330GoalsLoans,
  migration0331LoanTargetDate,
  migration0332GoalTakesOut,
  migration0333LoanInterest,
  migration0410TaxRates,
  migration0430SavedReports,
  migration0440TaxFilings,
  migration0441TaxFilingFigures,
  migration0442EntryTaxFiling,
  migration0520SyncState,
  migration0550EntryAttachments,
];
