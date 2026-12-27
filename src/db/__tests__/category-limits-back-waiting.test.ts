// A limit that comes back late, without its Budget, or from an older bin item (#700).
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { utcMillis } from '@/domain';

import { getBinItem } from '../repositories/recently-deleted-repository';
import { restoreStatements } from '../repositories/recently-deleted-restore';
import { writeBin } from '../testing/bin-fixture';
import {
  B1,
  category,
  limitRestoreDatabase,
  limitRow,
  PETS,
  WAYS,
} from './category-limits-back-setup';

const env = limitRestoreDatabase();

const flush = () =>
  act(async () => {
    await env.database.tracker.flush();
    await env.database.tracker.settle(5000);
  });

const inPercent = () => env.count("budgets WHERE id = 'b-1' AND limit_mode = 'percentage'");

/** Deletes Pets and its limit of 300.00, then switches the Budget to Percent. */
async function switchedAway() {
  await env.seed([{ category: PETS, amount: 30000 }]);
  const group = await env.remove(PETS);
  await env.switchTo('percentage');
  return group;
}

describe.each(WAYS)('brought back by %s', (way) => {
  it('converts once when the answer is lost and the write is sent again', async () => {
    const group = await switchedAway();
    const works = env.storage.transaction.bind(env.storage);
    env.storage.transaction = async (writes, options) => {
      env.storage.transaction = works;
      await works(writes, options);
      throw new Error('the answer is lost');
    };
    await act(() => expect(env.press(way, group, PETS)).rejects.toThrow('Not saved yet'));
    await flush();
    expect(await env.limits()).toEqual([limitRow(B1, PETS, undefined, 7500)]);
    expect(await env.inBin()).toBe(0);
  });

  it('is in Percent when it waited while the switch was pressed', async () => {
    await env.seed([{ category: PETS, amount: 30000 }]);
    const group = await env.remove(PETS);
    await env.waits(() => env.press(way, group, PETS));
    // With a change waiting, the switch may be told as not saved yet; the end state counts.
    await env.switchTo('percentage').then(
      () => undefined,
      () => undefined,
    );
    await flush();
    await vi.waitFor(async () => {
      expect(await inPercent()).toBe(1);
      expect(await env.limits()).toEqual([limitRow(B1, PETS, undefined, 7500)]);
    });
  });

  it('comes back without the limit while its Budget is in Recently Deleted', async () => {
    await env.seed([{ category: PETS, amount: 30000 }]);
    const group = await env.remove(PETS);
    const budget = await env.deleteBudget();
    await env.comeBack(way, group, PETS);
    expect(await env.count("categories WHERE id = 'pets'")).toBe(1);
    await act(() => env.hooks.current.restore.mutateAsync({ itemId: budget }));
    expect(await env.count("budgets WHERE id = 'b-1'")).toBe(1);
    expect(await env.limits()).toEqual([]);
  });

  it('comes back without the limit of a Budget that is gone', async () => {
    await env.seed([{ category: PETS, amount: 30000 }]);
    const group = await env.remove(PETS);
    await writeBin(env.database, [{ sql: 'DELETE FROM budgets', params: [] }]);
    await env.comeBack(way, group, PETS);
    expect(await env.count("categories WHERE id = 'pets'")).toBe(1);
    expect(await env.limits()).toEqual([]);
    expect(await env.inBin()).toBe(0);
  });

  it('takes the mode of a Budget that leaves the bin between the read and the write', async () => {
    const group = await switchedAway();
    const item = await getBinItem(env.database.client, await env.deleteBudget());
    if (item === null) throw new Error('no Budget item');
    env.between(restoreStatements(item, utcMillis(Date.now())));
    await env.comeBack(way, group, PETS);
    expect(await inPercent()).toBe(1);
    expect(await env.limits()).toEqual([limitRow(B1, PETS, undefined, 7500)]);
    expect(await env.inBin()).toBe(0);
  });

  it.each([
    ['with its limit as money', [limitRow(B1, PETS, 30000)], [limitRow(B1, PETS, undefined, 7500)]],
    ['without a limits key', undefined, []],
  ])('brings back an item of the bin stored %s', async (_name, limits, expected) => {
    const group = await switchedAway();
    const payload = {
      type: 'category',
      category: category.pets,
      subcategories: [],
      savedTitles: [],
      ...(limits && { limits }),
    };
    await writeBin(env.database, [
      {
        sql: 'UPDATE recently_deleted SET rows_json = ?',
        params: [JSON.stringify(payload)],
      },
    ]);
    await env.comeBack(way, group, PETS);
    expect(await env.count("categories WHERE id = 'pets'")).toBe(1);
    expect(await env.limits()).toEqual(expected);
  });

  it('reads no Budget and writes no limit for a Category without limits', async () => {
    await env.seed([]);
    const group = await env.remove(PETS);
    const reads = vi.spyOn(env.database.client, 'query');
    const writes = vi.spyOn(env.storage, 'transaction');
    await env.comeBack(way, group, PETS);
    const read = reads.mock.calls.map(([sql]) => sql);
    const written = writes.mock.calls.flatMap(([statements]) => statements);
    expect(read.length).toBeGreaterThan(0);
    expect(written.length).toBeGreaterThan(0);
    expect(read.filter((sql) => /\bbudgets\b/.test(sql))).toEqual([]);
    expect(written.filter(({ sql }) => sql.includes('budget'))).toEqual([]);
    expect(await env.count("categories WHERE id = 'pets'")).toBe(1);
  });
});
