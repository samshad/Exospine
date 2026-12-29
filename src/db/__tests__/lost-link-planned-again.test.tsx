// A Restore all or Undo that is held back and planned again reports the loss of the new plan (#700).
import type { Entry } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { testEntry } from '../testing/entry-fixture';
import { BUDGET } from './lost-link-setup';
import { type LoanApp, openLoanApp, paid } from './undo-loan-setup';

const budget = testBudget({ id: BUDGET, kind: 'manual' });
const gone = { sql: 'DELETE FROM budgets' };

/** A deleted payment and a deleted Entry on a Budget, in one action. */
async function deleted() {
  const app = await openLoanApp([]);
  const rows: Entry[] = [
    paid('a', 20000),
    testEntry({ id: 'e1' as Entry['id'], categoryId: null, manualBudgetId: BUDGET }),
  ];
  await app.storage.transaction([budgetStatement(budget), ...rows.map(createEntryStatement)]);
  await app.remove(...rows);
  return app;
}

/** Before the first write, another payment and `change` land, so that the write is held back. */
function meanwhile(app: LoanApp, change: Statement) {
  const works = app.storage.transaction.bind(app.storage);
  const sent = { count: 0 };
  app.storage.transaction = async (statements) => {
    sent.count += 1;
    if (sent.count === 1) await works([createEntryStatement(paid('rest', 10000)), change]);
    return works(statements);
  };
  return sent;
}

const budgetOf = (app: LoanApp) =>
  app.storage.query(`SELECT manual_budget_id AS budget FROM entries WHERE id = 'e1'`);

describe.each([
  ['the Undo', (app: LoanApp) => app.undo()],
  ['Restore all', (app: LoanApp) => app.restoreAll()],
])('%s, planned again', (_name, press) => {
  it('reports what only the new plan loses', async () => {
    const app = await deleted();
    const sent = meanwhile(app, gone);
    expect(await press(app)).toMatchObject({ lost: { budget: 1, goal: 0 } });
    expect(sent.count).toBeGreaterThan(1);
    expect(await budgetOf(app)).toEqual([{ budget: null }]);
  });

  it('drops the loss the first plan saw when the new plan has none', async () => {
    const app = await deleted();
    await app.storage.transaction([gone]);
    const sent = meanwhile(app, budgetStatement(budget));
    expect(await press(app)).not.toHaveProperty('lost');
    expect(sent.count).toBeGreaterThan(1);
    expect(await budgetOf(app)).toEqual([{ budget: BUDGET }]);
  });
});
