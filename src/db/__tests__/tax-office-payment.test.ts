// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  business,
  cashBalance,
  ledgerTotals,
  openStudio,
  Q1,
  Q2,
  returnFigures,
  taxOffice,
} from './tax-gap-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

/** 150.00 tax collected and 30.00 paid in Q1; the 120.00 owed is paid in Q2 as a tax payment. */
const PAYMENT = [
  business('invoice', '2026-02-10', 'income', 115000, 15000),
  business('supplies', '2026-02-20', 'expense', 23000, 3000),
  taxOffice('2026-04-15', 'outflow', 12000),
];

/** The mirror: 30.00 collected and 150.00 paid in Q1; the 120.00 refund arrives in Q2. */
const REFUND = [
  business('invoice', '2026-02-10', 'income', 23000, 3000),
  business('equipment', '2026-02-20', 'expense', 115000, 15000),
  taxOffice('2026-04-15', 'inflow', 12000),
];

describe('a payment to the tax office (#706)', () => {
  it('leaves the pre-tax net of both quarters at 800.00', async () => {
    client = await openStudio(PAYMENT);
    expect((await ledgerTotals(client)).preTax?.net).toBe(80000);
  });

  it('is no business expense on the return of the quarter it is paid in', async () => {
    client = await openStudio(PAYMENT);
    expect((await returnFigures(client, Q2))?.totalExpenses ?? 0).toBe(0);
  });

  it('keeps the Account balance, the full net and the net tax, right today', async () => {
    client = await openStudio(PAYMENT);
    expect(await cashBalance(client)).toBe(80000);
    expect((await returnFigures(client, Q1))?.netTax).toBe(12000);
    expect((await returnFigures(client, Q2))?.netTax ?? 0).toBe(0);
  });

  it('gives a full net of 920.00, the payment being no expense', async () => {
    client = await openStudio(PAYMENT);
    expect((await ledgerTotals(client)).full?.net).toBe(92000);
  });
});

describe('a refund from the tax office (#706)', () => {
  it('leaves the pre-tax net of both quarters at -800.00', async () => {
    client = await openStudio(REFUND);
    expect((await ledgerTotals(client)).preTax?.net).toBe(-80000);
  });

  it('is no business income on the return of the quarter it arrives in', async () => {
    client = await openStudio(REFUND);
    expect((await returnFigures(client, Q2))?.totalIncome ?? 0).toBe(0);
  });

  it('keeps the Account balance, the full net and the net tax, right today', async () => {
    client = await openStudio(REFUND);
    expect(await cashBalance(client)).toBe(-80000);
    expect((await ledgerTotals(client)).full?.net).toBe(-92000);
    expect((await returnFigures(client, Q1))?.netTax).toBe(-12000);
    expect((await returnFigures(client, Q2))?.netTax ?? 0).toBe(0);
  });
});
