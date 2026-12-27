import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError } from '../client/db-client';
import {
  type LostGroup,
  type LostRowsFacts,
  planLostRowsRemoval,
  sameGroup,
} from '../repositories/loan-orphans-repository';
import { saveKeys } from '../save/save-keys';
import {
  type LateRemoval,
  type Removal,
  type RemovalResult,
  useRemovalPress,
} from './use-removal-press';

/** What became of a press the Save Tracker kept. `unchecked`: the check of it has failed three times. */
export type LateLostRows = LateRemoval<LostRowsFacts>;

const LOST_ROWS: Removal<LostGroup, LostRowsFacts> = {
  keyOf: ({ inBin }) => saveKeys.lostRows(inBin),
  isSame: sameGroup,
  plan: planLostRowsRemoval,
};

/**
 * The press that moves one group of `useLostLoans` (`lostGroups`) to Recently Deleted, without an
 * Undo (`useRemovalPress`). Nothing is written when a row changed or one of the Loans is back.
 */
export const useRemoveLostRows = (
  onLate?: (result: LateLostRows) => void,
): UseMutationResult<RemovalResult<LostRowsFacts>, DbError, LostGroup> =>
  useRemovalPress(LOST_ROWS, onLate);
