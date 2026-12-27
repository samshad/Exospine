import { type Goal, wholeUnitsToMinor } from '@/domain';
import { type GoalPrefill, newEntryForGoalPath } from '@/shared/lib/new-entry-address';

/** The fixed deposits, in whole units of the Goal's currency. */
const FIXED_DEPOSITS = [10, 50, 100] as const;

/** A chip under a Goal's meter; `amountMinor` is absent for Custom, which opens the editor with no amount. */
export interface DepositChip {
  readonly label: string;
  readonly amountMinor?: number;
}

/** "+10", "+50", "+100" as `n × 10^exponent` minor units of the Goal's currency, then "Custom". */
export function depositChips(exponent: number): readonly DepositChip[] {
  return [
    ...FIXED_DEPOSITS.map((n) => ({
      label: `+${String(n)}`,
      amountMinor: wholeUnitsToMinor(n, exponent),
    })),
    { label: 'Custom' },
  ];
}

/** The New Entry address a chip opens (ADR 0034); no last Contribution opens a Transfer. */
export function quickDepositPath(goal: Pick<Goal, 'id'>, last: GoalPrefill | null): string {
  return newEntryForGoalPath({ goalId: goal.id, last });
}

/** What the chips row needs: the chips, whether they can open yet, and what a tap does. */
export interface QuickDepositsData {
  readonly chips: readonly DepositChip[];
  /** False until the last Contribution has been read. */
  readonly ready: boolean;
  readonly open: (chip: DepositChip) => void;
}
