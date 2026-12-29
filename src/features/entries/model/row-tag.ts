import { ENTRY_STATUS_LABELS, type EntryStatus } from '@/domain';

/**
 * The tag of an Entries list row: its loan tag (`loanTagLabel`), and after it the status word of a
 * waiting or skipped Entry. Null when it has neither.
 */
export function rowTag(status: EntryStatus, loanTag: string | null): string | null {
  if (status === 'posted') return loanTag;
  const word = ENTRY_STATUS_LABELS[status];
  return loanTag === null ? word : `${loanTag} · ${word}`;
}
