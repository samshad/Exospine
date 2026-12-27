/** #702: the money table of the plan, one test for each line, through the real repositories. */
import {
  type CivilDate,
  type CountedQuestion,
  type CurrencyCode,
  type Entry,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { describe, expect, it } from 'vitest';

import { updateEntryEditorFieldsStatement } from '../repositories/entries-repository';
import { createTransferStatements } from '../repositories/transfer-statements';
import { testTransfer } from '../testing/entry-fixture';
import { CHQ, D20, D25, openCounted, SAV, TODAY } from './counted-balance-setup';

const COUNTED = 234017;

/** Chequing counted on 25 December, after the Entries of `before`, and the watch started. */
async function counted(before: readonly number[] = [], figure = COUNTED, code = 'CAD') {
  const app = await openCounted(code as CurrencyCode);
  const old: Entry[] = [];
  for (const amount of before) old.push(await app.add(app.make(amount, D20)));
  await app.count(figure, D25);
  expect(await app.ask()).toEqual([]);
  const shown = async () => [await app.balance(D25), await app.balance(TODAY)];
  const change = async (entry: Entry, over: Partial<Entry>) => {
    const next = { ...entry, ...over, updatedAt: utcMillis(9000) } as Entry;
    const [field] = Object.keys(over) as ['amount' | 'occurredOn'];
    await app.client.transaction([updateEntryEditorFieldsStatement(next, [field])]);
  };
  /** Presses "Keep balance" on each question; gives the rows that were written. */
  const keepAll = async () => {
    const rows: [string, number, CivilDate][] = [];
    for (const question of await app.ask()) {
      const row = await app.keep(question);
      rows.push([row.direction, row.amount, row.occurredOn]);
    }
    expect(await app.ask()).toEqual([]);
    return rows;
  };
  const first = (): Entry => {
    const [entry] = old;
    if (entry === undefined) throw new Error('nothing was logged before the count');
    return entry;
  };
  return { ...app, first, shown, change, keepAll };
}

const question = (counted: number, balanceOnDate: number) =>
  expect.objectContaining({ accountId: CHQ, date: D25, counted, balanceOnDate }) as CountedQuestion;

describe('the money table', () => {
  it.each([
    ['a new 50.00 spent on 20 December', [], [229017, 229017], [234017, 234017]],
    ['the same, and 10.00 spent on 26 December', [TODAY], [229017, 228017], [234017, 233017]],
    ['the same, and 4.00 spent on the counted day', [D25], [228617, 228617], [233617, 233617]],
  ] as const)('%s', async (_, later, saved, kept) => {
    const app = await counted();
    await app.add(app.make(5000, D20));
    for (const date of later) await app.add(app.make(date === D25 ? 400 : 1000, date));
    expect(await app.shown()).toEqual(saved);
    expect(await app.ask()).toEqual([question(saved[0] + 5000, saved[0])]);
    expect(await app.keepAll()).toEqual([['inflow', 5000, D25]]);
    expect(await app.shown()).toEqual(kept);
  });

  it.each([
    ['old 50.00 becomes 70.00', { amount: 7000 as MinorUnits }, 232017, 232017, 2000, 'inflow'],
    ['old 50.00 moved to 26 December', { occurredOn: TODAY }, 239017, 234017, 5000, 'outflow'],
  ] as const)('%s', async (_, over, onDay, today, amount, direction) => {
    const app = await counted([5000]);
    await app.change(app.first(), over);
    expect(await app.shown()).toEqual([onDay, today]);
    expect(await app.keepAll()).toEqual([[direction, amount, D25]]);
    expect(await app.shown()).toEqual([COUNTED, COUNTED - (onDay - today)]);
  });

  it('old 50.00 deleted', async () => {
    const app = await counted([5000]);
    await app.remove(app.first());
    expect(await app.shown()).toEqual([239017, 239017]);
    expect(await app.keepAll()).toEqual([['outflow', 5000, D25]]);
    expect(await app.shown()).toEqual([234017, 234017]);
  });

  it('old Transfer of 50.00 to a counted Savings: two answers', async () => {
    const app = await counted();
    await app.count(10000, D25, app.sav);
    await app.ask();
    const halves = testTransfer('t', CHQ, SAV, {
      amount: 5000 as MinorUnits,
      occurredOn: D20,
    });
    await app.client.transaction(createTransferStatements(halves));
    const savings = () => app.balance(TODAY, SAV);
    expect([await app.balance(TODAY), await savings()]).toEqual([229017, 15000]);
    expect(await app.keepAll()).toEqual([
      ['inflow', 5000, D25],
      ['outflow', 5000, D25],
    ]);
    expect([await app.balance(TODAY), await savings()]).toEqual([234017, 10000]);
  });

  it('three old rows, 60.00 together: one row', async () => {
    const app = await counted();
    for (const amount of [1000, 2000, 3000]) await app.add(app.make(amount, D20));
    expect(await app.shown()).toEqual([228017, 228017]);
    expect(await app.keepAll()).toEqual([['inflow', 6000, D25]]);
    expect(await app.shown()).toEqual([234017, 234017]);
  });

  it('an Entry added, then Undo: no question left', async () => {
    const app = await counted();
    const entry = await app.add(app.make(5000, D20));
    expect(await app.ask()).toHaveLength(1);
    await app.remove(entry);
    expect(await app.ask()).toEqual([]);
    expect(await app.shown()).toEqual([COUNTED, COUNTED]);
  });

  it.each([
    ['a credit card counted at -500.00, 20.00 spent before', 'CAD', -50000, 2000],
    ['JPY', 'JPY', 234017, 5000],
    ['KWD', 'KWD', 234017, 5000],
  ])('%s', async (_, code, figure, spent) => {
    const app = await counted([], figure, code);
    await app.add(app.make(spent, D20));
    expect(await app.balance(TODAY)).toBe(figure - spent);
    expect(await app.keepAll()).toEqual([['inflow', spent, D25]]);
    expect(await app.balance(TODAY)).toBe(figure);
  });

  it('"Use new balance": no row, and no question until the next change', async () => {
    const app = await counted();
    await app.add(app.make(5000, D20));
    const [first] = await app.ask();
    if (first === undefined) throw new Error('no question');
    await app.remember(new Map(await app.stored()).set(first.accountId, first.next));
    expect(await app.ask()).toEqual([]);
    expect(await app.shown()).toEqual([229017, 229017]);
    await app.add(app.make(1000, D20));
    expect(await app.ask()).toEqual([question(229017, 228017)]);
  });
});
