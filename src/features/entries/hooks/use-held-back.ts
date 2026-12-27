import { heldBack } from '@/components/domain/held-entries';
import { useSaveState } from '@/db';
import type { Entry } from '@/domain';

/** `heldBack` for the ticked rows of a bulk action; ask it at the press. */
export function useHeldBack() {
  const save = useSaveState();
  return (from: readonly { readonly entry: Entry }[]) =>
    heldBack(
      from.map((row) => row.entry),
      save,
    );
}
