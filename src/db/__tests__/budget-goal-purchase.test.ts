// @vitest-environment node
import type { Budget, BudgetId, CivilDate } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { budgetTotals } from '../repositories/budget-totals-repository';
import { testBudget } from '../testing/budget-fixture';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const PERIOD = { from: '2026-12-01' as CivilDate, to: '2026-12-31' as CivilDate };

describe('an expense linked to a Goal (a purchase) in a Budget (#692)', () => {
  const spent = async (over: Partial<Budget>) => {
    client = await openLedger([made('purchase', '2026-12-13', { goalId: 'goal-1' })]);
    const budget = testBudget({ id: 'b-main' as BudgetId, ...over });
    return (await budgetTotals(client, budget, PERIOD)).realized;
  };

  it('stays out with countGoalDeposits off', async () => {
    expect(await spent({})).toBe(0);
  });

  it('counts with countGoalDeposits on', async () => {
    expect(await spent({ countGoalDeposits: true })).toBe(1200);
  });
});
