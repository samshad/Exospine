// @vitest-environment node
import { type CivilDate, type Entry, type EntryId, type MinorUnits, utcMillis } from '@/domain';
import { afterEach, describe, expect, expectTypeOf, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  ENTRY_COLUMNS,
  ENTRY_EDIT_COLUMNS,
  type EntryEditField,
  type EntryEditFields,
} from '../repositories/entry-columns';
import {
  createEntryStatement,
  getEntry,
  insertEntryWhenStatement,
  updateEntryEditorFieldsStatement,
} from '../repositories/entries-repository';
import { migrate } from '../schema/migrate';
import { saveKeys } from '../save/save-keys';
import { createSaveTracker } from '../save/save-tracker';
import { saveThroughTracker } from '../hooks/save-write';
import { entrySeed } from '../testing/seeds';
import { testEntry } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';

let client: DbClient;

afterEach(async () => {
  await client.close();
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};

const id = (text: string) => text as EntryId;

const FULL_LIST: EntryEditFields = [
  'accountId',
  'categoryId',
  'subcategoryId',
  'kind',
  'direction',
  'amount',
  'currency',
  'occurredOn',
  'timeOfDay',
  'title',
  'note',
  'bookId',
  'equivalentAmount',
  'equivalentCurrency',
  'transferGroup',
];

describe('saving Entries through the Save Tracker', () => {
  it('creates an Entry and reads it back', async () => {
    await open();
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const entry = testEntry({ title: 'Milk', note: 'two litres' });
    await saveThroughTracker(tracker, saveKeys.entry(entry.id), [createEntryStatement(entry)]);
    expect(await getEntry(client, entry.id)).toEqual(entry);
  });

  it('an edit changes only the editor fields and keeps tax, links and the rest', async () => {
    await open();
    const stored = testEntry({
      taxRateId: 'gst',
      taxLabel: 'GST',
      taxRate: 5000 as never,
      taxAmount: 60 as MinorUnits,
      taxIsManual: true,
      loanId: 'loan-1',
      goalId: 'goal-1',
      excludedBudgetIds: ['b1', 'b2'],
      timeOfDay: 3600,
      subcategoryId: 'cat-sub' as never,
      seriesId: 's1',
      createdAt: utcMillis(500),
    });
    await client.transaction(entrySeed([stored]));
    const tracker = createSaveTracker({ client, storage: createMemoryStorage() });
    const edited: Entry = {
      ...stored,
      amount: 999 as MinorUnits,
      title: 'Edited',
      note: 'n',
      direction: 'inflow',
      occurredOn: '2026-11-01' as CivilDate,
      kind: 'transfer',
      bookId: 'book-biz' as never,
      currency: 'USD' as never,
      timeOfDay: 7200,
      subcategoryId: null,
      equivalentAmount: 500 as MinorUnits,
      equivalentCurrency: 'EUR' as never,
      transferGroup: 'grp-1',
      updatedAt: utcMillis(9000),
    };
    // Fields the editor does not show must stay as stored, even if the caller's copy differs.
    const withStaleHidden: Entry = {
      ...edited,
      taxAmount: 1 as MinorUnits,
      loanId: 'other-loan',
      excludedBudgetIds: [],
    };
    await saveThroughTracker(tracker, saveKeys.entry(edited.id), [
      updateEntryEditorFieldsStatement(withStaleHidden, FULL_LIST),
    ]);
    expect(await getEntry(client, stored.id)).toEqual(edited);
  });

  it('an edit writes only its listed fields and keeps a background change as stored', async () => {
    await open();
    const stored = testEntry({ title: 'Milk', note: 'old note', amount: 100 as MinorUnits });
    await client.transaction(entrySeed([stored]));
    // The form opened on `stored`; meanwhile the note and the Equivalent changed in the background.
    await client.transaction([
      {
        sql: `UPDATE entries SET note = 'background', equivalent_amount = 77,
            equivalent_currency = 'EUR' WHERE id = ?`,
        params: [stored.id],
      },
    ]);
    await client.transaction([
      updateEntryEditorFieldsStatement(
        {
          ...stored,
          title: 'Bread',
          amount: 250 as MinorUnits,
          updatedAt: utcMillis(9000),
        },
        ['title', 'amount'],
      ),
    ]);
    expect(await getEntry(client, stored.id)).toMatchObject({
      title: 'Bread',
      amount: 250,
      note: 'background',
      equivalentAmount: 77,
      equivalentCurrency: 'EUR',
    });
  });

  it('an edit writes Amount and Equivalent in one statement, and a refused edit changes neither', async () => {
    await open();
    const stored = testEntry({ amount: 100 as MinorUnits, updatedAt: utcMillis(500) });
    await client.transaction(entrySeed([stored]));
    const edited: Entry = {
      ...stored,
      amount: 300 as MinorUnits,
      equivalentAmount: 210 as MinorUnits,
      equivalentCurrency: 'EUR' as never,
      updatedAt: utcMillis(9000),
    };
    const statement = updateEntryEditorFieldsStatement(edited, FULL_LIST);
    expect(statement.sql.match(/\bamount = \?/g)).toHaveLength(1);
    expect(statement.sql).toContain('equivalent_amount = ?');
    await client.transaction([statement]);
    expect(await getEntry(client, stored.id)).toMatchObject({
      amount: 300,
      equivalentAmount: 210,
      equivalentCurrency: 'EUR',
    });

    const before = await getEntry(client, stored.id);
    await client.transaction([
      {
        sql: "CREATE TRIGGER refuse BEFORE UPDATE ON entries BEGIN SELECT RAISE(ABORT, 'disk full'); END",
        params: [],
      },
    ]);
    await expect(
      client.transaction([
        updateEntryEditorFieldsStatement(
          { ...edited, amount: 999 as MinorUnits, equivalentAmount: 1 as MinorUnits },
          FULL_LIST,
        ),
      ]),
    ).rejects.toThrow();
    expect(await getEntry(client, stored.id)).toEqual(before);
  });

  it('the stamp never goes backwards', async () => {
    await open();
    const stored = testEntry({ updatedAt: utcMillis(5000) });
    await client.transaction(entrySeed([stored]));
    await client.transaction([
      updateEntryEditorFieldsStatement({ ...stored, updatedAt: utcMillis(100) }, ['title']),
    ]);
    expect((await getEntry(client, stored.id))?.updatedAt).toBe(utcMillis(5001));
    await client.transaction([
      updateEntryEditorFieldsStatement({ ...stored, updatedAt: utcMillis(9000) }, ['title']),
    ]);
    expect((await getEntry(client, stored.id))?.updatedAt).toBe(utcMillis(9000));
  });

  it('returns null for an unknown id', async () => {
    await open();
    expect(await getEntry(client, id('nope'))).toBeNull();
  });
});

describe('reading Entries', () => {
  it('skips a stored row it cannot read', async () => {
    await open();
    await client.transaction(entrySeed([testEntry({ id: id('good') })]));
    await client.transaction([
      {
        sql: `INSERT INTO entries (id, direction, amount, currency, occurred_on, kind, created_at, updated_at)
          VALUES ('bad', 'sideways', 1, 'CAD', '2026-12-12', 'standard', 1, 1)`,
      },
    ]);
    expect((await getEntry(client, id('good')))?.id).toBe('good');
    expect(await getEntry(client, id('bad'))).toBeNull();
  });
});

describe('the Entry column maps', () => {
  it('maps every editable field to one stored column, beside the Entry column list', () => {
    const columns: readonly string[] = ENTRY_COLUMNS;
    const mapped = Object.values(ENTRY_EDIT_COLUMNS);
    expect(mapped.every((column) => columns.includes(column))).toBe(true);
    expect(new Set(mapped).size).toBe(mapped.length);
    expect(Object.keys(ENTRY_EDIT_COLUMNS)).toHaveLength(columns.length - 3);
  });

  it('the edit statement takes a non-empty field list only', () => {
    expectTypeOf(updateEntryEditorFieldsStatement).parameter(1).toEqualTypeOf<EntryEditFields>();
    expectTypeOf<readonly []>().not.toExtend<EntryEditFields>();
    expectTypeOf<readonly EntryEditField[]>().not.toExtend<EntryEditFields>();
    expectTypeOf<readonly ['title']>().toExtend<EntryEditFields>();
  });

  it('insertEntryWhenStatement inserts only when the guard holds and the id is free', async () => {
    await open();
    const count = async () =>
      (await client.query<{ n: number }>('SELECT COUNT(*) AS n FROM entries'))[0]?.n;
    const entry = testEntry({ id: id('g1') });
    await client.transaction([insertEntryWhenStatement(entry, { sql: '1 = 0', params: [] })]);
    expect(await count()).toBe(0);
    const open1 = insertEntryWhenStatement(entry, { sql: '1 = 1', params: [] });
    await client.transaction([open1]);
    await client.transaction([open1]);
    expect(await count()).toBe(1);
  });
});
