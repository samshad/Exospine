import { binItemId, type RecentlyDeletedItem, utcMillis, type UtcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import {
  type QueryKey,
  useMutation,
  type UseMutationResult,
  useQueryClient,
} from '@tanstack/react-query';

import type { DbError, ReadClient, Statement } from '../client/db-client';
import { heldBack, neverDeleted } from '../repositories/guarded-delete-statements';
import { getUndoItem } from '../repositories/recently-deleted-restore';
import type { AfterStep } from '../save/after-steps';
import { type SaveKey, saveKeys } from '../save/save-keys';
import { saveThroughTracker } from '../save/save-write';
import type { Database } from '../startup/start-database';
import { askFiledReturn } from './ask-filed-return';
import { useDatabase } from './database-context';
import { deleteAgainWhenHeld, notDeleted } from './delete-again-when-held';
import { useFiledQuestion } from './filed-question-port';
import {
  goneWrite,
  type GoneResult,
  type PlannedWrite,
  type UnaskedWrite,
  voidWrite,
} from './planned-write';
import { type ReadAgain, readThreeTimes, readUntilAnswered } from './read-again';

/** What `afterWrite` may use besides the client. */
export interface AfterWriteTools<Output> {
  /** Saves another plan the same way, without the filed-return question. */
  readonly write: (planned: PlannedWrite<Output>) => Promise<Output>;
  /** Tries a failed read again, alone: repeating the whole step could write twice. */
  readonly again: ReadAgain;
  /** The change is known not to be written: it counts as unsaved until it is written again or told. */
  readonly notWritten: () => void;
  /** True once `onUnchecked` was told: the person may have done it again, so write nothing more. */
  readonly saidUnchecked: () => boolean;
  /** How many plans this change has sent so far, the first one counted. */
  readonly plans: () => number;
}

/** The same tools, and whether the press is still waited on. */
interface PressTools<Output> extends AfterWriteTools<Output> {
  /** The Save Tracker kept the change, so the press has ended: `onLate` hears a result, but never a thrown error. */
  readonly late: boolean;
}

/** What follows a plan; `useReadThenWrite` tells of each. */
export interface CheckSteps<Input, Output> {
  readonly refresh: () => Promise<unknown>;
  readonly afterWrite:
    | ((
        client: ReadClient,
        input: Input,
        result: Output,
        tools: PressTools<Output>,
      ) => Promise<Output>)
    | undefined;
  readonly onLate: ((result: Output, saidUnchecked: boolean, input: Input) => void) | undefined;
  readonly onUnchecked: (() => void) | undefined;
}

/** Writes a plan, then checks it: what `useReadThenWrite` does after its plan, also without a hook. */
export function writeThenCheck<Input, Output>(
  { client, tracker }: Pick<Database, 'client' | 'tracker'>,
  input: Input,
  planned: PlannedWrite<Output>,
  { refresh, afterWrite, onLate, onUnchecked }: CheckSteps<Input, Output>,
): Promise<Output> {
  let told = false;
  let plans = 0;
  const tellOnce = () => {
    if (told) return;
    told = true;
    void refresh();
    onUnchecked?.();
  };
  const write = async (
    { key, statements, result }: PlannedWrite<Output>,
    step: AfterStep,
    again: ReadAgain,
    isLate: boolean,
  ): Promise<Output> => {
    if (statements.length === 0) return result;
    plans += 1;
    const final = (now: AfterStep, how: ReadAgain, late: boolean) =>
      afterWrite
        ? afterWrite(client, input, result, {
            late,
            write: (next) => write(next, now, how, late),
            again: how,
            notWritten: now.notWritten,
            saidUnchecked: () => told,
            plans: () => plans,
          })
        : Promise.resolve(result);
    const whenKept =
      onLate &&
      (async (now: AfterStep) => {
        const landed = await final(now, readUntilAnswered(now, tellOnce), true);
        // Not waited for: a handover must not wait for the lists.
        void refresh();
        onLate(landed, told, input);
      });
    await saveThroughTracker(tracker, key, statements, whenKept, step);
    return final(step, again, isLate);
  };
  return tracker.after((step) => write(planned, step, readThreeTimes(step), false));
}

/**
 * Like `usePlannedWrite`, but the plan reads first (the bin, the live parents). Nothing is
 * written when the plan has no statements, for example when the item is already gone.
 * `afterWrite`, when given, runs only after statements were written and gives the final result
 * (for example a create the SQL guard held back). A plan with a `filed` part asks first about any filed return
 * it would change (`askFiledReturn`). `onLate` hears the final result of a change the Save Tracker
 * kept, once it was saved after all, and whether `onUnchecked` was told before; the kept error was thrown by then. A check that keeps failing
 * throws `UncheckedSaveError`, or after a kept change tells `onUnchecked` once and goes on; the lists are read again then too, so the person can look.
 * `writeWith` is given by a caller that waits for a kept change itself (`writeUntilChecked`).
 */
export function useReadThenWrite<Input, Output>(
  plan: (client: ReadClient, input: Input, now: UtcMillis) => Promise<PlannedWrite<Output>>,
  invalidate: readonly QueryKey[],
  afterWrite?: (
    client: ReadClient,
    input: Input,
    result: Output,
    tools: PressTools<Output>,
  ) => Promise<Output>,
  onLate?: (result: Output, saidUnchecked: boolean, input: Input) => void,
  onUnchecked?: () => void,
  writeWith: typeof writeThenCheck<Input, Output> = writeThenCheck,
): UseMutationResult<Output, DbError, Input> {
  const { client, tracker } = useDatabase();
  const queryClient = useQueryClient();
  const ask = useFiledQuestion();
  const refresh = () =>
    Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  return useMutation({
    mutationFn: async (input: Input) => {
      // Before any `await`: a button that saves is disabled by the next redraw, and drops it.
      const focused = document.activeElement;
      const planned = await askFiledReturn(
        client,
        ask,
        () => plan(client, input, utcMillis(deviceNow())),
        focused === document.body ? null : focused,
      );
      const steps = { refresh, afterWrite, onLate, onUnchecked };
      return writeWith({ client, tracker }, input, planned, steps);
    },
    onSuccess: refresh,
    onError: (error) => {
      if (error instanceof UncheckedSaveError) void refresh();
    },
  });
}

/**
 * A delete whose statements are guarded in SQL (`guardedBundleStatements`). When `heldBack`
 * says the guard held the write back (something started using the row after the read), it plans
 * once more from fresh reads: that plan refuses with the new usage, or deletes. Still held back
 * twice, it fails as not saved. `keepsEdits`: the plan's guard holds the delete back when the row
 * was edited after the read too, so a delete the Save Tracker kept is planned once more as well.
 */
export function useGuardedDelete<Input, Output>(
  plan: (client: ReadClient, input: Input, now: UtcMillis) => Promise<UnaskedWrite<Output>>,
  heldBack: (client: ReadClient, input: Input, result: Output) => Promise<boolean>,
  invalidate: readonly QueryKey[],
  keepsEdits = false,
): UseMutationResult<Output, DbError, Input> {
  const { client, tracker } = useDatabase();
  const queryClient = useQueryClient();
  const refresh = () =>
    Promise.all(invalidate.map((queryKey) => queryClient.invalidateQueries({ queryKey })));
  return useMutation({
    mutationFn: async (input: Input) => {
      if (keepsEdits) {
        return deleteAgainWhenHeld(
          tracker,
          () => plan(client, input, utcMillis(deviceNow())),
          (result) => heldBack(client, input, result),
          refresh,
        );
      }
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const { key, statements, result } = await plan(client, input, utcMillis(deviceNow()));
        if (statements.length === 0) return result;
        await saveThroughTracker(tracker, key, statements);
        if (!(await heldBack(client, input, result))) return result;
      }
      throw notDeleted();
    },
    onSuccess: refresh,
  });
}

