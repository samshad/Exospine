import {
  BUDGETS_USAGE_LABEL,
  DELETED_ITEMS_USAGE_LABEL,
  ENTRIES_USAGE_LABEL,
  LOANS_USAGE_LABEL,
  TAX_FILINGS_USAGE_LABEL,
  usageMessage,
  type UsageLabel,
} from '../usage-message';
import type { BookUsage, BookUsageCheck } from './book-guards';

/** In the order the message lists them (03 §2.4.4). */
export const BOOK_USAGE_LABELS: readonly UsageLabel<BookUsageCheck>[] = [
  ENTRIES_USAGE_LABEL,
  BUDGETS_USAGE_LABEL,
  LOANS_USAGE_LABEL,
  TAX_FILINGS_USAGE_LABEL,
  DELETED_ITEMS_USAGE_LABEL,
];

/** `'12 entries use it.'`; nothing using it gives ''. */
export function bookCantDeleteMessage(usage: BookUsage): string {
  return usageMessage(usage, BOOK_USAGE_LABELS);
}
