import type { ImportPlan } from '@/domain';
import { describe, expect, it } from 'vitest';

import {
  CHEQUING,
  choose,
  IN,
  mismatchNote,
  openApp,
  OUT,
  SAVINGS,
  TEN,
  TRAVEL,
} from './csv-import-setup';

const GOAL_NOTE = 'Dropped unsupported links: goal_id';

describe('CSV import of Transfers whose halves do not match', () => {
  it('saves every row when two accounts of the file go to one Account', async () => {
    const app = await openApp();
    const plan = choose(app.plan(OUT, IN, ...TEN), 'Savings', CHEQUING);
    await app.save(plan);

    const [out, into] = [await app.entry('out'), await app.entry('in')];
    expect(out).toMatchObject({ accountId: CHEQUING, amount: 10000, transferGroup: 'tg-1' });
    expect(into).toMatchObject({ accountId: CHEQUING, amount: 10000, kind: 'transfer' });
    expect(into.transferGroup).not.toBeNull();
    expect(into.transferGroup).not.toBe('tg-1');
    await app.entry('e9');
    await app.balances({ [CHEQUING]: -5000 });
    expect(plan.counts).toMatchObject({ entriesToSave: 12, oneSidedTransfers: 2, rowsSkipped: 0 });
    expect(plan.notes).toEqual([
      'Uncategorized rows defaulted to Other Expense / Other Income',
      mismatchNote(3),
    ]);
  });

  it('keeps both amounts when the halves differ', async () => {
    const app = await openApp();
    const plan = app.plan(OUT, IN.replace('100.00', '98.50'), ...TEN);
    await app.save(plan);

    expect((await app.entry('out')).transferGroup).toBe('tg-1');
    expect((await app.entry('in')).transferGroup).not.toBe('tg-1');
    await app.balances({ [CHEQUING]: -15000, [SAVINGS]: 9850 });
    expect(plan.counts.oneSidedTransfers).toBe(2);
    expect(plan.notes).toContain(mismatchNote(3));
  });

  it('keeps both halves when the chosen Account has another currency', async () => {
    const app = await openApp();
    const noCurrency = [OUT, IN].map((row) => row.replace('CAD', ''));
    const plan = choose(app.plan(...noCurrency, ...TEN), 'Savings', TRAVEL);
    await app.save(plan);

    expect(await app.entry('in')).toMatchObject({ currency: 'USD', amount: 10000 });
    expect((await app.entry('in')).transferGroup).not.toBe('tg-1');
    await app.balances({ [CHEQUING]: -15000, [TRAVEL]: 10000 });
    expect(plan.notes).toContain(mismatchNote(3));
  });

  it('gives the split half one group for good, and pairs the halves again when the choice goes back', async () => {
    const app = await openApp();
    const first = app.plan(OUT, IN, ...TEN);
    const split = choose(first, 'Savings', CHEQUING);
    const groupOfIn = (plan: ImportPlan) =>
      plan.entriesToSave.find((entry) => entry.id === 'in')?.transferGroup;
    expect(groupOfIn(split)).not.toBe('tg-1');
    expect(groupOfIn(choose(split, 'Savings', CHEQUING))).toBe(groupOfIn(split));

    const back = choose(split, 'Savings', SAVINGS);
    expect(back.entriesToSave).toEqual(first.entriesToSave);
    expect(back.notes).toEqual(first.notes);
    expect(back.counts).toEqual(first.counts);
    await app.save(back);
    expect((await app.entry('in')).transferGroup).toBe('tg-1');
    await app.balances({ [CHEQUING]: -15000, [SAVINGS]: 10000 });
  });

  it('counts the half that is left when the other row is skipped for its currency', async () => {
    const app = await openApp();
    const plan = choose(app.plan(OUT, IN), 'Savings', TRAVEL);
    await app.save(plan);
    expect(plan.counts).toMatchObject({ entriesToSave: 1, oneSidedTransfers: 1, rowsSkipped: 1 });
    expect(plan.notes).toEqual([]);
  });
});

describe('CSV import of the Goal link of a Transfer (L41)', () => {
  const cases = [
    { name: 'keeps one Goal that both halves name', out: 'g1', into: 'g1', saved: ['g1', 'g1'] },
    { name: 'drops a Goal only the incoming half names', out: '', into: 'g1', saved: [null, null] },
    { name: 'drops two different Goals', out: 'g1', into: 'g2', saved: [null, null] },
  ];
  it.each(cases)('$name', async ({ out, into, saved }) => {
    const app = await openApp();
    const plan = app.plan(OUT + out, IN + into);
    await app.save(plan);
    expect([(await app.entry('out')).goalId, (await app.entry('in')).goalId]).toEqual(saved);
    expect((await app.entry('in')).transferGroup).toBe('tg-1');
    expect(plan.notes).toEqual(saved[0] === null ? [GOAL_NOTE] : []);
  });

  it('keeps the Goal of a one-sided Transfer, also of one that was split', async () => {
    const app = await openApp();
    await app.save(app.plan(`${OUT}g1`));
    expect((await app.entry('out')).goalId).toBe('g1');

    const other = await openApp();
    const plan = choose(other.plan(`${OUT}g1`, `${IN}g2`), 'Savings', CHEQUING);
    await other.save(plan);
    expect((await other.entry('out')).goalId).toBe('g1');
    expect((await other.entry('in')).goalId).toBe('g2');
    expect(plan.notes).toEqual([mismatchNote(3)]);
  });
});

describe('CSV import of our own export file', () => {
  it('brings every row back as it was', async () => {
    const app = await openApp();
    await app.save(app.plan(`${OUT}g1`, `${IN}g1`, ...TEN));
    const { csv, count } = await app.exportAll();
    expect(count).toBe(12);

    const other = await openApp();
    const plan = other.planOf(csv);
    await other.save(plan);
    for (const id of ['out', 'in', 'e0', 'e9']) {
      // Each database made its own "Other Expense".
      const { categoryId, ...saved } = await other.entry(id);
      const { categoryId: before, ...exported } = await app.entry(id);
      expect(saved).toEqual(exported);
      expect(categoryId === null).toBe(before === null);
    }
    await other.balances({ [CHEQUING]: -15000, [SAVINGS]: 10000 });
    expect(plan.counts).toMatchObject({ entriesToSave: 12, oneSidedTransfers: 0, rowsSkipped: 0 });
    expect(plan.notes).toEqual([]);
  });
});
