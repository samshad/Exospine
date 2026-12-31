import { type BulkWriteSkip, type Entry, nothingChangedText, selectionKeyOf } from '@/domain';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

/**
 * A press on a Selection bar button: `act` gets the rows of the keys ticked at the press, and how
 * many of those keys have no row left.
 */
export type TickedPress<Row> = (
  failedText: string,
  act: (rows: readonly Row[], gone: number) => void,
) => void;

/** A key is a row's Entry id, or its selection key. */
function goneCount(rows: readonly { readonly entry: Entry }[], keys: readonly string[]): number {
  const there = new Set<string>(rows.flatMap(({ entry }) => [entry.id, selectionKeyOf(entry)]));
  return keys.filter((key) => !there.has(key)).length;
}

/** The skips to tell, with the ticked Entries that are gone counted as `changed`, which comes last. */
export function withGone(
  skipped: readonly BulkWriteSkip[],
  gone: number,
): readonly BulkWriteSkip[] {
  if (gone === 0) return skipped;
  const changed = skipped.find((skip) => skip.reason === 'changed')?.count ?? 0;
  return [
    ...skipped.filter((skip) => skip.reason !== 'changed'),
    { reason: 'changed', count: changed + gone },
  ];
}

/**
 * The ticked rows are read again after each tick or write, so a press waits for them instead of
 * finding none. One instance per bar: while one press waits, another does nothing. A press is dropped
 * for good once the selection empties or the bar unmounts, so it never acts on what was let go.
 */
export function useTickedPress<Row extends { readonly entry: Entry }>(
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
        if (stillWanted()) act(rows, goneCount(rows, keys));
      },
      (error: unknown) => {
        if (stillWanted()) toastIfNotKept(error, failedText);
      },
    );
  };
}

/**
 * True when every ticked Entry is gone, and then says so: a press is never silent.
 * Delete and Copy pass no skips, because their words do not count an Entry that is gone.
 */
export function allGone(
  rows: readonly unknown[],
  gone: number,
  skipped: readonly BulkWriteSkip[] = withGone([], gone),
): boolean {
  if (rows.length > 0) return false;
  toast.warning(nothingChangedText(skipped));
  return true;
}
