/** Tax on a Transfer that an older import stored: the file and our own export come again (#737, point 4). */
import { type Entry, type ImportPlan, type MinorUnits, NO_TAX_FIELDS } from '@/domain';
import { expect, it } from 'vitest';

import { CHEQUING, openApp, SAVINGS } from './csv-import-setup';

const HEAD =
  'id,account,amount,currency,date,kind,direction,status,pair_id,tax_label,tax_rate,tax_amount,tax_manual';
const OUT = 'out,Chequing,-113.00,CAD,2026-01-02,transfer,outflow,posted,tg,HST,13,13.00,';
const IN = 'in,Savings,113.00,CAD,2026-01-02,transfer,inflow,posted,tg,HST,13,13.00,';
const FIX = 'fix,Chequing,-1.13,CAD,2026-01-02,balance_correction,outflow,posted,,,,0.13,true';
const BUY = 'buy,Chequing,-113.00,CAD,2026-01-03,standard,outflow,posted,,HST,13,12.99,true';
const PAY = 'pay,Chequing,226.00,CAD,2026-01-03,standard,inflow,posted,,HST,13,26.00,';
const FILE = [HEAD, OUT, IN, FIX, BUY, PAY].join('\n');

/** The plan as an import made it before: the tax of the file on a Transfer and a Correction too. */
const asBefore = (plan: ImportPlan): ImportPlan => ({
  ...plan,
  entriesToSave: plan.entriesToSave.map((e) =>
    e.kind === 'standard' ? e : { ...e, taxAmount: 13 as MinorUnits, taxIsManual: true },
  ),
});

const taxOf = ({ taxLabel, taxRate, taxAmount, taxIsManual }: Entry) => ({
  taxLabel,
  taxRate,
  taxAmount,
  taxIsManual,
});

it.each([
  ['with the tax stored before', asBefore],
  ['without it', (plan: ImportPlan) => plan],
])('adds no row when the same file comes again to rows saved %s', async (_name, saved) => {
  const app = await openApp();
  await app.save(saved(app.planOf(FILE)));
  await app.knows(5);
  const kept = await app.entry('out');

  const again = app.planOf(FILE);
  expect(again.counts).toMatchObject({ entriesToSave: 0, alreadyPresent: 5, rowsSkipped: 0 });
  await app.save(again);
  expect(await app.stored()).toHaveLength(5);
  expect(await app.entry('out')).toEqual(kept);
});

it('joins the missing half, without tax, to a saved half that has tax', async () => {
  const app = await openApp();
  await app.save(asBefore(app.planOf([HEAD, OUT].join('\n'))));
  await app.knows(1);
  const plan = app.planOf(FILE);
  expect(plan.counts).toMatchObject({ entriesToSave: 4, alreadyPresent: 1, oneSidedTransfers: 0 });
  await app.save(plan);
  expect(await app.entry('in')).toMatchObject({ transferGroup: 'tg', ...NO_TAX_FIELDS });
  expect((await app.entry('out')).taxAmount).toBe(13);
});

it('brings an export with such a Transfer back once, without its tax, and a Standard Entry as it was', async () => {
  const old = await openApp();
  await old.save(asBefore(old.planOf(FILE)));
  await old.knows(5);
  const { csv } = await old.exportAll();

  const fresh = await openApp();
  const plan = fresh.planOf(csv);
  expect(plan.counts).toMatchObject({ entriesToSave: 5, oneSidedTransfers: 0, rowsSkipped: 0 });
  await fresh.save(plan);
  await fresh.knows(5);
  expect(await fresh.stored()).toEqual(await old.stored());
  for (const id of ['out', 'in', 'fix']) {
    expect(await fresh.entry(id)).toMatchObject(NO_TAX_FIELDS);
  }
  for (const id of ['buy', 'pay']) {
    expect(taxOf(await fresh.entry(id))).toEqual(taxOf(await old.entry(id)));
  }
  expect((await fresh.entry('buy')).taxAmount).toBe(1299);
  await fresh.balances({ [CHEQUING]: -113, [SAVINGS]: 11300 });

  expect(fresh.planOf((await fresh.exportAll()).csv).counts.alreadyPresent).toBe(5);
});
