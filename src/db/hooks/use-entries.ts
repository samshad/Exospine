import {
  type Entry,
  type EntryId,
  type LearnResult,
  type LoanWriteRequest,
  nextStamp,
  type UtcMillis,
} from '@/domain';
import {
  useMutation,
  type UseMutationResult,
  useQuery,
  useQueryClient,
  type UseQueryResult,
} from '@tanstack/react-query';

import type { DbError, Statement } from '../client/db-client';
import {
  getEntry,
  getTransferHalves,
  updateEntryEditorFieldsStatement,
} from '../repositories/entries-repository';
import type { EntryEditFields } from '../repositories/entry-columns';
import {
  insertEntryOnceStatement,
  insertNextOnceStatement,
  learnSavedTitleOnceStatement,
  settleSave,
  untilLanded,
  untilNewLanded,
} from '../repositories/repeat-statements';
import { planSaveTaxSettlement } from '../repositories/tax-settlement-repository';
import { updateSavedTitleStatement } from '../repositories/saved-titles-repository';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import { useDatabase } from './database-context';
import { LEDGER_REFRESH } from './ledger-refresh';
import { nextPress, noteOwnWrite } from './own-entry-writes';
import { queryKeys } from './query-keys';
import type { AttachmentChange } from './with-attachments';

export type SaveEntryInput = {
  readonly entry: Entry;
  /** A Saved Title this save teaches, written in the same batch; null when nothing is learned. */
  readonly learned: LearnResult | null;
  /** The next occurrence a Save makes, inserted in the same write; empty when none. */
  readonly next: readonly Entry[];
  /**
   * What the editor's sections ask of other rows (a Loan's waiting Installments follow the Entry).
   * Written in this save's one transaction; a refused request fails the whole save. Absent or
   * empty: nothing extra is read or written.
   */
  readonly writes?: readonly LoanWriteRequest[];
  /** Uploads to link and Attachments to remove, in the same write. Absent or empty: none. */
  readonly attachments?: AttachmentChange;
} & (
  | { readonly isNew: true }
  /** An edit writes only these fields; every other column stays as stored. */
  | {
      readonly isNew: false;
      readonly fields: EntryEditFields;
      /** The stamp of the row as the person saw it: one linked to a Loan that somebody else changed since is refused. */
      readonly seen?: UtcMillis;
    }
);

export function useEntry(id: EntryId | null): UseQueryResult<Entry | null> {
  const { client } = useDatabase();
  return useQuery({
    queryKey: id === null ? [...queryKeys.entries, null] : queryKeys.entry(id),
    queryFn: () => (id === null ? null : getEntry(client, id)),
    enabled: id !== null,
  });
}

/** The Entries of one Transfer, the out half first; off while `group` is null. */
export function useTransferHalves(group: string | null): UseQueryResult<Entry[]> {
  const { client } = useDatabase();
  return useQuery({
    queryKey:
      group === null ? [...queryKeys.entries, null, 'transfer'] : queryKeys.transferHalves(group),
    queryFn: () => (group === null ? [] : getTransferHalves(client, group)),
    enabled: group !== null,
  });
}

function learnedStatements(
  learned: LearnResult | null,
  now: UtcMillis,
  untilWritten: (statement: Statement) => Statement,
): Statement[] {
  if (learned === null) return [];
  return learned.action === 'create'
    ? [learnSavedTitleOnceStatement(learned.title, now)]
    : [untilWritten(updateSavedTitleStatement(learned.title, now))];
}

/**
 * Creates or edits an Entry through the Save Tracker, then refreshes the list and the single Entry.
 * One linked to a Loan is checked after the write (`saveLinkedEntry`).
 */
export function useSaveEntry(): UseMutationResult<void, DbError, SaveEntryInput> {
  const database = useDatabase();
  const { client, tracker } = database;
  const queryClient = useQueryClient();
  // Account balances, entry counts and Loan amounts are derived from Entries, so refresh them too.
  const refresh = (learned: LearnResult | null) =>
    Promise.all([
      ...LEDGER_REFRESH.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ...(learned === null
        ? []
        : [queryClient.invalidateQueries({ queryKey: queryKeys.savedTitles })]),
    ]);
  /** `attachedAt` gives the statements of the Attachments, which go last in the save's write. */
  const save = async (
    input: SaveEntryInput,
    press: number,
    attachedAt?: (now: UtcMillis) => readonly Statement[],
    checkedWith?: (didLand: () => Promise<boolean>) => void,
  ) => {
    const { writes = [] } = input;
    const settled = await settleSave(client, [input.entry], input.next);
    const [entry = input.entry] = settled.rows;
    const { next } = settled;
    // What tells that this save was written: its new Entry, else its next occurrence.
    const untilWritten = (statement: Statement) =>
      input.isNew ? untilNewLanded(statement, entry.id) : untilLanded(statement, next[0]);
    const learned = learnedStatements(input.learned, entry.updatedAt, untilWritten);
    const [request, ...others] = writes;
    if (request !== undefined) {
      // Loaded only when a section asks, so a plain Entry save keeps the Loan code out of the main chunk.
      const { saveLinkedEntry } = await import('./save-linked-entry');
      const edit = input.isNew ? null : { fields: input.fields, seen: input.seen, press };
      const attached = attachedAt?.(entry.updatedAt);
      const linked = { request, others, entry, next, learned, edit, attached, checkedWith };
      await saveLinkedEntry({ client, tracker }, linked, () => refresh(input.learned));
      return;
    }
    if (!input.isNew) {
      const base = input.seen ?? 0;
      const stamp = nextStamp(entry.updatedAt, base);
      noteOwnWrite(client, entry.id, { press, base, stamp });
    }
    // A tax payment is checked before it is written, and an edit of one writes its own fields only.
    const tax =
      entry.kind === 'tax-settlement'
        ? await planSaveTaxSettlement(client, entry, input.isNew)
        : null;
    // What tells whether this save was written before goes in after the updates.
    await saveThroughTracker(tracker, saveKeys.entry(entry.id), [
      ...learned,
      tax ??
        (input.isNew
          ? insertEntryOnceStatement(entry)
          : untilWritten(updateEntryEditorFieldsStatement(entry, input.fields))),
      ...next.map(insertNextOnceStatement),
      ...(attachedAt?.(entry.updatedAt) ?? []),
    ]);
  };
  return useMutation({
    mutationFn: async (input) => {
      // Taken at the press, ahead of any load.
      const press = nextPress();
      const { attachments } = input;
      if (!attachments?.add.length && !attachments?.remove.length) return save(input, press);
      // Loaded before anything is written or noted, and only for a save with Attachments.
      const { saveWithAttachments } = await import('./with-attachments');
      const on = { entryId: input.entry.id, isNew: input.isNew };
      return saveWithAttachments(database, attachments, on, (attachedAt, checkedWith) =>
        save(input, press, attachedAt, checkedWith),
      );
    },
    onSuccess: (_data, { learned }) => refresh(learned),
  });
}
