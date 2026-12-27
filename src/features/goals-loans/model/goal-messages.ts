import { type BulkWriteSkip, withSkipLines } from '@/domain';

/** The toasts and labels built with a Goal's name (plan §6, owner texts 3, 4, 5, 13, 16, 17, 18). */
export const noMatchText = (search: string) => `No goals match "${search}"`;
export const archivedText = (name: string) => `Archived "${name}"`;
export const unarchivedText = (name: string) => `Unarchived "${name}"`;
export const deletedText = (name: string) => `Deleted "${name}"`;
export const deleteFailedText = (name: string) => `Could not delete "${name}".`;
export const saveFailedText = (name: string) => `Couldn't save ${name}. Nothing was changed.`;

/** "Removed 3 entries from this goal." then the skip sentences (owner text 12). */
export function goalRemovedText(count: number, skipped: readonly BulkWriteSkip[]): string {
  return withSkipLines(
    `Removed ${String(count)} ${count === 1 ? 'entry' : 'entries'} from this goal.`,
    skipped,
  );
}

/** The bulk remove write was refused (owner text 28). */
export const BULK_REMOVE_GOAL_FAILED_TEXT =
  "Couldn't remove the entries from this goal. Nothing was changed.";
