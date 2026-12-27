import {
  BUDGETS_USAGE_LABEL,
  DELETED_ITEMS_USAGE_LABEL,
  LOANS_USAGE_LABEL,
  usageMessage,
} from '../usage-message';

/** What can use an Account: live Entries, Budgets and Loans, deleted Entries and other deleted items. */
export type UsageCheck = 'entries' | 'budgets' | 'loans' | 'deletedEntries' | 'deletedItems';

export type UsageCounts = Readonly<Partial<Record<UsageCheck, number>>>;

/** In the order the message lists them (03 §2.4.4). */
export const USAGE_CHECKS: readonly {
  readonly check: UsageCheck;
  readonly singular: string;
  readonly plural: string;
}[] = [
  { check: 'entries', singular: 'entry', plural: 'entries' },
  BUDGETS_USAGE_LABEL,
  LOANS_USAGE_LABEL,
  {
    check: 'deletedEntries',
    singular: 'deleted entry in Recently Deleted',
    plural: 'deleted entries in Recently Deleted',
  },
  DELETED_ITEMS_USAGE_LABEL,
];

export function usageTotal(counts: UsageCounts): number {
  return USAGE_CHECKS.reduce((sum, c) => sum + (counts[c.check] ?? 0), 0);
}

/** A currency cannot change while anything uses the Account. */
export function isCurrencyLocked(counts: UsageCounts): boolean {
  return usageTotal(counts) > 0;
}

/** `'3 entries and 1 budget use it.'`; counts of 0 are left out, and none at all gives ''. */
export function cantDeleteMessage(counts: UsageCounts): { readonly text: string } {
  return { text: usageMessage(counts, USAGE_CHECKS) };
}

/** Only deleted Entries in Recently Deleted block deletion (03 §2.4.4). */
export function onlyDeletedEntriesMessage(count: number): {
  readonly text: string;
  readonly note: string;
} {
  const noun = count === 1 ? 'deleted entry is' : 'deleted entries are';
  return {
    text: `${String(count)} ${noun} waiting in Recently Deleted.`,
    note: 'Deleting them for good also removes any deleted transfer with another account, from both accounts.',
  };
}
