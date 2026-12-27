import { type CivilDate, type CountedQuestion, type Entry } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import {
  type CorrectionResult,
  correctBalanceStatement,
  readCorrection,
} from '../repositories/balance-correction-repository';
import { countedQuestionStands, countedTextIs } from '../repositories/counted-balance-repository';
import { setDevicePreferenceStatement } from '../repositories/device-preferences-repository';
import { entryLanded } from '../repositories/loan-guards';
import { wherePart } from '../repositories/sql-fragment';
import { saveKeys } from '../save/save-keys';
import { readQuestion } from './counted-read';
import { LEDGER_REFRESH } from './ledger-refresh';
import type { PlannedWrite } from './planned-write';
import { useReadThenWrite } from './read-then-write';

export interface CorrectBalanceInput {
  /** The Balance Correction built by the domain. */
  readonly entry: Entry;
  /** The balance on the date of `entry` that the person saw, which its amount was worked out from. */
  readonly seen: number;
  /** "Keep balance" (#702): the question this answers. Its watch moves on with the row, or neither. */
  readonly keep?: { readonly question: CountedQuestion; readonly today: CivilDate };
}

/** What became of a correction the Save Tracker kept. `unchecked`: the check of it has failed three times and goes on. */
export type LateCorrection = CorrectionResult | { readonly kind: 'unchecked' };

/** Plans from fresh reads: a plan without statements already holds what came of it. */
async function planCorrection(
  client: ReadClient,
  { entry, seen, keep }: CorrectBalanceInput,
): Promise<PlannedWrite<CorrectionResult>> {
  const key = saveKeys.entry(entry.id);
  // Never given back where there are statements: `afterWrite` reads the real one.
  const unread: CorrectionResult = { kind: 'balance-changed', balance: seen };
  if (keep === undefined) {
    return { key, statements: [correctBalanceStatement(entry, seen)], result: unread };
  }
  const without = (result: CorrectionResult) => ({ key, statements: [], result });
  const stored = await readCorrection(client, entry);
  if (stored.kind === 'saved') return without(stored);
  // The new row is the latest count: an older Entry that lands before the next read is then asked.
  const watch = {
    id: entry.id,
    date: entry.occurredOn,
    sumBefore: keep.question.next.sumBefore,
  };
  const now = await readQuestion(client, keep.question, keep.today, watch);
  if (stored.kind === 'account-unavailable' || now.kind === 'gone') {
    return without({ kind: 'question-gone' });
  }
  if (stored.kind === 'account-changed' || now.kind === 'changed') return without(stored);
  const unmoved = countedTextIs(now.text);
  const stands = countedQuestionStands(keep.question, keep.today);
  return {
    key,
    statements: [
      correctBalanceStatement(entry, seen, wherePart(unmoved, stands)),
      setDevicePreferenceStatement(
        'countedBalances',
        now.accepted,
        wherePart(entryLanded(entry.id), unmoved),
      ),
    ],
    result: unread,
  };
}

/**
 * Saves a Balance Correction, only while the balance is still the one the person saw. A hand-made
 * one is never planned again: what was counted belongs to that balance. "Keep balance" is planned
 * again when only another Account's watch moved under it. `onLate` hears what became of one the
 * Save Tracker kept. Keyed by the Entry, not the Account: a pending create, close or earlier
 * correction must not be replaced by it.
 */
export function useCorrectBalance(
  onLate?: (result: LateCorrection) => void,
): UseMutationResult<CorrectionResult, DbError, CorrectBalanceInput> {
  return useReadThenWrite<CorrectBalanceInput, CorrectionResult>(
    planCorrection,
    LEDGER_REFRESH,
    async (client, input, _planned, { again, notWritten, write, saidUnchecked, plans }) => {
      const result = await again(() => readCorrection(client, input.entry));
      if (result.kind === 'saved') return result;
      if (input.keep !== undefined && !saidUnchecked() && plans() < 3) {
        const next = await again(() => planCorrection(client, input));
        if (next.statements.length > 0) return write(next);
        notWritten();
        return next.result;
      }
      notWritten();
      return result;
    },
    // Always given: a kept correction that was held back must count as not saved even when nobody listens.
    (result) => onLate?.(result),
    () => onLate?.({ kind: 'unchecked' }),
  );
}
