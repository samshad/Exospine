import { UncheckedSaveError } from '@/shared/lib/retrying-save';

import { MAX_PLANS } from './plan-if-not-landed';
import type { PlannedWrite } from './planned-write';
import type { AfterWriteTools } from './read-then-write';

/**
 * A batch found held back is planned again from fresh reads; `plan` makes that plan. Null when it
 * is not to be written: the person was told that it could not be checked, the reads of the plan
 * kept failing, or it was planned `MAX_PLANS` times.
 */
export async function planAgain<Output>(
  {
    again,
    notWritten,
    saidUnchecked,
    plans,
  }: Pick<AfterWriteTools<unknown>, 'again' | 'notWritten' | 'saidUnchecked' | 'plans'>,
  plan: () => Promise<PlannedWrite<Output>>,
): Promise<PlannedWrite<Output> | null> {
  notWritten();
  if (saidUnchecked()) return null;
  const next = await again(plan).catch((error: unknown) => {
    // Known not to be written: "saved, but not checked" would be untrue.
    if (error instanceof UncheckedSaveError) return null;
    throw error;
  });
  if (next === null) return null;
  // The reads of the plan may have failed three times too. A refusal writes nothing.
  if (saidUnchecked() || (next.statements.length > 0 && plans() >= MAX_PLANS)) return null;
  return next;
}