/** The Undo of one delete: reads its Recently Deleted item (throws when it is gone or cannot come back), then writes the plan. */
export function useUndoDelete<Input extends { readonly itemId: string }>(
  plan: (item: RecentlyDeletedItem, input: Input, now: UtcMillis) => PlannedWrite<void>,
  invalidate: readonly QueryKey[],
): UseMutationResult<void, DbError, Input> {
  return useReadThenWrite(
    async (client, input: Input, now) => plan(await getUndoItem(client, input.itemId), input, now),
    invalidate,
  );
}

/** A delete that found its row already gone (nothing written), or the bin item to Undo. */
export type RowDeleteResult = { kind: 'deleted'; itemId: string } | GoneResult;

/**
 * Deletes one row (a Budget, a Goal) with what hangs off it: `statements` reads and returns the
 * guarded delete for the bin group `groupId`, or null when the row is already gone. A held-back
 * write plans once more, as `useGuardedDelete` does, which also tells what `keepsEdits` is.
 */
export function useRowDelete<Id extends string, Field extends string>(
  table: Parameters<typeof heldBack>[1],
  idField: Field,
  keyOf: (id: Id) => SaveKey,
  statements: (
    client: ReadClient,
    id: Id,
    now: UtcMillis,
    groupId: string,
  ) => Promise<Statement[] | null>,
  invalidate: readonly QueryKey[],
  keepsEdits = false,
): UseMutationResult<RowDeleteResult, DbError, Record<Field, Id>> {
  const isHeldBack = keepsEdits ? neverDeleted : heldBack;
  return useGuardedDelete<Record<Field, Id>, RowDeleteResult>(
    async (client, input, now) => {
      const id = input[idField];
      const groupId = newId();
      const planned = await statements(client, id, now, groupId);
      if (planned === null) return goneWrite(keyOf(id));
      return {
        key: keyOf(id),
        statements: planned,
        result: { kind: 'deleted', itemId: binItemId(groupId, id) },
      };
    },
    (client, input, result) =>
      result.kind === 'deleted'
        ? isHeldBack(client, table, input[idField], result.itemId)
        : Promise.resolve(false),
    invalidate,
    keepsEdits,
  );
}

/** Undoes a row delete while its Recently Deleted item is present. */
export function useUndoRowDelete(
  statements: (item: RecentlyDeletedItem, now: UtcMillis) => Statement[],
  invalidate: readonly QueryKey[],
): UseMutationResult<void, DbError, { readonly itemId: string }> {
  return useUndoDelete(
    (item, _input: { readonly itemId: string }, now) =>
      voidWrite(saveKeys.recentlyDeletedGroup(item.groupId), statements(item, now)),
    invalidate,
  );
}
