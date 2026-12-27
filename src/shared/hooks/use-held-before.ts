import { useEffect, useEffectEvent, useState } from 'react';

import type { HeldSaves } from './use-held-saves';

/** What an editor opened on, and how it reads that again: null data of a good read means gone. */
export interface OpenedHeld<Id> {
  readonly ids: readonly Id[];
  readonly readAgain: () => Promise<{
    readonly data: unknown;
    readonly isSuccess: boolean;
    readonly isFetching: boolean;
  }>;
}

/**
 * True in an editor opened while an earlier one's write of the same row was held, until that write
 * settled and the stored values were read again: on sooner, a Save would write the old ones back.
 * Decided when the editor opens, so its own write never counts. 'gone': that write took the row
 * away, so there is nothing to edit.
 */
export function useHeldBefore<Id>(
  saves: HeldSaves<Id>,
  { ids, readAgain }: OpenedHeld<Id>,
): boolean | 'gone' {
  const [held, setHeld] = useState<boolean | 'gone'>(() => saves.holdsAny(ids));
  const isFree = useEffectEvent(() => !saves.holdsAny(ids));
  const read = useEffectEvent(readAgain);
  useEffect(() => {
    if (held !== true) return;
    let reading = false;
    let left = false;
    const readRow = async (): Promise<void> => {
      const { data, isSuccess, isFetching } = await read();
      if (left) return;
      // A newer read took the place of this one: only its answer counts.
      if (isFetching) return readRow();
      setHeld(isSuccess && data === null ? 'gone' : false);
    };
    const check = () => {
      if (reading || !isFree()) return;
      reading = true;
      readRow().catch(() => {
        setHeld(false);
      });
    };
    const unsubscribe = saves.subscribe(check);
    check();
    return () => {
      left = true;
      unsubscribe();
    };
  }, [held, saves]);
  return held;
}
