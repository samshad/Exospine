import {
  type Account,
  type CivilDate,
  balanceCorrectionEntry,
  type CorrectionPlan,
  type Entry,
  type EntryId,
  type UtcMillis,
} from '@/domain';

type Correction = Extract<CorrectionPlan, { kind: 'correction' }>;

/** The Posted Balance Correction Entry for a planned correction. */
export function buildCorrectionEntry(input: {
  id: EntryId;
  account: Account;
  plan: Correction;
  occurredOn: CivilDate;
  title: string;
  now: UtcMillis;
}): Entry {
  return balanceCorrectionEntry({
    id: input.id,
    account: input.account,
    direction: input.plan.direction,
    amount: input.plan.amount,
    occurredOn: input.occurredOn,
    title: input.title,
    now: input.now,
  });
}
