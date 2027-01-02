import { useState } from 'react';

/**
 * The text typed to search a list of check boxes. So that a row never leaves under the person's
 * hand, `stays` holds the picked ids and also those that were picked when the text last changed,
 * or toggled since (`keep`).
 */
export function useSearchText<Id>(picked: readonly Id[]) {
  const [typed, setTyped] = useState<{ text: string; kept: readonly Id[] }>({
    text: '',
    kept: [],
  });
  return {
    text: typed.text,
    setText: (text: string) => {
      setTyped({ text, kept: picked });
    },
    keep: (id: Id) => {
      setTyped((now) => ({ ...now, kept: [...now.kept, id] }));
    },
    stays: [...picked, ...typed.kept],
  };
}
