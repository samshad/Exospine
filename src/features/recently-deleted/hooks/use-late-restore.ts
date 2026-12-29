import {
  errorMessage,
  type LateRestore,
  type RestoreGroupResult,
  type RestoreItemInput,
  type RestoreOutcome,
  useAccounts,
} from '@/db';
import type { RecentlyDeletedItem } from '@/domain';
import { useRef } from 'react';
import { toast } from 'sonner';
import { goneTextFor } from '@/shared/lib/undo-gone';

import {
  goneText,
  groupRestoreText,
  lateRefusalText,
  RESTORE_UNCHECKED_TEXT,
  restoreFailedText,
} from '../model/restore-messages';

/** A late answer that is no result, or null. */
const troubleText = (late: LateRestore<unknown, unknown>): string | null => {
  if (late.kind === 'settled') return null;
  return late.kind === 'unchecked'
    ? RESTORE_UNCHECKED_TEXT
    : restoreFailedText(errorMessage(late.error));
};

/**
 * Says what became of a Restore the Save Tracker kept, as a toast: its dialog, and maybe the page,
 * is closed by then. Restored after all, or already back, is no news; gone for good is.
 */
export function useLateRestore() {
  const accounts = useAccounts();
  /** The items as they were pressed, by id: the list may have changed when the answer comes. */
  const pressed = useRef(new Map<string, RecentlyDeletedItem>());
  /** How many items each pressed group held, by group id. */
  const pressedGroups = useRef(new Map<string, number>());

  const tellRefusal = async (outcome: RestoreOutcome, itemId: string, picked: boolean) => {
    const item = pressed.current.get(itemId);
    if (outcome.kind !== 'refused' || item === undefined) return;
    // This may run long after the press, so the Accounts it saw may have been closed since.
    const read = await accounts.refetch();
    const text = lateRefusalText(outcome.check, item, read.data ?? [], picked);
    if (text !== null) toast.error(text, { description: item.title });
  };

  return {
    rememberPressed: (item: RecentlyDeletedItem) => {
      pressed.current.set(item.id, item);
    },
    rememberPressedGroup: (groupId: string, items: number) => {
      pressedGroups.current.set(groupId, items);
    },
    tellLateItem: (late: LateRestore<string | RestoreItemInput, RestoreOutcome>) => {
      const trouble = troubleText(late);
      if (trouble !== null) toast.error(trouble);
      if (late.kind !== 'settled') return;
      const { input, result } = late;
      if (result.kind === 'gone') toast(goneText);
      const { itemId, targetAccountId }: RestoreItemInput =
        typeof input === 'string' ? { itemId: input } : input;
      void tellRefusal(result, itemId, targetAccountId !== undefined);
    },
    /** `kept`: how many stayed by the plan that was written, not by the first one. */
    tellLateGroup: (late: LateRestore<string, RestoreGroupResult>) => {
      const trouble = troubleText(late);
      if (trouble !== null) toast.error(trouble);
      if (late.kind !== 'settled') return;
      const { restored, kept } = late.result;
      if (kept > 0) toast(groupRestoreText(restored, kept, late.result.lost));
      else if (restored === 0) toast(goneTextFor(pressedGroups.current.get(late.input) ?? 1));
    },
  };
}
