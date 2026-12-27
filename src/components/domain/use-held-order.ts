import { orderedItems, sameOrder } from '@/shared/lib/reorder';
import { REORDER_FAILED_TEXT } from '@/shared/lib/common-texts';
import { isRetryingSave, toastIfNotKept } from '@/shared/lib/retrying-save';
import { useState } from 'react';

/**
 * The dragged order of a Manage list, held until the saved order catches up. `moveTo` holds the
 * new order and hands it to `write`; a write the Save Tracker dropped puts the held order back
 * (one it keeps retrying stays on screen), and a failure that was not kept shows the reorder toast.
 */
export function useHeldOrder<T extends { readonly id: string }>({
  open,
  write,
}: {
  /** The saved order of the rows that can be dragged. */
  open: readonly T[];
  write: (next: readonly T['id'][], options: { onError: (error: unknown) => void }) => void;
}) {
  const [held, setHeld] = useState<readonly T['id'][] | null>(null);

  // Once the saved order catches up with the held one, the held one has done its job.
  if (held !== null && sameOrder(open, orderedItems(open, held))) setHeld(null);

  return {
    held,
    /** Holds `next` and writes it at once. */
    moveTo: (next: readonly T['id'][]) => {
      setHeld(next);
      write(next, {
        onError: (error) => {
          if (!isRetryingSave(error)) setHeld(null);
          toastIfNotKept(error, REORDER_FAILED_TEXT);
        },
      });
    },
  };
}
