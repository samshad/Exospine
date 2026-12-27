/** A kept Kind switch beside a delete, a switch of its main Category, and what a level move takes along (#738). */
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import { type CategoryId, type CivilDate, planLevelMove } from '@/domain';

import type { SqlValue } from '../client/db-client';
import { UNSAVED_KEY } from '../save/save-tracker';
import { binEntry, binned } from '../testing/bin-fixture';
import { categorySeed, savedTitleSeed, testSavedTitle } from '../testing/catalog-fixtures';
import { seedReportsWith } from '../testing/saved-report-fixture';
import { BANK, FEES, filing, openKindSwitch, SALES, toIncome } from './kind-switch-setup';

const OTHER_PERIOD = filing({
  periodStart: '2026-01-01' as CivilDate,
  periodEnd: '2026-03-31' as CivilDate,
});
const CARD = { ...BANK, id: 'card' as CategoryId, name: 'Card', sortOrder: 1 };

const bankToSales = () => {
  const plan = planLevelMove({ categoryId: BANK.id, parentId: SALES.id }, [FEES, BANK, SALES]);
  if (!plan.ok) throw new Error(plan.error);
  return plan.value;
};

it('a filing saved right after the filings were read holds the switch back', async () => {
  const app = await openKindSwitch();
  const query = app.database.client.query.bind(app.database.client);
  let filed = false;
  app.database.client.query = async <Row extends Record<string, SqlValue>>(
    sql: string,
    params?: readonly SqlValue[],
  ) => {
    const rows = await query<Row>(sql, params);
    if (sql.includes('filed_on') && !filed) {
      filed = true;
      await app.works([filing()]);
    }
    return rows;
  };
  const result = await act(() => app.save(toIncome()));
  expect(result.kind).toBe('refused');
  expect(await app.kindOf(FEES.id)).toBe('expense');
});

it('a newer save pressed while the new plan is read is not written over', async () => {
  const app = await openKindSwitch();
  await app.keep(toIncome());
  await app.works([OTHER_PERIOD]);
  const query = app.database.client.query.bind(app.database.client);
  let reads = 0;
  app.database.client.query = async (sql, ...rest) => {
    if (sql.includes('FROM categories')) reads += 1;
    if (sql.includes('FROM categories') && reads === 2) await app.save({ ...FEES, name: 'Costs' });
    return query(sql, ...rest);
  };
  await app.storageBack();
  expect(await app.storage.query("SELECT name, kind FROM categories WHERE id = 'fees'")).toEqual([
    { name: 'Costs', kind: 'expense' },
  ]);
  expect(app.onLate.mock.calls.map(([late]) => late.kind)).toEqual(['failed']);
});

it('held back, and the new plan cannot read: not saved, and the next start would know', async () => {
  const app = await openKindSwitch();
  const counted: (string | null)[] = [];
  const query = app.database.client.query.bind(app.database.client);
  app.disk.write = async (...write) => {
    await app.works([OTHER_PERIOD]);
    await app.works(...write);
    app.database.client.query = (sql, ...rest) => {
      if (!sql.includes('tax_filings')) return query(sql, ...rest);
      counted.push(app.counts.get(UNSAVED_KEY));
      return Promise.reject(new Error('unreadable'));
    };
  };
  await act(() => expect(app.save(toIncome())).rejects.toThrow('Not saved.'));
  expect(counted).toEqual(['1', '1', '1']);
  expect(app.counts.get(UNSAVED_KEY)).toBe('0');
  expect(await app.kindOf(FEES.id)).toBe('expense');
});

it('a Category deleted between the check and the new plan is not "not saved" for ever', async () => {
  const app = await openKindSwitch();
  await app.keep(toIncome());
  await app.works([OTHER_PERIOD]);
  const query = app.database.client.query.bind(app.database.client);
  let reads = 0;
  app.database.client.query = async (sql, ...rest) => {
    if (sql.includes('FROM categories')) reads += 1;
    if (sql.includes('FROM categories') && reads === 3) {
      await app.works([
        { sql: 'DELETE FROM entries' },
        { sql: 'DELETE FROM categories WHERE parent_id IS NOT NULL' },
        { sql: 'DELETE FROM categories' },
      ]);
    }
    return query(sql, ...rest);
  };
  await app.storageBack();
  expect(reads).toBe(3);
  expect(await app.kindOf(FEES.id)).toBeUndefined();
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a level move held back is not taken for written when its main Category took the new Kind first', async () => {
  const app = await openKindSwitch();
  const move = bankToSales();
  await app.keep(move.category, { move });
  await app.keep(toIncome());
  await app.works([OTHER_PERIOD]);
  // The first read is the check of the move: it fails once, so the switch is planned again before it.
  const query = app.database.client.query.bind(app.database.client);
  app.database.client.query = () => {
    app.database.client.query = query;
    return Promise.reject(new Error('unreadable'));
  };
  await app.storageBack();
  expect(
    await app.storage.query("SELECT parent_id, kind FROM categories WHERE id = 'bank'"),
  ).toEqual([{ parent_id: SALES.id, kind: 'income' }]);
  expect(await app.storage.query('SELECT category_id FROM entries')).toEqual([
    { category_id: SALES.id },
  ]);
  expect(app.onLate).not.toHaveBeenCalled();
});

it('a refused save leaves every table as it was: order, Saved Reports and bin items too', async () => {
  const both = { categoryId: FEES.id, subcategoryId: BANK.id };
  const app = await openKindSwitch(
    ...categorySeed([CARD]),
    ...savedTitleSeed([testSavedTitle(both)]),
  );
  await seedReportsWith(app.works, { categoryIds: [FEES.id], subcategoryIds: [BANK.id] });
  await binned(app.database, binEntry('old', both));
  const TABLES = [
    'categories',
    'entries',
    'saved_titles',
    'saved_reports',
    'recently_deleted',
    'device_preferences',
  ];
  const rows = () =>
    Promise.all(TABLES.map((table) => app.storage.query(`SELECT * FROM ${table} ORDER BY 1`)));
  const before = await rows();
  const move = bankToSales();
  await app.keep(
    { ...move.category, name: 'Bank charges' },
    { move, subcategoryOrder: [CARD.id, BANK.id] },
  );
  const kept = app.sent.at(-1) ?? [];
  for (const table of TABLES)
    expect(
      kept.some(({ sql }) => sql.includes(table)),
      table,
    ).toBe(true);
  await app.works([filing()]);
  await app.storageBack();
  expect(app.onLate).toHaveBeenCalledOnce();
  expect(await rows()).toEqual(before);
});
