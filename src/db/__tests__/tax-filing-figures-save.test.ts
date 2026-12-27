// @vitest-environment node
import {
  type CurrencyCode,
  type FiledFigures,
  type MinorUnits,
  type TaxFiling,
  type TaxFilingId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, expectTypeOf, it } from 'vitest';

import { payloadFromJson } from '../repositories/recently-deleted-payload';
import {
  getUndoItem,
  planRestoreItem,
  restoreStatements,
} from '../repositories/recently-deleted-restore';
import {
  planSaveTaxFiling,
  type SaveTaxFilingInput,
} from '../repositories/tax-filing-save-repository';
import { planUnmarkTaxFiling } from '../repositories/tax-filing-unmark-repository';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { asksFiledReturn, taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

const of = (currency: string, collected: number) => ({
  currency: currency as CurrencyCode,
  collected: collected as MinorUnits,
  paid: 3 as MinorUnits,
  income: 4 as MinorUnits,
  expenses: -5 as MinorUnits,
});
// No decimals, three, and a Custom Currency: all whole Minor Units.
const FIRST: FiledFigures = [of('BHD', 12_345), of('JPY', 500), of('PTS', 7)];
const SECOND: FiledFigures = [of('CAD', 200)];
const filed = testTaxFiling('q3', { filedFigures: FIRST });

let database: Database;
afterEach(() => {
  database.tracker.stop();
});

async function open(...filings: readonly TaxFiling[]) {
  database = await openBinDatabase();
  if (filings.length > 0) await writeBin(database, filings.map(taxFilingStatement));
}

async function save(input: SaveTaxFilingInput) {
  const plan = await planSaveTaxFiling(database.client, input, utcMillis(50));
  if (plan.statements.length > 0) await writeBin(database, plan.statements);
  return plan.result.kind;
}

const kept = async () => (await listTaxFilings(database.client)).map((f) => f.filedFigures);

describe('the kept figures through a save', () => {
  it('stay the first ones when a create is repeated, as after a lost answer', async () => {
    await open();
    expect(await save({ filing: filed, isNew: true })).toBe('saved');
    expect(await save({ filing: { ...filed, filedFigures: SECOND }, isNew: true })).toBe('saved');
    expect(await kept()).toEqual([FIRST]);
  });

  it.each([
    ['null', null],
    ['stale', SECOND],
  ])('stay through an edit whose filing holds %s figures', async (_name, filedFigures) => {
    await open(filed);
    await save({ filing: { ...filed, note: 'By post', filedFigures }, isNew: false });
    expect((await listTaxFilings(database.client))[0]?.note).toBe('By post');
    expect(await kept()).toEqual([FIRST]);
  });

  it('are exactly the new ones after an edit that replaces them, also when repeated', async () => {
    await open(filed);
    const input = { filing: { ...filed, filedFigures: null }, isNew: false };
    await save({ ...input, replaceFigures: SECOND });
    expect(await kept()).toEqual([SECOND]);
    await save({ ...input, replaceFigures: SECOND });
    expect(await kept()).toEqual([SECOND]);
  });

  it('cannot be replaced by null, only by an empty list', async () => {
    await open(filed);
    // Checked by the type check: null would wipe the kept figures.
    expectTypeOf<null>().not.toExtend<SaveTaxFilingInput['replaceFigures']>();
    await save({ filing: filed, isNew: false, replaceFigures: [] });
    expect(await kept()).toEqual([[]]);
  });

  it('are written nowhere when the filing is gone before the save', async () => {
    await open();
    const input = { filing: filed, isNew: false, replaceFigures: SECOND };
    expect(await save(input)).toBe('filing-gone');
    expect(await kept()).toEqual([]);
  });
});

async function unmark() {
  const id = 'q3' as TaxFilingId;
  const plan = await planUnmarkTaxFiling(database.client, id, utcMillis(9000), 'g1');
  await writeBin(database, plan ?? []);
}

const restore = async () => {
  const plan = await planRestoreItem(database.client, 'g1:q3', utcMillis(20_000));
  await writeBin(database, plan.statements);
};

describe('the kept figures through Recently Deleted', () => {
  it.each([
    [
      'Undo',
      async () => {
        const item = await getUndoItem(database.client, 'g1:q3');
        await writeBin(database, restoreStatements(item, utcMillis(20_000)));
      },
    ],
    ['Restore', restore],
  ])('come back with Unmark then %s', async (_name, bringBack) => {
    await open(filed);
    await unmark();
    expect(await kept()).toEqual([]);
    await bringBack();
    expect(await kept()).toEqual([FIRST]);
  });

  /** Changes the stored item of an unmarked filing, as another version or a hand might. */
  async function withItem(change: string) {
    await open(filed);
    await unmark();
    const sql = `UPDATE recently_deleted SET rows_json = ${change} WHERE id = 'g1:q3'`;
    await writeBin(database, [{ sql }]);
    const [row] = await database.client.query<{ rows_json: string }>(
      'SELECT rows_json FROM recently_deleted',
    );
    return row?.rows_json ?? '';
  }

  it('read as null in an item from before them, which still restores', async () => {
    const json = await withItem(`json_remove(rows_json, '$.filing.filedFigures')`);
    expect(json).not.toContain('filedFigures');
    expect(payloadFromJson(json)).not.toBeNull();
    await restore();
    expect(await kept()).toEqual([null]);
  });

  it('read as null when unreadable in the item, and the filing still counts', async () => {
    await withItem(`json_set(rows_json, '$.filing.filedFigures[0].collected', 1.5)`);
    await restore();
    expect(await kept()).toEqual([null]);
    expect(asksFiledReturn(await listTaxFilings(database.client))).toBe(true);
  });
});
