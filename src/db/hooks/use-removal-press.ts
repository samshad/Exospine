import type { UtcMillis } from '@/domain';
import { newId } from '@/shared/lib/new-id';
import type { UseMutationResult } from '@tanstack/react-query';
import { useRef } from 'react';

import type { DbError, ReadClient, Statement } from '../client/db-client';
import { holds } from '../repositories/loan-guards';
import { type LoanRepairRefusal, repairInBin } from '../repositories/loan-repair-repository';
import type { SqlFragment } from '../repositories/sql-fragment';
import type { SaveKey } from '../save/save-keys';
import { BIN_REFRESH } from './bin-refresh';
import type { PlannedWrite } from './planned-write';
import { useReadThenWrite } from './read-then-write';

/** `written`, with what the screen needs of it (`Facts`), or why nothing was written. */
export type RemovalResult<Facts> =
  | ({
      readonly kind: 'written';
      /** Only while this very press is being checked. */
      readonly landed?: SqlFragment | undefined;
    } & Facts)
  | { readonly kind: LoanRepairRefusal };

/** What became of a press the Save Tracker kept. `unchecked`: the check of it has failed three times. */
export type LateRemoval<Facts> = RemovalResult<Facts> | { readonly kind: 'unchecked' };

type RemovalPlan<Facts> =
  | {
      readonly kind: 'write';
      readonly statements: readonly Statement[];
      /** Holds for good once the batch was written. */
      readonly landed: SqlFragment;
      readonly facts: Facts;
    }
  | { readonly kind: LoanRepairRefusal };

/** One kind of removal; a constant outside the component. */
export interface Removal<Input, Facts> {
  readonly keyOf: (input: Input) => SaveKey;
  /** The person saw the same rows, so it is the same press again. */
  readonly isSame: (a: Input, b: Input) => boolean;
  readonly plan: (
    client: ReadClient,
    input: Input,
    groupId: string,
    now: UtcMillis,
  ) => Promise<RemovalPlan<Facts>>;
}

/** One press and its later tries: what the person saw, its group, time and facts stay together. */
interface RemovalTry<Input, Facts> {
  readonly input: Input;
  readonly groupId: string;
  readonly now: UtcMillis;
  facts: Facts | null;
}

/** Plans a try; one that is in Recently Deleted already was written, so it writes nothing. */
async function planTry<Input, Facts>(
  client: ReadClient,
  { keyOf, plan }: Removal<Input, Facts>,
  tried: RemovalTry<Input, Facts>,
): Promise<PlannedWrite<RemovalResult<Facts>>> {
  const { input, groupId, now } = tried;
  const key = keyOf(input);
  if (tried.facts !== null && (await repairInBin(client, groupId))) {
    return { key, statements: [], result: { kind: 'written', ...tried.facts } };
  }
  const planned = await plan(client, input, groupId, now);
  if (planned.kind !== 'write') return { key, statements: [], result: planned };
  const { statements, landed, facts } = planned;
  tried.facts = facts;
  return { key, statements: [...statements], result: { kind: 'written', landed, ...facts } };
}

/**
 * A press that moves the rows the person saw to Recently Deleted as one group. A press on the same
 * rows is the same press again, so it can be written once only. When something changed before it was
 * written, nothing is, and it is never planned again: the person agreed to these rows. `onLate`
 * hears what became of one the Save Tracker kept.
 */
export function useRemovalPress<Input, Facts extends object>(
  removal: Removal<Input, Facts>,
  onLate?: (result: LateRemoval<Facts>) => void,
): UseMutationResult<RemovalResult<Facts>, DbError, Input> {
  const last = useRef<RemovalTry<Input, Facts> | null>(null);
  return useReadThenWrite<Input, RemovalResult<Facts>>(
    (client, input, now) => {
      if (last.current === null || !removal.isSame(last.current.input, input)) {
        last.current = { input, groupId: newId(), now, facts: null };
      }
      return planTry(client, removal, last.current);
    },
    BIN_REFRESH,
    async (client, _input, result, { again, notWritten }) => {
      if (result.kind !== 'written' || result.landed === undefined) return result;
      const { landed } = result;
      if (await again(() => holds(client, landed))) return { ...result, landed: undefined };
      notWritten();
      return { kind: 'changed' };
    },
    // Always given: a kept press that was held back must count as not saved even when nobody listens.
    (result) => onLate?.(result),
    () => onLate?.({ kind: 'unchecked' }),
  );
}
