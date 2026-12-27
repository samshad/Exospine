import { buildDeleteBundle, type DeleteTarget, type Entry, type UtcMillis } from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { planTrimStatements } from '../repositories/loan-plan-trim';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { type SaveKey, saveKeys } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import { useTrimRecords } from './plan-trim-records';
import { type DeleteInTurn, earlierTrimEnded, useTrimTurn } from './plan-trim-turns';
import { type UnaskedWrite, usePlannedWrite } from './planned-write';
import { useReadThenWrite } from './read-then-write';

export interface DeleteEntryInput {
  entry: Entry;
  /** The Category name for the bin title; null shows `No category`. */
  categoryName: string | null;
}

export interface DeleteTransferInput {
  /** Both halves, From first, read with `getTransferHalves`; one half when the other is missing. */
  halves: readonly [Entry] | readonly [Entry, Entry];
  fromName: string;
  toName: string;
}

function planDelete(key: SaveKey, target: DeleteTarget, now: UtcMillis): UnaskedWrite<string> {
  const groupId = newId();
  const bundle = buildDeleteBundle([target], now, groupId);
  return { key, statements: deleteBundleStatements(bundle), result: groupId };
}

/**
 * Moves one Entry to Recently Deleted; resolves to the group id for Undo. A lend or borrow more
 * row takes its part of the payment plan along.
 */
export function useDeleteEntry(): DeleteInTurn<string, DeleteEntryInput> {
  const records = useTrimRecords();
  const remove = useReadThenWrite(async (client, input: DeleteEntryInput, now) => {
    const { entry, categoryName } = input;
    await earlierTrimEnded(input);
    const write = planDelete(saveKeys.entry(entry.id), { type: 'entry', entry, categoryName }, now);
    const { statements, trims } = await planTrimStatements(client, [entry], write.result, now);
    if (trims.length > 0) records.set(write.result, trims);
    return { ...write, statements: [...write.statements, ...statements] };
  }, BIN_REFRESH);
  return useTrimTurn(remove, ({ entry }) => [entry]);
}

/** Moves a Transfer, both halves as one item, to Recently Deleted; resolves to the group id. */
export function useDeleteTransfer(): UseMutationResult<string, DbError, DeleteTransferInput> {
  return usePlannedWrite(({ halves, fromName, toName }, now) => {
    const [first] = halves;
    return planDelete(
      saveKeys.transfer(first.transferGroup ?? first.id),
      { type: 'transfer', halves, fromName, toName },
      now,
    );
  }, BIN_REFRESH);
}

export { type LateUndoGroup, useUndoGroup } from './use-undo-group';
