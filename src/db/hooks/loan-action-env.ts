import type { UtcMillis } from '@/domain';
import { newId } from '@/shared/lib/new-id';

import type { LoanActionEnv } from '../repositories/loan-actions-repository';
import { newEntryId } from './new-entry-id';

/** The environment of one Loan action written at `now`: new Entry ids and a new group for its rows. */
export const loanActionEnv = (
  now: UtcMillis,
  stamp: LoanActionEnv['stamp'] = 'now',
): LoanActionEnv => ({
  nextId: newEntryId,
  groupId: newId(),
  now,
  stamp,
});
