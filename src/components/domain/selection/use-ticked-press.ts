import { type BulkWriteSkip, nothingChangedText } from '@/domain';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

/** A press on a Selection bar button: `act` gets the rows of the keys ticked at the press. */
export type TickedPress<Row> = (
  failedText: string,
  act: (rows: readonly Row[], keys: readonly string[]) => void,
) => void;

/**
 * The ticked rows are read again after each tick or write, so a press waits for them instead of
 * finding none. One instance per bar: while one press waits, another does nothing. A press is dropped
 * for good once the selection empties or the bar unmounts, so it never acts on what was let go.
 */
export function useTickedPress<Row>(
  selection: { readonly keys: readonly string[] },
  readRows: (keys: readonly string[]) => Promise<Row[]>,
): TickedPress<Row> {
  // A ref, not state: the second press of a double click comes before the next render.
  const waiting = useRef<symbol | null>(null);
  const empty = selection.keys.length === 0;
  useEffect(() => {
    if (empty) waiting.current = null;
  }, [empty]);
  useEffect(
    () => () => {
      waiting.current = null;
    },
    [],
  );

  return (failedText, act) => {
    const { keys } = selection;
    if (waiting.current !== null || keys.length === 0) return;
    const mine = Symbol();
    waiting.current = mine;
    /** False when the press was dropped; else frees the bar for the next one. */
    const stillWanted = () => {
      if (waiting.current !== mine) return false;
      waiting.current = null;
      return true;
    };
    // Two handlers, not a `catch`: an error of `act` is not a failed read.
    void readRows(keys).then(
      (rows) => {
        if (stillWanted()) act(rows, keys);
      },
      (error: unknown) => {
        if (stillWanted()) toastIfNotKept(error, failedText);
      },
    );
  };
}

/**
 * True when every ticked Entry is gone, and then says so: a press is never silent.
 * Delete passes no skips, because a delete skips no changed Entry.
 */
export function allGone(
  rows: readonly unknown[],
  keys: readonly string[],
  skipped: readonly BulkWriteSkip[] = [{ reason: 'changed', count: keys.length }],
): boolean {
  if (rows.length > 0) return false;
  toast.warning(nothingChangedText(skipped));
  return true;
}
