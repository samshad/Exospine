import { heldEntries } from '@/components/domain/held-entries';
import { useEntry } from '@/db';
import type { Entry, EntryId } from '@/domain';
import { useHoldsAny } from '@/shared/hooks/use-held-saves';
import { useState } from 'react';

/** What the read of the opened Entry gave: null data of a read that went well means it is gone. */
export type OpenedRead = Pick<ReturnType<typeof useEntry>, 'data' | 'isSuccess' | 'isFetching'>;

/** The stored Entries an editor opened on, and how it reads them again. */
export interface OpenedEntries {
  readonly ids: readonly EntryId[];
  readonly readAgain: () => Promise<OpenedRead>;
}

/**
 * The Entry an editor opened on. Once a write of it was held, the row that was read stays when it is
 * gone: paying an Installment takes its row away before the editor has closed. Only while the editor
 * is off: once it is on, `EntryEditor` shows that the Entry could not be opened.
 */
export function useOpenedEntry(id: EntryId | null) {
  const query = useEntry(id);
  const held = useHoldsAny(heldEntries, id === null ? [] : [id]);
  const [wasHeld, setWasHeld] = useState(held);
  if (held && !wasHeld) setWasHeld(true);
  const data = query.data ?? null;
  const [read, setRead] = useState(data);
  if (data !== null && data !== read) setRead(data);
  return { query, loaded: data === null && wasHeld && read?.id === id ? read : data };
}

/**
 * The stored row a Transfer editor opened on; `readHalves` reads the two halves again. `failed`: the
 * row could not be read, so what the form shows of it may be old.
 */
export function useOpenedRow(
  row: Entry | undefined,
  readHalves: () => Promise<unknown>,
): OpenedEntries & { readonly failed: boolean } {
  const { refetch, isError } = useEntry(row?.id ?? null);
  return {
    ids: row === undefined ? [] : [row.id],
    readAgain: async () => {
      const [read] = await Promise.all([refetch(), readHalves()]);
      return read;
    },
    failed: isError,
  };
}
