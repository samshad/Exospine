import {
  type EntryId,
  type Book,
  type Category,
  type FiledVerb,
  type GuardedEntry,
  utcMillis,
  type UtcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import {
  type QueryKey,
  useMutation,
  type UseMutationResult,
  useQueryClient,
} from '@tanstack/react-query';

import type { DbError, Statement } from '../client/db-client';
import type { SaveKey } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import { useDatabase } from './database-context';

/** What one user action saves: one key, one statement list, and the result handed back. */
export interface PlannedWrite<Output> {
  key: SaveKey;
  statements: Statement[];
  result: Output;
  /**
   * The Entries the write changes, for the filed-return question (`useReadThenWrite` only). Leave
   * it out for a write that never asks, such as an Undo.
   */
  filed?: {
    verb: FiledVerb;
    before: readonly GuardedEntry[];
    after: readonly GuardedEntry[];
    /** How many Entries the write is about, covered or not. */
    total: number;
    /** Those the write itself adds to the stored ones (a CSV file). */
    books?: readonly Book[];
    categories?: readonly Category[];
    /** The financed starts of each side (ADR 0056). */
    financed?: { before: ReadonlySet<EntryId>; after: ReadonlySet<EntryId> };
  };
}

/**
 * A write planned where nothing asks about filed returns (`usePlannedWrite`, `useGuardedDelete`):
 * a `filed` part there would be dropped in silence, so it does not compile.
 */
export type UnaskedWrite<Output> = Omit<PlannedWrite<Output>, 'filed'> & { filed?: never };

/** A write that hands nothing back to the screen: one key and its statements. */
export function voidWrite(key: SaveKey, statements: Statement[]): UnaskedWrite<void> {
  return { key, statements, result: undefined };
}

/** Already deleted (another tab): nothing to write, nothing to Undo. */
export interface GoneResult {
  readonly kind: 'gone';
}

/** The write of a delete that found its row already gone: no statements, `gone`. */
export function goneWrite(key: SaveKey): UnaskedWrite<GoneResult> {
  return { key, statements: [], result: { kind: 'gone' } };
}

/**
 * One mutation per user action: one Save Tracker call, then refresh each listed query. A plan
 * answers a Promise only when its statements are loaded on demand.
 */
export function usePlannedWrite<Input, Output = void>(
  plan: (input: Input, now: UtcMillis) => UnaskedWrite<Output> | Promise<UnaskedWrite<Output>>,
  invalidate: readonly QueryKey[],
): UseMutationResult<Output, DbError, Input> {
  const { tracker } = useDatabase();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: Input) => {
      const planned = plan(input, utcMillis(deviceNow()));
      // Awaited only when it is a Promise: a plan that answers directly reaches the Tracker at once.
      const { key, statements, result } = planned instanceof Promise ? await planned : planned;
      await saveThroughTracker(tracker, key, statements);
      return result;
    },
    onSuccess: () =>
      Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey }))),
  });
}

/** One full-state save of a row (a Budget, a Goal): later saves of the same row replace an unsaved earlier one. */
export function useRowSave<Row>(
  keyOf: (row: Row) => SaveKey,
  statement: (row: Row, now: UtcMillis) => Statement,
  invalidate: readonly QueryKey[],
): UseMutationResult<void, DbError, Row> {
  return usePlannedWrite(
    (row: Row, now) => voidWrite(keyOf(row), [statement(row, now)]),
    invalidate,
  );
}

/** Archive and unarchive are not full state: each action has its own key, so they stay in order. */
export function useRowAction<Id>(
  keyOf: (actionId: string) => SaveKey,
  statement: (id: Id, now: UtcMillis) => Statement,
  invalidate: readonly QueryKey[],
): UseMutationResult<void, DbError, Id> {
  return usePlannedWrite(
    (id: Id, now) => voidWrite(keyOf(newId()), [statement(id, now)]),
    invalidate,
  );
}

/** A drag to a new order: one key and one statement list for the whole move. */
export function useRowReorder<Input>(
  key: SaveKey,
  statements: (input: Input, now: UtcMillis) => Statement[],
  invalidate: readonly QueryKey[],
): UseMutationResult<void, DbError, Input> {
  return usePlannedWrite((input: Input, now) => voidWrite(key, statements(input, now)), invalidate);
}

/** A drag's result: the rows as listed and the ids in their new order. */
export interface ReorderRowsInput<Row, Id> {
  current: readonly Row[];
  orderedIds: readonly Id[];
}

/** The five writes every ordered, archivable list row (Budget, Goal) has, from its statements and keys. */
export function rowWriteHooks<Row extends { id: string }, Id extends string>(spec: {
  keys: {
    row: (id: Id) => SaveKey;
    action: (actionId: string) => SaveKey;
    order: SaveKey;
  };
  statements: {
    create: (row: Row, now: UtcMillis) => Statement;
    update: (row: Row, now: UtcMillis) => Statement;
    archive: (id: Id, now: UtcMillis) => Statement;
    unarchive: (id: Id, now: UtcMillis) => Statement;
    reorder: (current: readonly Row[], orderedIds: readonly Id[], now: UtcMillis) => Statement[];
  };
  invalidate: readonly QueryKey[];
}) {
  const { keys, statements, invalidate } = spec;
  const rowKey = (row: Row) => keys.row(row.id as Id);
  return {
    useCreate: () => useRowSave(rowKey, statements.create, invalidate),
    useUpdate: () => useRowSave(rowKey, statements.update, invalidate),
    useArchive: () => useRowAction<Id>(keys.action, statements.archive, invalidate),
    useUnarchive: () => useRowAction<Id>(keys.action, statements.unarchive, invalidate),
    useReorder: () =>
      useRowReorder(
        keys.order,
        (input: ReorderRowsInput<Row, Id>, now) =>
          statements.reorder(input.current, input.orderedIds, now),
        invalidate,
      ),
  };
}
