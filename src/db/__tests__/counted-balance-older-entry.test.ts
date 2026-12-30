/**
 * #702: a change dated before a counted day moves it, the app asks, and "Keep balance" brings the
 * counted figure back.
 */
import {
  type CivilDate,
  type CountedQuestion,
  type CurrencyCode,
  payGroup,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { buildImportPlan, detectCsvFormat, encodeEntriesCsv, parseCsvText } from '@/domain/csv';
import { describe, expect, it } from 'vitest';

import { buildCsvImportStatements } from '../repositories/csv-import-repository';
import { updateEntryEditorFieldsStatement } from '../repositories/entries-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { resolutionStatements, stampPlan } from '../repositories/schedule-statements';
import { createTransferStatements } from '../repositories/transfer-statements';
import { testTransfer } from '../testing/entry-fixture';
import { CHQ, D20, D25, openCounted, SAV, TODAY } from './counted-balance-setup';

const COUNTED = 234017;
const date = (value: string) => value as CivilDate;

type App = Awaited<ReturnType<typeof openCounted>>;

const asked = (balanceOnDate: number, counted = COUNTED, accountId = CHQ) =>
  expect.objectContaining({ accountId, date: D25, counted, balanceOnDate }) as CountedQuestion;

/** One question for each Account that moved, then "Keep balance" for each: none is left. */
async function askedAndKept(app: App, expected: readonly CountedQuestion[]) {
  const questions = await app.ask();
  expect(questions).toEqual(expected);
  for (const question of questions) await app.keep(question);
  expect(await app.ask()).toEqual([]);
}

/** Chequing counted as 2,340.17 on 25 December. */
async function counted() {
  const app = await openCounted();
  await app.count(COUNTED, D25);
  await app.ask();
  const shown = async () => [await app.balance(D25), await app.balance(TODAY)];
  return { ...app, shown };
}

describe('a new older Entry', () => {
  it.each(['CAD', 'JPY', 'KWD'])('%s: dated before the starting balance', async (code) => {
    const app = await openCounted(code as CurrencyCode);
    await app.count(COUNTED, D25);
    await app.ask();
    await app.add(app.make(5000, D20));
    const shown = async () => [await app.balance(D25), await app.balance(TODAY)];
    expect(await shown()).toEqual([COUNTED - 5000, COUNTED - 5000]);
    await askedAndKept(app, [asked(COUNTED - 5000)]);
    expect(await shown()).toEqual([COUNTED, COUNTED]);
  });

  // A record, not a fault by itself: the rows do not say whether the money moved before the count.
  it('logged on the counted day, after the count: it lowers that day', async () => {
    const app = await counted();
    await app.add(app.make(5000, D25));
    expect(await app.shown()).toEqual([COUNTED - 5000, COUNTED - 5000]);
    expect(await app.ask()).toEqual([]);
  });

  it('between the first and second of three counts', async () => {
    const app = await openCounted();
    const days = [date('2026-12-05'), date('2026-12-15'), D25] as const;
    await app.count(1000, days[0]);
    await app.count(2000, days[1]);
    await app.count(3000, days[2]);
    await app.ask();
    await app.add(app.make(100, date('2026-12-10')));
    const shown = () => Promise.all(days.map((d) => app.balance(d)));
    expect(await shown()).toEqual([1000, 1900, 2900]);
    await askedAndKept(app, [asked(2900, 3000)]);
    expect(await shown()).toEqual([1000, 1900, 3000]);
  });

  it('counting the middle date again mends it and every later date', async () => {
    const app = await openCounted();
    const days = [date('2026-12-05'), date('2026-12-15'), D25] as const;
    await app.count(1000, days[0]);
    await app.count(2000, days[1]);
    await app.count(3000, days[2]);
    await app.ask();
    await app.add(app.make(100, date('2026-12-10')));
    await app.count(2000, days[1]);
    expect(await Promise.all(days.map((d) => app.balance(d)))).toEqual([1000, 2000, 3000]);
    expect(await app.ask()).toEqual([]);
  });
});

describe('an older Entry that is edited', () => {
  /** An outflow of 50.00 on 20 December, then the count. */
  async function withEntry(on = D20) {
    const app = await openCounted();
    const entry = await app.add(app.make(5000, on));
    await app.count(COUNTED, D25);
    await app.ask();
    return { ...app, entry, shown: async () => [await app.balance(D25), await app.balance(TODAY)] };
  }
  const later = date('2026-12-26');

  // What the save does to the counted day and to today, then to today after "Keep balance".
  it.each([
    ['amount', D20, { amount: 7000 }, -2000, -2000, 0],
    ['date moved after the count', D20, { occurredOn: later }, 5000, 0, -5000],
    ['date moved before the count', later, { occurredOn: D20 }, -5000, -5000, 0],
    ['direction switched', D20, { direction: 'inflow' as const }, 10000, 10000, 0],
  ] as const)('%s', async (_, on, change, onDay, today, kept) => {
    const app = await withEntry(on);
    const next = { ...app.entry, ...change, updatedAt: utcMillis(9000) } as typeof app.entry;
    const [field] = Object.keys(change) as ['amount' | 'occurredOn' | 'direction'];
    await app.client.transaction([updateEntryEditorFieldsStatement(next, [field])]);
    expect(await app.shown()).toEqual([COUNTED + onDay, COUNTED + today]);
    await askedAndKept(app, [asked(COUNTED + onDay)]);
    expect(await app.shown()).toEqual([COUNTED, COUNTED + kept]);
  });

  it('moved to another counted Account: both stay', async () => {
    const app = await withEntry();
    await app.count(10000, D25, app.sav);
    await app.ask();
    const next = { ...app.entry, accountId: SAV, updatedAt: utcMillis(9000) };
    await app.client.transaction([updateEntryEditorFieldsStatement(next, ['accountId'])]);
    const shown = async () => [await app.balance(D25), await app.balance(D25, SAV)];
    expect(await shown()).toEqual([COUNTED + 5000, 5000]);
    await askedAndKept(app, [asked(COUNTED + 5000), asked(5000, 10000, SAV)]);
    expect(await shown()).toEqual([COUNTED, 10000]);
  });

  it('only the title: no change', async () => {
    const app = await withEntry();
    const next = { ...app.entry, title: 'Food', updatedAt: utcMillis(9000) };
    await app.client.transaction([updateEntryEditorFieldsStatement(next, ['title'])]);
    expect(await app.shown()).toEqual([COUNTED, COUNTED]);
    expect(await app.ask()).toEqual([]);
  });

  it('deleted', async () => {
    const app = await withEntry();
    await app.remove(app.entry);
    expect(await app.shown()).toEqual([COUNTED + 5000, COUNTED + 5000]);
    await askedAndKept(app, [asked(COUNTED + 5000)]);
    expect(await app.shown()).toEqual([COUNTED, COUNTED]);
  });

  it('deleted before the count, restored after it', async () => {
    const app = await openCounted();
    const entry = await app.add(app.make(5000, D20));
    const item = await app.remove(entry);
    await app.count(COUNTED, D25);
    await app.ask();
    const plan = await planRestoreItem(app.client, item, utcMillis(9000));
    await app.client.transaction(plan.statements);
    const shown = async () => [await app.balance(D25), await app.balance(TODAY)];
    expect(await shown()).toEqual([COUNTED - 5000, COUNTED - 5000]);
    await askedAndKept(app, [asked(COUNTED - 5000)]);
    expect(await shown()).toEqual([COUNTED, COUNTED]);
  });
});

describe('an older Transfer', () => {
  it.each([
    ['only Chequing counted', false],
    ['both counted', true],
  ])('%s', async (_, both) => {
    const app = await counted();
    if (both) await app.count(10000, D25, app.sav);
    await app.ask();
    const halves = testTransfer('t', CHQ, SAV, {
      amount: app.make(5000, D20).amount,
      occurredOn: D20,
    });
    await app.client.transaction(createTransferStatements(halves));
    const shown = async () => [await app.balance(D25), await app.balance(D25, SAV)];
    expect(await shown()).toEqual([COUNTED - 5000, both ? 15000 : 5000]);
    const savings = both ? [asked(15000, 10000, SAV)] : [];
    await askedAndKept(app, [asked(COUNTED - 5000), ...savings]);
    expect(await shown()).toEqual([COUNTED, both ? 10000 : 5000]);
  });
});

describe('a Scheduled Entry paid late', () => {
  it('paid with a date before the count', async () => {
    const app = await counted();
    const waiting = await app.add(
      app.make(5000, D20, { status: 'scheduled', scheduleKind: 'upcoming', dueOn: D20 }),
    );
    const plan = payGroup([waiting], D20, {
      fallbackId: () => 'n',
      now: utcMillis(9000),
      stamp: 'now',
    });
    const stamped = stampPlan(plan, utcMillis(9000));
    await app.client.transaction(resolutionStatements(stamped, RESOLUTION_FIELDS));
    expect(
      await app.client.query('SELECT status, occurred_on FROM entries WHERE id = ?', [waiting.id]),
    ).toEqual([{ status: 'posted', occurred_on: D20 }]);
    expect(await app.shown()).toEqual([COUNTED - 5000, COUNTED - 5000]);
    await askedAndKept(app, [asked(COUNTED - 5000)]);
    expect(await app.shown()).toEqual([COUNTED, COUNTED]);
  });
});

describe('a CSV import of older rows', () => {
  it('three rows into a counted Account', async () => {
    const app = await counted();
    const rows = [app.make(1000, D20), app.make(2000, D20), app.make(3000, D20)];
    const csv = encodeEntriesCsv(
      rows.map((entry) => ({
        entry,
        account: app.chq,
        category: null,
        subcategory: null,
        book: null,
      })),
    );
    const table = parseCsvText(csv);
    if (!table.ok) throw new Error('unreadable');
    const plan = buildImportPlan({
      table: table.value,
      format: detectCsvFormat(table.value).format,
      existingBooks: [],
      existingAccounts: [app.chq],
      existingCategories: [],
      existingEntryIds: new Set(),
      existingBudgets: [],
      existingGoals: [],
      mainCurrency: 'CAD' as CurrencyCode,
      now: utcMillis(9000),
      generateId: () => 'gen',
    });
    expect(plan.entriesToSave).toHaveLength(3);
    await app.client.transaction(buildCsvImportStatements(plan, utcMillis(9000)));
    expect(await app.shown()).toEqual([COUNTED - 6000, COUNTED - 6000]);
    await askedAndKept(app, [asked(COUNTED - 6000)]);
    expect(await app.shown()).toEqual([COUNTED, COUNTED]);
  });
});
