/** #702: "Use new balance". No Entry: only the watch of the Account moves on. */
import type { CivilDate, CountedQuestion } from '@/domain';
import type { UseMutationResult } from '@tanstack/react-query';

import type { DbError, ReadClient } from '../client/db-client';
import { countedQuestionStands, countedTextIs } from '../repositories/counted-balance-repository';
import { setDevicePreferenceStatement } from '../repositories/device-preferences-repository';
import { wherePart } from '../repositories/sql-fragment';
import { saveKeys } from '../save/save-keys';
import { isAccepted, readQuestion } from './counted-read';
import type { PlannedWrite } from './planned-write';
import { queryKeys } from './query-keys';
import { useReadThenWrite } from './read-then-write';

export interface AcceptNewBalanceInput {
  readonly question: CountedQuestion;
  readonly today: CivilDate;
}

export interface AcceptResult {
  /** `balance-changed`: the figures moved, ask again. `question-gone`: nothing to ask any more. */
  readonly kind: 'saved' | 'balance-changed' | 'question-gone';
}

/** What became of an answer the Save Tracker kept. `unchecked` as for a correction. */
export type LateAccept = AcceptResult | { readonly kind: 'unchecked' };

/** Plans from fresh reads: a plan without statements already holds what came of it. */
async function planAccept(
  client: ReadClient,
  { question, today }: AcceptNewBalanceInput,
): Promise<PlannedWrite<AcceptResult>> {
  // One key for each Account, so that one kept answer never drops another.
  const key = saveKeys.preference(`countedBalances:${question.accountId}`);
  const without = (kind: AcceptResult['kind']) => ({ key, statements: [], result: { kind } });
  if (await isAccepted(client, question)) return without('saved');
  const now = await readQuestion(client, question, today);
  if (now.kind === 'gone') return without('question-gone');
  if (now.kind === 'changed') return without('balance-changed');
  const guard = wherePart(countedTextIs(now.text), countedQuestionStands(question, today));
  return {
    key,
    statements: [setDevicePreferenceStatement('countedBalances', now.accepted, guard)],
    result: { kind: 'balance-changed' },
  };
}

export function useAcceptNewBalance(
  onLate?: (result: LateAccept) => void,
): UseMutationResult<AcceptResult, DbError, AcceptNewBalanceInput> {
  return useReadThenWrite<AcceptNewBalanceInput, AcceptResult>(
    planAccept,
    [queryKeys.accounts],
    async (client, input, result, { again, notWritten, write, saidUnchecked, plans }) => {
      const next = await again(() => planAccept(client, input));
      if (next.result.kind === 'saved') return next.result;
      // Refused only because another Account's watch moved: planned once more.
      if (next.statements.length > 0 && !saidUnchecked() && plans() < 3) return write(next);
      notWritten();
      return next.statements.length > 0 ? result : next.result;
    },
    // Always given, as for a correction: a kept answer that was held back counts as not saved.
    (result) => onLate?.(result),
    () => onLate?.({ kind: 'unchecked' }),
  );
}
