import { createHeldSaves } from '@/shared/hooks/use-held-saves';
import type { OpenedRowHold } from '@/shared/hooks/use-waiting-session';

/**
 * Accounts, Budgets and Goals whose Save from their form is not surely settled (#700), by row id;
 * ids are unique over the three tables. A form of the same row opened meanwhile waits for it: its
 * Save would replace the kept one, and put the old values back. The save is settled only once the
 * check after it is too. A Delete is held as well: an edit saved after it changes no row, and would
 * still say "Saved.". A Save of a new row is not: its form cannot be opened before it is stored, and
 * when only the answer was lost the retried insert of an Account or a Budget never lands, so the
 * hold would last until a reload. That of a Goal does land.
 * Lifetime: from the press until the write settles; module-level so it outlives the form.
 */
export const heldRows = createHeldSaves<string>();

interface Row {
  readonly id: string;
}

/**
 * What the form of the stored row `id` gives `useWaitingSession`: `refetch` reads the row, or the
 * list it is in, again. A new form has no `id`, so it is never held.
 */
export function openedRow(
  id: string | undefined,
  refetch: () => Promise<{
    readonly data: readonly Row[] | Row | null | undefined;
    readonly isSuccess: boolean;
    readonly isFetching: boolean;
  }>,
): OpenedRowHold {
  return {
    held: heldRows,
    ids: id === undefined ? [] : [id],
    readAgain: async () => {
      const { data, isSuccess, isFetching } = await refetch();
      const row = [data ?? []].flat().find((read) => read.id === id);
      return { data: row ?? null, isSuccess, isFetching };
    },
  };
}
