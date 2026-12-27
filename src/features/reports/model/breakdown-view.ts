import {
  type Account,
  accountLabel,
  type Book,
  type BreakdownBlock,
  type BreakdownKey,
  type BreakdownRowKey,
  calendarSpanOf,
  type Category,
  categoryPathLabel,
  formatPeriodLabel,
  HOME_BOOK_ID,
  HOME_BOOK_TEXT,
  NO_ACCOUNT_TEXT,
  NO_CATEGORY_LABEL,
  type NumberMarks,
  type ReportBreakdownRow,
  type ReportTotals,
  reportTotalsTooLarge,
  taxLabelOf,
  taxRateDisplay,
  TAX_WORD,
  NO_TAX_CHIP,
} from '@/domain';
import { DELETED_BOOK_TEXT, NO_SUBCATEGORY_TEXT } from '@/shared/lib/common-texts';

import { DELETED_ACCOUNT_TEXT, DELETED_CATEGORY_TEXT } from './custom-report-texts';

/** What a row key needs to be named: the records it can point at, the number marks and the Group by above it. */
export interface BreakdownNames {
  readonly categories: readonly Category[];
  readonly accounts: readonly Account[];
  readonly books: readonly Book[];
  readonly marks: NumberMarks;
  /** Then by Subcategory under Group by Main category shows the name alone; the main is in the row above. */
  readonly groupBy: BreakdownKey;
}

/** True when the row's record is not in the loaded records: it was deleted ("Deleted ..." rows sort last). */
export function isDeletedRow(key: BreakdownRowKey, names: BreakdownNames): boolean {
  switch (key.kind) {
    case 'category':
    case 'subcategory':
      return key.id !== null && !names.categories.some((c) => c.id === key.id);
    case 'account':
      return key.id !== null && !names.accounts.some((a) => a.id === key.id);
    case 'book':
      return key.id !== HOME_BOOK_ID && !names.books.some((b) => b.id === key.id);
    default:
      return false;
  }
}

/**
 * True when a figure of any row or nested row is too large to show. A row can be while the totals
 * are not: Refunds in other rows lower the totals (or a row's Net sums its Income and its refunded
 * Expense).
 */
export function breakdownTooLarge(blocks: readonly BreakdownBlock[]): boolean {
  const totalsOf = (rows: readonly ReportBreakdownRow[]): ReportTotals[] =>
    rows.flatMap((row) => [row.totals, ...totalsOf(row.children)]);
  return reportTotalsTooLarge(blocks.flatMap((block) => totalsOf(block.rows)));
}

/** The one name of a row, for the screen, the sort and the file. */
export function breakdownLabel(key: BreakdownRowKey, names: BreakdownNames): string {
  switch (key.kind) {
    case 'category': {
      if (key.id === null) return NO_CATEGORY_LABEL;
      return names.categories.find((c) => c.id === key.id)?.name ?? DELETED_CATEGORY_TEXT;
    }
    case 'subcategory': {
      if (key.id === null) return NO_SUBCATEGORY_TEXT;
      const sub = names.categories.find((c) => c.id === key.id);
      if (sub === undefined) return DELETED_CATEGORY_TEXT;
      if (names.groupBy === 'main-category') return sub.name;
      return categoryPathLabel(key.mainId, key.id, names.categories) ?? sub.name;
    }
    case 'account': {
      if (key.id === null) return NO_ACCOUNT_TEXT;
      const account = names.accounts.find((a) => a.id === key.id);
      return account === undefined ? DELETED_ACCOUNT_TEXT : accountLabel(account);
    }
    case 'book': {
      if (key.id === HOME_BOOK_ID) return HOME_BOOK_TEXT;
      return names.books.find((b) => b.id === key.id)?.name ?? DELETED_BOOK_TEXT;
    }
    case 'month':
    case 'quarter':
    case 'year':
      return formatPeriodLabel(calendarSpanOf(key.kind, key.from));
    case 'tax': {
      if (!key.hasTax) return NO_TAX_CHIP;
      const label = taxLabelOf(key.label) ?? TAX_WORD;
      return key.rate === null ? label : taxRateDisplay({ label, rate: key.rate }, names.marks);
    }
  }
}
