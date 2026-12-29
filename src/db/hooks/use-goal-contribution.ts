import {
  type Entry,
  type GoalId,
  goalStopDropped,
  type ResolutionPlan,
  stopAtGoal,
} from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { insertNextOnceStatement, settleSave } from '../repositories/repeat-statements';
import { createTransferStatements } from '../repositories/transfer-statements';
import { saveKeys } from '../save/save-keys';
import { goalReachedCheck } from './goal-reached-check';
import { LEDGER_REFRESH } from './ledger-refresh';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

export interface SaveGoalContributionInput {
  readonly goalId: GoalId;
  /** One Entry, or both Transfer halves (From first), already built by `finishScheduledSave`. */
  readonly rows: readonly Entry[];
  /** The next occurrence's rows when the first is already due; empty otherwise. */
  readonly next: readonly Entry[];
}

/** Whether the first payment(s) reached the Goal, so the series wrote no next occurrence (text 25). */
export interface SaveGoalContributionResult {
  readonly goalStopped: boolean;
}

/**
 * Writes one Recurring contribution series in a single batch: a Repeating scheduled Entry, or a
 * Transfer, with `goal_id` set on every row written. Goes through the existing Entry and Transfer
 * statements. The Goal-reached stop is the one C7 uses: when the posted first payment reaches the
 * Goal of a series with no end date, no next occurrence is written. A first payment saved as paid
 * in a filed period asks before it saves (ADR 0046).
 */
export function useSaveGoalContribution(): UseMutationResult<
  SaveGoalContributionResult,
  DbError,
  SaveGoalContributionInput
> {
  return useReadThenWrite(
    async (client, { goalId, rows, next }: SaveGoalContributionInput) => {
      const linked = (entry: Entry): Entry => ({ ...entry, goalId });
      // Fitted first, so a next row that is left out never counts as a stop by the Goal.
      const fitted = await settleSave(client, rows.map(linked), next.map(linked));
      const given: ResolutionPlan = { before: [], ...fitted };
      const stopped = stopAtGoal(given, await goalReachedCheck(client, [goalId]));
      const [first, second] = stopped.rows;
      const own =
        first !== undefined && second !== undefined
          ? createTransferStatements([first, second])
          : first === undefined
            ? []
            : [createEntryStatement(first)];
      const written = [...stopped.rows, ...stopped.next];
      return {
        key: saveKeys.goalContribution(goalId),
        statements: [...own, ...stopped.next.map(insertNextOnceStatement)],
        result: { goalStopped: goalStopDropped(given, stopped) },
        filed: { verb: 'save' as const, before: [], after: written, total: stopped.rows.length },
      };
    },
    [...LEDGER_REFRESH, queryKeys.goals],
  );
}
