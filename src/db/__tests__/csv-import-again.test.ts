/** CSV files that meet Transfers already saved, and files with more than one pair that is not right. */
import { expect, it } from 'vitest';

import { CHEQUING, choose, IN, mismatchNote, openApp, OUT, SAVINGS, TEN } from './csv-import-setup';

const OUT_2 = 'out2,Chequing,-30.00,CAD,2026-01-04,transfer,outflow,posted,tg-2,';
const IN_2 = 'in2,Savings,30.00,CAD,2026-01-04,transfer,inflow,posted,tg-2,';

it('adds nothing when our own export comes back into the same Workspace, with a split pair in it', async () => {
  const app = await openApp();
  await app.save(app.plan(OUT, IN, OUT_2, IN_2.replace('30.00', '29.00'), ...TEN));
  await app.knows(14);
  const before = await app.stored();

  const again = app.planOf((await app.exportAll()).csv);
  expect(again.counts).toMatchObject({
    entriesToSave: 0,
    alreadyPresent: 14,
    oneSidedTransfers: 0,
    rowsSkipped: 0,
  });
  await app.save(again);
  expect(await app.stored()).toEqual(before);
});

it('joins the half that was missing to the saved one, in its group', async () => {
  const app = await openApp();
  await app.save(app.plan(OUT));
  await app.knows(1);
  const plan = app.plan(OUT, IN, ...TEN);
  await app.save(plan);
  expect(plan.counts).toMatchObject({ entriesToSave: 11, alreadyPresent: 1, rowsSkipped: 0 });
  expect((await app.entry('in')).transferGroup).toBe('tg-1');
  await app.balances({ [CHEQUING]: -15000, [SAVINGS]: 10000 });
});

it('saves the other rows when the new half does not match the saved one', async () => {
  const app = await openApp();
  await app.save(app.plan(OUT));
  await app.knows(1);
  await app.save(choose(app.plan(OUT, IN, ...TEN), 'Savings', CHEQUING));
  await app.knows(12);
  await app.balances({ [CHEQUING]: -5000 });
});

it('splits two pairs in one file, each with a group and a note of its own', async () => {
  const app = await openApp();
  const plan = choose(app.plan(OUT, IN, OUT_2, IN_2, ...TEN), 'Savings', CHEQUING);
  await app.save(plan);
  const groups = (await app.stored()).map((row) => row.transfer_group).filter(Boolean);
  expect(new Set(groups).size).toBe(4);
  expect(plan.notes.slice(1)).toEqual([mismatchNote(3), mismatchNote(5)]);
  expect(plan.counts).toMatchObject({ entriesToSave: 14, oneSidedTransfers: 4, rowsSkipped: 0 });
  await app.balances({ [CHEQUING]: -5000 });
});

it('saves three rows of one group: two as a pair or split, the third alone', async () => {
  const third = 'in3,Savings,100.00,CAD,2026-01-02,transfer,inflow,posted,tg-1,';
  const app = await openApp();
  const right = app.plan(OUT, IN, third);
  expect(right.counts).toMatchObject({ entriesToSave: 3, oneSidedTransfers: 1 });
  const split = choose(right, 'Savings', CHEQUING);
  expect(split.counts).toMatchObject({ entriesToSave: 3, oneSidedTransfers: 3 });
  await app.save(split);
  expect(new Set((await app.stored()).map((row) => row.transfer_group)).size).toBe(3);
  await app.balances({ [CHEQUING]: 10000 });
});

it('splits a pair whose two rows are on one Account that the import makes', async () => {
  const app = await openApp();
  const plan = app.plan(OUT.replace('Chequing', 'Wallet'), IN.replace('Savings', 'Wallet'), ...TEN);
  expect(plan.accountsToCreate.map((account) => account.name)).toEqual(['Wallet']);
  await app.save(plan);
  const [out, into] = [await app.entry('out'), await app.entry('in')];
  expect(out.accountId).toBe(plan.accountsToCreate[0]?.id);
  expect(into.accountId).toBe(out.accountId);
  expect(into.transferGroup).not.toBe(out.transferGroup);
  expect(plan.notes).toContain(mismatchNote(3));
  await app.balances({ [CHEQUING]: -5000 });
});

it('gives the same two plans when the choice goes there and back twice', async () => {
  const app = await openApp();
  const right = app.plan(`${OUT}g1`, `${IN}g1`, ...TEN);
  const split = choose(right, 'Savings', CHEQUING);
  const back = choose(split, 'Savings', SAVINGS);
  const splitAgain = choose(back, 'Savings', CHEQUING);
  const seen = ({ entriesToSave, notes, counts }: typeof right) => ({
    entriesToSave,
    notes,
    counts,
  });
  expect(seen(splitAgain)).toEqual(seen(split));
  expect(seen(choose(splitAgain, 'Savings', SAVINGS))).toEqual(seen(right));
});
