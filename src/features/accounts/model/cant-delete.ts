import {
  cantDeleteMessage,
  cantDeleteTitle,
  onlyDeletedEntriesMessage,
  type UsageCounts,
} from '@/domain';

export interface CantDeleteCopy {
  readonly title: string;
  readonly message: string;
  readonly note: string | null;
  readonly onlyDeleted: boolean;
  readonly hasLiveEntries: boolean;
}

/** Builds the title, usage explanation, and action availability flags for Can't-delete dialog. */
export function buildCantDeleteCopy(accountName: string, usage: UsageCounts): CantDeleteCopy {
  const entries = usage.entries ?? 0;
  const deletedEntries = usage.deletedEntries ?? 0;
  const others = (usage.budgets ?? 0) + (usage.loans ?? 0) + (usage.deletedItems ?? 0);
  const onlyDeleted = entries === 0 && others === 0 && deletedEntries > 0;
  const hasLiveEntries = entries > 0;

  if (onlyDeleted) {
    const only = onlyDeletedEntriesMessage(deletedEntries);
    return {
      title: cantDeleteTitle(accountName),
      message: only.text,
      note: only.note,
      onlyDeleted: true,
      hasLiveEntries: false,
    };
  }

  return {
    title: cantDeleteTitle(accountName),
    message: cantDeleteMessage(usage).text,
    note: null,
    onlyDeleted: false,
    hasLiveEntries,
  };
}
