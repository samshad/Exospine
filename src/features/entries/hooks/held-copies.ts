import { useSaveState } from '@/db';
import type { EntryId } from '@/domain';
import { createHeldSaves, useHoldsAny } from '@/shared/hooks/use-held-saves';
import { useEffect, useEffectEvent } from 'react';

import type { HeldCopy } from '../model/bulk-move-dialog';

/**
 * Source Entries whose copy is not surely settled (#125, #663), copied alone or with others: one
 * press, one copy. Owner: the Entries feature (Copy to another Account). Lifetime: from the press
 * until the copy settles; module-level so it outlives the editor, the dialog and the page.
 */
export const heldCopies = createHeldSaves<EntryId>();

/** What the Copy dialog of these source Entries shows while a copy of one of them is held. */
export function useHeldCopy(ids: readonly EntryId[]): HeldCopy {
  const held = useHoldsAny(heldCopies, ids);
  const { failedSinceIdle, unsavedCount } = useSaveState();
  // On its way for the first time is not "not saved" yet.
  return { held, unsavedCount: held && failedSinceIdle ? unsavedCount : 0 };
}

/**
 * Runs `close` once a copy of every one of these source Entries is saved: left open, the Copy
 * dialog would only turn Copy on again, for a second copy. `ids` is empty while it is closed.
 */
export function useCloseWhenCopied(ids: readonly EntryId[], close: () => void): void {
  const onSaved = useEffectEvent((saved: readonly EntryId[]) => {
    if (ids.length > 0 && ids.every((id) => saved.includes(id))) close();
  });
  useEffect(
    () =>
      heldCopies.onSaved((saved) => {
        onSaved(saved);
      }),
    [],
  );
}
