import { anyTooLarge } from '@/domain';

import type { BalancesData } from './balances';
import type { CashFlowRow } from './cash-flow';

/** True when any amount the Overview shows is too large (a Balance tile or a cash-flow figure). */
export function overviewTooLarge(
  balances: BalancesData | null,
  rows: readonly CashFlowRow[] | undefined,
): boolean {
  return anyTooLarge([
    ...(balances?.tiles ?? []).map((tile) => tile.amount),
    ...(rows ?? []).flatMap((row) => [row.income, row.expense, row.net]),
  ]);
}
