import { historySession } from '@/shared/lib/history-session';

import {
  EMPTY_LEDGER_SESSION,
  isEmptyLedgerSession,
  isLedgerSession,
  type LedgerSession,
} from '../model/ledger-data';
import type { SessionStore } from './use-held-session';
import {
  EMPTY_ACCOUNT_YEAR_SESSION,
  isAccountYearSession,
  isEmptyAccountYearSession,
  type AccountYearSession,
} from '../model/account-year-data';
import {
  type CategorySession,
  EMPTY_CATEGORY_SESSION,
  isCategorySession,
  isEmptyCategorySession,
} from '../model/category-report-data';
import {
  EMPTY_SUMMARY_SESSION,
  isEmptySummarySession,
  isSummarySession,
  type SummarySession,
} from '../model/summary-data';
import {
  EMPTY_TAX_REPORT_SESSION,
  isEmptyTaxReportSession,
  isTaxReportSession,
  type TaxReportSession,
} from '../model/tax-report-data';

/** The ledger's Book and Filters saved for one history entry; empty when none or when storage fails. */
export const ledgerSessionStore = historySession<LedgerSession>({
  prefix: 'reports-ledger:',
  isValue: isLedgerSession,
  empty: EMPTY_LEDGER_SESSION,
  isEmpty: isEmptyLedgerSession,
});

/** Summary's headline switch saved for one history entry; the default when none or when storage fails. */
export const summarySessionStore = historySession<SummarySession>({
  prefix: 'reports-summary:',
  isValue: isSummarySession,
  empty: EMPTY_SUMMARY_SESSION,
  isEmpty: isEmptySummarySession,
});

/** Account Year's chart view saved for one history entry; the balance curve when none or when storage fails. */
export const accountYearSessionStore = historySession<AccountYearSession>({
  prefix: 'reports-account-year:',
  isValue: isAccountYearSession,
  empty: EMPTY_ACCOUNT_YEAR_SESSION,
  isEmpty: isEmptyAccountYearSession,
});

/** Category's kind, look-back, Book, currency and chart saved for one history entry; the defaults when none or when storage fails. */
export const categorySessionStore = historySession<CategorySession>({
  prefix: 'reports-category:',
  isValue: isCategorySession,
  empty: EMPTY_CATEGORY_SESSION,
  isEmpty: isEmptyCategorySession,
});

/** The Tax Report's stepped year, Filters and Category switch saved for one history entry; the defaults when none or when storage fails. */
export const taxReportSessionStore = historySession<TaxReportSession>({
  prefix: 'reports-tax:',
  isValue: isTaxReportSession,
  empty: EMPTY_TAX_REPORT_SESSION,
  isEmpty: isEmptyTaxReportSession,
});

/**
 * A tab switch is a new history entry (a replace): copy each report's saved part from the old key to the
 * new one, so the Book, Filters and picks a person set survive it (D12).
 */
export function carryReportSessions(from: string, to: string): void {
  const copy = <T>(store: SessionStore<T>) => {
    store.write(to, store.read(from));
  };
  copy(ledgerSessionStore);
  copy(accountYearSessionStore);
  copy(categorySessionStore);
  copy(taxReportSessionStore);
}
