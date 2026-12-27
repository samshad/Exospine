import type { CivilDate } from '../dates/civil-date';
import type { RepeatUnit } from '../entries/entry';
import { divideRoundUp } from '../money/rounding';
import type { MinorUnits } from '../money/money';
import { clampedMinorUnits } from '../money/total-amount';
import { err, ok, type Result } from '../result';
import { occurrenceOn, SERIES_PERIOD_CAP } from '../schedule/recurrence';

/** `reached`: nothing left (story 41). `count`: the split count is below 1 or above the cap. `amount`: no amount above zero. */
export type ContributionProblem = 'reached' | 'count' | 'amount';

interface PlanBase {
  /** What is left to save (Remaining). */
  readonly remaining: MinorUnits;
  readonly every: number;
  readonly unit: RepeatUnit;
  readonly firstOn: CivilDate;
}

export type ContributionInput =
  | (PlanBase & { readonly mode: 'amount'; readonly amount: MinorUnits })
  | (PlanBase & { readonly mode: 'split'; readonly count: number });

/** The Repeating series to write: the amount of each contribution and the last date (null: runs until the Goal is reached). */
export interface ContributionPlan {
  readonly amount: MinorUnits;
  readonly endOn: CivilDate | null;
}

/**
 * Plans a Recurring contribution (stories 39, 41). Amount mode keeps the given amount and no end
 * date (the series stops when the Goal is reached, 02 §4.7.3). Split mode divides what is left by
 * the count, rounding up so the series reaches the target, and ends on the last of `count` contributions.
 */
export function planContribution(
  input: ContributionInput,
): Result<ContributionPlan, ContributionProblem> {
  if (input.remaining <= 0) return err('reached');
  if (input.mode === 'amount') {
    return input.amount > 0 ? ok({ amount: input.amount, endOn: null }) : err('amount');
  }
  const { count } = input;
  if (!Number.isInteger(count) || count < 1 || count > SERIES_PERIOD_CAP) return err('count');
  const each = clampedMinorUnits(divideRoundUp(BigInt(input.remaining), BigInt(count)));
  const endOn = occurrenceOn(
    {
      dueOn: input.firstOn,
      repeatEvery: input.every,
      repeatUnit: input.unit,
      repeatEndOn: null,
      seriesOn: null,
      seriesDay: null,
    },
    count - 1,
  );
  return endOn === null ? err('count') : ok({ amount: each, endOn });
}
