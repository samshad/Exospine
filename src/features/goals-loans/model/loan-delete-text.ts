import {
  DELETED_ITEMS_USAGE_LABEL,
  ENTRIES_USAGE_LABEL,
  usageMessage,
  type UsageLabel,
} from '@/domain';
import type { ArchiveInsteadDialogData } from '@/shared/lib/archive-instead';

/** What can use a Loan, in the order the refusal lists it (plan §3 rule 3; no new words). */
const LOAN_USAGE_LABELS: readonly UsageLabel<'entries' | 'deletedItems'>[] = [
  ENTRIES_USAGE_LABEL,
  DELETED_ITEMS_USAGE_LABEL,
];

/** `'3 entries and 1 deleted item in Recently Deleted use it.'`; nothing using it gives ''. */
export const loanCantDeleteMessage = (usage: {
  readonly entries: number;
  readonly deletedItems: number;
}): string => usageMessage(usage, LOAN_USAGE_LABELS);

/** A Loan's Delete: the run and the "Can't delete" dialog. */
export interface LoanDeleteData {
  readonly run: () => void;
  readonly cantDelete: ArchiveInsteadDialogData;
}
