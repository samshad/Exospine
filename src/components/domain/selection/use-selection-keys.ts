import { toggled } from '@/shared/lib/list-sets';
import {
  type Account,
  type Entry,
  type ListRow,
  type Selection,
  type SelectionBarState,
  addKeys,
  listRowKey,
  normaliseKeys,
  rangeKeys,
  selectionBarState,
} from '@/domain';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

interface SelectionKeysOptions {
  /** The keys belong to this scope: a new value reads as empty (the Book scope, the Goal). */
  resetKey: string;
  /** Reads every key Select all stands for, loaded or not. */
  readAllKeys: () => Promise<string[]>;
  /** Runs before Select all reads its keys, such as to settle a pending search. */
  beforeSelectAll?: (() => void) | undefined;
}

/**
 * The db-free multi-select state of an Entry list: toggle, shift range, Escape and Select all. The feature
 * passes the Select all reader; pair it with `useSelectionBar` for the bar's state.
 */
export function useSelectionKeys(
  rows: readonly ListRow[],
  options: SelectionKeysOptions,
): Omit<Selection, 'bar'> {
  const { resetKey, readAllKeys, beforeSelectAll } = options;
  // The keys belong to the scope they were picked under: another scope reads as empty.
  const [held, setHeld] = useState<{ resetKey: string; keys: string[] }>({ resetKey, keys: [] });
  // Drop keys from another scope, so switching back does not bring an old selection back.
  if (held.resetKey !== resetKey) setHeld({ resetKey, keys: [] });
  const setStored = useCallback(
    (keys: string[]) => {
      setHeld({ resetKey, keys });
    },
    [resetKey],
  );
  const anchor = useRef<string | null>(null);
  const run = useRef(0);

  const keys = useMemo(
    () => normaliseKeys(held.resetKey === resetKey ? held.keys : [], rows),
    [held, resetKey, rows],
  );
  const selected = useMemo(() => new Set(keys), [keys]);

  const clear = useCallback(() => {
    run.current += 1;
    anchor.current = null;
    setStored([]);
  }, [setStored]);

  const active = keys.length > 0;
  useEffect(() => {
    if (!active) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !event.defaultPrevented) clear();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
    };
  }, [active, clear]);

  const toggle = (row: ListRow, shift: boolean) => {
    const key = listRowKey(row);
    if (shift && anchor.current !== null) {
      setStored(addKeys(keys, rangeKeys(rows, anchor.current, key)));
    } else {
      setStored(toggled(keys, key));
    }
    anchor.current = key;
  };

  const selectAll = () => {
    beforeSelectAll?.();
    const mine = ++run.current;
    void readAllKeys().then((all) => {
      if (run.current === mine) setStored(all);
    });
  };

  return {
    keys,
    active,
    isSelected: (row) => selected.has(listRowKey(row)),
    toggle,
    selectAll,
    clear,
  };
}

/** The Selection bar's state, read from the held Entries (loaded in the list or not). */
export function useSelectionBar(
  keys: readonly string[],
  held: readonly { entry: Pick<Entry, 'id' | 'kind' | 'status' | 'accountId'> }[] | undefined,
  accounts: readonly Account[],
): SelectionBarState {
  return useMemo(() => selectionBarState(keys, held, accounts), [keys, held, accounts]);
}
