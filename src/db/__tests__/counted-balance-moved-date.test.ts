/** #745: the date of a count is moved, and its amount stays. */
import { type CivilDate, type CountedQuestion, type Entry, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import { updateEntryEditorFieldsStatement } from '../repositories/entries-repository';
import { CHQ, D20, D25, openCounted, TODAY } from './counted-balance-setup';

const D10 = '2026-12-10' as CivilDate;
const D15 = '2026-12-15' as CivilDate;
const D23 = '2026-12-23' as CivilDate;
const D24 = '2026-12-24' as CivilDate;

/** 1,100.00 in on 10 December, `spent` afterwards, then counted as 1,000.00 on `day`. */
async function countedOn(day: CivilDate, spent: readonly [number, CivilDate][] = []) {
  const app = await openCounted();
  await app.add(app.make(110000, D10, { direction: 'inflow' }));
  for (const [amount, date] of spent) await app.add(app.make(amount, date));
  const fix = await app.count(100000, day);
  expect(await app.ask()).toEqual([]);
  const move = async (to: CivilDate, entry: Entry = fix) => {
    const next: Entry = { ...entry, occurredOn: to, updatedAt: utcMillis(9000) };
    await app.client.transaction([updateEntryEditorFieldsStatement(next, ['occurredOn'])]);
  };
  const shown = async (date: CivilDate) => [await app.balance(date), await app.balance(TODAY)];
  return { ...app, fix, move, shown };
}

const one = (date: CivilDate, counted: number, balanceOnDate: number) =>
  [expect.objectContaining({ accountId: CHQ, date, counted, balanceOnDate })] as CountedQuestion[];

const asked = async (app: Awaited<ReturnType<typeof countedOn>>) => {
  const [question] = await app.ask();
  if (question === undefined) throw new Error('nothing to ask');
  return question;
};

describe('moved earlier over a purchase', () => {
  const moved = async () => {
    const app = await countedOn(D25, [[5000, D23]]);
    await app.move(D20);
    expect(await app.shown(D20)).toEqual([105000, 100000]);
    expect(await app.ask()).toEqual(one(D20, 100000, 105000));
    return app;
  };

  it('"Keep balance": the counted figure on the new day', async () => {
    const app = await moved();
    await app.keep(await asked(app));
    expect(await app.shown(D20)).toEqual([100000, 95000]);
    expect(await app.ask()).toEqual([]);
    expect(await app.ask()).toEqual([]);
  });

  it('"Use new balance": no Entry, and nothing is asked again', async () => {
    const app = await moved();
    const rows = () => app.client.query('SELECT id FROM entries');
    const before = await rows();
    await app.remember(new Map(await app.stored()).set(CHQ, (await asked(app)).next));
    expect(await app.ask()).toEqual([]);
    expect(await rows()).toEqual(before);
    expect(await app.shown(D20)).toEqual([105000, 100000]);
  });

  it('moved back before an answer: no question', async () => {
    const app = await moved();
    await app.move(D25);
    expect(await app.ask()).toEqual([]);
  });

  it('then an older Entry before an answer: no question', async () => {
    const app = await moved();
    await app.add(app.make(700, D15));
    expect(await app.ask()).toEqual([]);
  });

  it('moved once more before an answer: asked for the newest day', async () => {
    const app = await moved();
    await app.move(D15);
    expect(await app.ask()).toEqual(one(D15, 100000, 105000));
  });
});

it('moved later over a purchase: "Keep balance" counts the figure on the new day', async () => {
  const app = await countedOn(D20, [[5000, D23]]);
  await app.move(D25);
  expect(await app.ask()).toEqual(one(D25, 100000, 95000));
  await app.keep(await asked(app));
  expect(await app.shown(D25)).toEqual([100000, 100000]);
  expect(await app.ask()).toEqual([]);
});

describe('an Entry on one of the two days', () => {
  it.each([
    ['moved earlier, on the old counted day', D25, D20, D25, [D20, 100000, 105000]],
    ['moved later, on the new day', D20, D25, D25, [D25, 100000, 95000]],
    ['moved later, on the old counted day', D20, D25, D20, null],
    ['moved earlier, on the new day', D25, D20, D20, null],
  ] as const)('%s', async (_, from, to, spentOn, question) => {
    const app = await countedOn(from, [[5000, spentOn]]);
    await app.move(to);
    expect(await app.ask()).toEqual(
      question === null ? [] : one(question[0], question[1], question[2]),
    );
  });
});

describe('no question', () => {
  it('no Entry between the two days', async () => {
    const app = await countedOn(D25, [[5000, D15]]);
    await app.move(D20);
    expect(await app.ask()).toEqual([]);
    expect((await app.stored()).get(CHQ)?.date).toBe(D20);
  });

  it('Entries between them that cancel out', async () => {
    const app = await openCounted();
    await app.add(app.make(5000, D23));
    await app.add(app.make(5000, D23, { direction: 'inflow' }));
    const fix = await app.count(100000, D25);
    await app.ask();
    await app.client.transaction([
      updateEntryEditorFieldsStatement({ ...fix, occurredOn: D20 }, ['occurredOn']),
    ]);
    expect(await app.ask()).toEqual([]);
  });

  it('the newer of two counts on one day moved earlier: nothing is doubled', async () => {
    const app = await countedOn(D25);
    const second = await app.count(90000, D25);
    await app.ask();
    await app.move(D20, second);
    expect(await app.ask()).toEqual([]);
    expect(await app.balance(TODAY)).toBe(90000);
  });

  it('a count moved behind another count', async () => {
    const app = await countedOn(D15);
    const later = await app.count(90000, D25);
    await app.ask();
    await app.move(D10, later);
    expect(await app.ask()).toEqual([]);
    expect(await app.balance(TODAY)).toBe(90000);
  });

  it('a date in the future', async () => {
    const app = await countedOn(D24, [[5000, D23]]);
    await app.client.transaction([
      { sql: "UPDATE entries SET occurred_on = '2027-01-01' WHERE id = ?", params: [app.fix.id] },
    ]);
    expect(await app.ask()).toEqual([]);
  });
});
