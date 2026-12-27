import { useCallback, useEffect, useRef, useState } from 'react';
import { NavigationType, useNavigationType } from 'react-router';

/** A page's session store, as `historySession` gives it. */
export interface SessionStore<T> {
  readonly read: (key: string | null) => T;
  readonly write: (key: string, value: T) => void;
}

interface Part<T> {
  readonly key: string | null;
  readonly value: T;
}

interface Held<T> extends Part<T> {
  /** What was held under the key before this one. */
  readonly from?: Part<T>;
}

/**
 * A report's session part, held under the page's history key (ADR 0018) so an editor opened over the
 * page and closed again leave it be. A fresh load (held under no key yet) and the page's own address
 * changes (they replace) carry it to the new key; Back and Forward read what that entry saved. It is
 * written only after a person's change, and never behind a dialog, where the page only reads. React may
 * draw the next key before it shows it, so a change made meanwhile starts from `from`, the shown page's part.
 */
export function useHeldSession<T>(store: SessionStore<T>, key: string | null, readOnly: boolean) {
  const navigation = useNavigationType();
  const [held, setHeld] = useState<Held<T>>(() => ({ key, value: store.read(key) }));
  let current = held;
  if (held.key !== key) {
    const carry = !readOnly && (held.key === null || navigation === NavigationType.Replace);
    const from = { key: held.key, value: held.value };
    current = { key, value: carry ? held.value : store.read(key), from };
    setHeld(current);
  }
  useEffect(() => {
    if (!readOnly && current.key !== null) store.write(current.key, current.value);
  }, [store, readOnly, current]);
  const shownKey = useRef(key);
  useEffect(() => {
    shownKey.current = key;
  }, [key]);
  const update = useCallback(
    (change: (before: T) => T) => {
      if (readOnly) return;
      // Read now, not in the updater: React runs that while it draws. A call from a page no longer
      // shown is late, and changes what is held now.
      const late = shownKey.current !== key;
      setHeld((before) => {
        const shown =
          !late && before.key !== key && before.from?.key === key ? before.from : before;
        return { ...shown, value: change(shown.value) };
      });
    },
    [readOnly, key],
  );
  return { value: current.value, update };
}
