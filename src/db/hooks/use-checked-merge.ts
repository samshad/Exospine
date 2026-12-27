import { err, ok, type Result, utcMillis, type UtcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import type { QueryKey, UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient, Statement } from '../client/db-client';
import { StorageError } from '../client/storage-error';
import { mergeLanded, mergeStamp, type MergeTable } from '../repositories/merge-guard';
import { NOT_SAVED_TEXT, type SaveKey } from '../save/save-keys';
import { planAgain } from './plan-again';
import type { PlannedWrite } from './planned-write';
import { useReadThenWrite } from './read-then-write';

export type MergeResult<Refusal> =
  | { readonly kind: 'refused'; readonly refusal: Refusal }
  | { readonly kind: 'merged' }
  /** Not done, and nothing thrown: a kept merge is heard by nobody, or there was nothing to write. */
  | { readonly kind: 'failed'; readonly error: StorageError };

/** What a kept merge has to tell, when it did not simply land. `error`: it failed, or its check did. */
export type LateMerge<Input, Refusal> =
  | { readonly kind: 'refused'; readonly refusal: Refusal; readonly input: Input }
  | { readonly kind: 'error'; readonly error: Error };

/** What travels with a planned merge inside the hook: the stamp its marker gets, for the check. */
interface Carried {
  readonly stamp?: number | null;
}

export interface CheckedMerge<Input, Refusal> {
  readonly table: MergeTable;
  readonly sourceId: (input: Input) => string;
  readonly key: (input: Input) => SaveKey;
  readonly invalidate: readonly QueryKey[];
  /** Reads, checks and builds the batch (`mergeOnce`); an empty batch is a merge that can't be done. */
  readonly statements: (
    client: ReadClient,
    input: Input,
    now: UtcMillis,
  ) => Promise<Result<readonly Statement[], Refusal>>;
}

const notSaved = () => new StorageError(new Error(NOT_SAVED_TEXT));

/**
 * A merge: re-reads and re-checks, then writes in one batch. A refusal writes nothing and names
 * the reason. The batch is held back when something changed after the read; it is then planned
 * again, `MAX_PLANS` times at most. `onLate` hears of a kept merge that was not done, or could not
 * be checked.
 */
export function useCheckedMerge<Input, Refusal>(
  { table, sourceId, key, invalidate, statements }: CheckedMerge<Input, Refusal>,
  onLate?: (late: LateMerge<Input, Refusal>) => void,
): UseMutationResult<MergeResult<Refusal>, DbError, Input> {
  type Output = MergeResult<Refusal> & Carried;
  const plan = async (
    client: ReadClient,
    input: Input,
    now: UtcMillis,
  ): Promise<PlannedWrite<Output>> => {
    const built = await statements(client, input, now);
    const planned: Result<readonly Statement[], Output> = !built.ok
      ? err({ kind: 'refused', refusal: built.error })
      : built.value.length === 0
        ? err({ kind: 'failed', error: notSaved() })
        : ok(built.value);
    if (!planned.ok) return { key: key(input), statements: [], result: planned.error };
    const stamp = await mergeStamp(client, table, sourceId(input), now);
    return { key: key(input), statements: [...planned.value], result: { kind: 'merged', stamp } };
  };
  return useReadThenWrite<Input, Output>(
    plan,
    invalidate,
    async (client, input, result, tools) => {
      if (result.kind !== 'merged') return result;
      const { stamp = null } = result;
      const landed = () => mergeLanded(client, table, sourceId(input), stamp);
      if (await tools.again(landed)) return { kind: 'merged' };
      const next = await planAgain(tools, () => plan(client, input, utcMillis(deviceNow())));
      if (next !== null) return tools.write(next);
      const error = notSaved();
      if (tools.late) return { kind: 'failed', error };
      throw error;
    },
    // Always given: a kept merge that was held back must be planned again even when nobody listens.
    (result, _saidUnchecked, input) => {
      if (result.kind === 'refused') onLate?.({ ...result, input });
      if (result.kind === 'failed') onLate?.({ kind: 'error', error: result.error });
    },
    () => onLate?.({ kind: 'error', error: new UncheckedSaveError(undefined) }),
  );
}
