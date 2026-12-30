import type { Entry } from '@/domain';
import { useMutation, type UseMutationResult, useQueryClient } from '@tanstack/react-query';

import type { DbError, ReadClient, Statement } from '../client/db-client';
import type { EntryEditFields } from '../repositories/entry-columns';
import {
  insertNextOnceStatement,
  settleSave,
  untilLanded,
} from '../repositories/repeat-statements';
import {
  convertToTransferStatements,
  createTransferStatements,
  insertSwitchedNextStatement,
  updateTransferStatements,
} from '../repositories/transfer-statements';
import { saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import { useDatabase } from './database-context';
import { LEDGER_REFRESH } from './ledger-refresh';
import { writeSwitch } from './write-switch';

export { isSwitchNotMade } from './write-switch';

/** One Transfer write: both new halves, both edited halves, or a Standard Entry turned into a Transfer. */
export type TransferWrite =
  | {
      readonly kind: 'create';
      readonly halves: readonly [Entry, Entry];
      /** The next occurrence's halves, inserted in the same write; empty when none. */
      readonly next: readonly Entry[];
    }
  | {
      readonly kind: 'edit';
      readonly halves: readonly [Entry, Entry];
      readonly next: readonly Entry[];
      /** The fields both halves write; every other column stays as stored. */
      readonly fields: EntryEditFields;
    }
  | {
      readonly kind: 'convert';
      readonly updated: Entry;
      readonly created: Entry;
      readonly next: readonly Entry[];
      readonly fields: EntryEditFields;
    };

function statementsOf(write: TransferWrite): Statement[] {
  switch (write.kind) {
    case 'create':
      return [
        ...createTransferStatements(write.halves),
        ...write.next.map(insertNextOnceStatement),
      ];
    case 'edit':
      return [
        ...updateTransferStatements(write.halves, write.fields).map((statement) =>
          untilLanded(statement, write.next[0]),
        ),
        ...write.next.map(insertNextOnceStatement),
      ];
    case 'convert':
      return [
        ...convertToTransferStatements(write.updated, write.created, write.fields),
        ...write.next.map((half) => insertSwitchedNextStatement(half, write.updated)),
      ];
  }
}

/** The write with its rows and next halves fitted to what is stored under the next ids. */
async function settled(client: ReadClient, write: TransferWrite): Promise<TransferWrite> {
  const given: readonly [Entry, Entry] =
    write.kind === 'convert' ? [write.updated, write.created] : write.halves;
  const { rows, next } = await settleSave(client, given, write.next);
  const [first = given[0], second = given[1]] = rows;
  return write.kind === 'convert'
    ? { ...write, updated: first, created: second, next }
    : { ...write, halves: [first, second], next };
}

const groupOf = (write: TransferWrite): string => {
  const first = write.kind === 'convert' ? write.updated : write.halves[0];
  return first.transferGroup ?? first.id;
};

/**
 * Writes both halves of a Transfer in a single batch, then refreshes lists and balances. A switch
 * that wrote nothing is rejected, see `writeSwitch`.
 */
export function useSaveTransfer(): UseMutationResult<void, DbError, TransferWrite> {
  const database = useDatabase();
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all(LEDGER_REFRESH.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  return useMutation({
    mutationFn: async (given: TransferWrite) => {
      const write = await settled(database.client, given);
      const key = saveKeys.transfer(groupOf(write));
      if (write.kind !== 'convert') {
        await saveThroughTracker(database.tracker, key, statementsOf(write));
        return;
      }
      await writeSwitch(database, key, statementsOf(write), write.created.id, refresh);
    },
    onSuccess: refresh,
  });
}
