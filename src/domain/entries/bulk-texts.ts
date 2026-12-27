import { EXCLUDED_BUDGETS_MAX } from './excluded-budgets-cap';
import type { BulkWriteSkip, BulkWriteSkipReason } from './bulk-plan';

const SKIP_NOUN: Record<BulkWriteSkipReason, readonly [string, string]> = {
  transfer: ['transfer', 'transfers'],
  'balance-correction': ['balance correction', 'balance corrections'],
  'tax-payment': ['tax payment or refund', 'tax payments or refunds'],
  loan: ['loan entry', 'loan entries'],
  closed: ['entry on a closed account', 'entries on a closed account'],
  'not-closed': ['entry not on a closed account', 'entries not on a closed account'],
  'not-paid': ['entry that is not paid', 'entries that are not paid'],
  'excluded-cap': [
    `entry already at ${String(EXCLUDED_BUDGETS_MAX)} Excluded Budgets`,
    `entries already at ${String(EXCLUDED_BUDGETS_MAX)} Excluded Budgets`,
  ],
  changed: ['entry changed since', 'entries changed since'],
};

/** "1 transfer skipped." / "3 entries on a closed account skipped." (D16, D17). */
export function skipLine({ reason, count }: BulkWriteSkip): string {
  const [one, many] = SKIP_NOUN[reason];
  return `${count === 1 ? `1 ${one}` : `${String(count)} ${many}`} skipped.`;
}

/** The skip sentences for every skipped group, joined by a space; empty when nothing was skipped. */
export function skipLines(skipped: readonly BulkWriteSkip[]): string {
  return skipped.map(skipLine).join(' ');
}

/** A toast's first sentence, then the skip sentences after a space when any. */
export function withSkipLines(head: string, skipped: readonly BulkWriteSkip[]): string {
  const lines = skipLines(skipped);
  return lines === '' ? head : `${head} ${lines}`;
}

/** Nothing eligible (D16): "Nothing changed." then the skip sentences. Category, Account, Book, Copy. */
export function nothingChangedText(skipped: readonly BulkWriteSkip[]): string {
  return withSkipLines('Nothing changed.', skipped);
}
