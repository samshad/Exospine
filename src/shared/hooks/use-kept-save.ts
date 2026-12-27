import { isRetryingSave } from '@/shared/lib/retrying-save';
import { guardEveryPress } from '@/shared/lib/second-press';
import { useEffect, useRef, useState } from 'react';

export interface KeptSave {
  /** True from `keep` until the Save Tracker saved the write or dropped it. */
  readonly kept: boolean;
  /**
   * Takes the error of a failed write; true when the Save Tracker kept it. `onSaved`, which closes
   * the dialog, then runs once it is saved, unless the screen was closed meanwhile.
   */
  readonly keep: (error: unknown, onSaved?: () => void) => boolean;
}

/**
 * The one lock on a button whose write is kept, so a second press writes nothing twice. It lives
 * in the screen: after closing and opening, a save key of its own lets the second write replace the
 * first, and `createHeldSaves` makes the second wait.
 */
export function useKeptSave(): KeptSave {
  const [kept, setKept] = useState(false);
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  return {
    kept,
    keep: (error, onSaved) => {
      if (!isRetryingSave(error)) return false;
      setKept(true);
      void error.settled.then((saved) => {
        setKept(false);
        // A dialog closed meanwhile stays closed, and a newer one stays open.
        if (!saved || !mounted.current || onSaved === undefined) return;
        onSaved();
        guardEveryPress();
      });
      return true;
    },
  };
}
