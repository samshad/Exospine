/** A new Principal beside a tax in a filed period: which filed figures move (#710). */
import type { CivilDate, MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';
import { blockOf } from './financed-tax-setup';
import { byHand, financedLoan, fromRate, openSaveApp, STUDIO } from './store-financed-save-setup';
import { ledgerTotals } from './tax-gap-setup';

const Q1 = { periodStart: '2026-01-01' as CivilDate, periodEnd: '2026-03-31' as CivilDate };

/** What the filed quarter shows, and the cost before tax over the ledger. */
async function filedFigures(client: DbClient) {
  const block = await blockOf(client, Q1.periodStart, Q1.periodEnd);
  const { preTax } = await ledgerTotals(client);
  return { filed: block?.figures, costBeforeTax: preTax?.expense };
}

describe('a new Principal beside a tax in a filed period', () => {
  const bigger = financedLoan({ principal: 230000 as MinorUnits });
  /** 1,150.00 with 150.00 tax and one payment of 115.00, all in the filed quarter. */
  async function filed(tax: ReturnType<typeof byHand>) {
    const app = await openSaveApp();
    await app.create(financedLoan(), tax);
    const { countedCategoryId: categoryId, id, currency } = financedLoan();
    const paid = loanRow('pay-1', id, 'loan-payment', 11500, {
      bookId: STUDIO,
      categoryId,
      currency,
      occurredOn: '2026-02-10' as CivilDate,
    });
    await app.write([...entrySeed([paid]), taxFilingStatement(testTaxFiling('q1', Q1))]);
    return app;
  }

  it('moves no filed figure when the tax was typed, so nothing is asked', async () => {
    const app = await filed(byHand());
    const before = await filedFigures(app.client);
    expect(before).toMatchObject({ filed: { taxPaid: 15000 }, costBeforeTax: -3500 });
    await app.save(bigger);
    expect(await app.start()).toMatchObject({ amount: 230000, tax_amount: 15000 });
    expect(await filedFigures(app.client)).toEqual(before);
    expect(app.ask).not.toHaveBeenCalled();
  });

  it('moves them when the tax comes from a rate, and that is asked', async () => {
    const app = await filed(fromRate());
    await app.save(bigger);
    expect(await filedFigures(app.client)).toMatchObject({
      filed: { taxPaid: 30000 },
      costBeforeTax: -18500,
    });
    expect(app.ask).toHaveBeenCalledTimes(1);
  });
});
