/** A Budget deleted while an edit of it, or of a Category Limit, still waits (#700). */
import { utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { ReadClient, SqlValue } from '../client/db-client';
import { planDeleteBudget } from '../repositories/budget-delete-repository';
import { budget, type DeleteApp, first, open, second, third } from './budget-delete-waits-setup';

const ALL = [
  ['c-1', 100],
  ['c-2', 100],
];
const LINK = "SELECT manual_budget_id AS m FROM entries WHERE id = 'e-1'";

/** Each change of the limits: by this tab, by a second tab, and what it leaves. */
const changes = [
  {
    name: 'changed',
    press: (app: DeleteApp) => app.setLimit(first.id, 900),
    sql: "UPDATE budget_category_limits SET limit_amount = 900 WHERE category_id = 'c-1'",
    left: [
      ['c-1', 900],
      ['c-2', 100],
    ],
  },
  {
    name: 'added',
    press: (app: DeleteApp) => app.setLimit(third.id, 300),
    sql: `INSERT INTO budget_category_limits
      (budget_id, category_id, limit_amount, limit_share, updated_at) VALUES ('b-1', 'c-3', 300, NULL, 2)`,
    left: [...ALL, ['c-3', 300]],
  },
  {
    name: 'taken away',
    press: (app: DeleteApp) => app.dropLimit(second.id),
    sql: "DELETE FROM budget_category_limits WHERE category_id = 'c-2'",
    left: [['c-1', 100]],
  },
];

describe.each(changes)('a Category Limit $name, then the Budget deleted', (change) => {
  it('is binned as the person left it, and Undo brings exactly that back', async () => {
    const app = await open();
    await app.keep(() => change.press(app));
    const itemId = await app.deleted();
    expect(await app.live()).toEqual({ names: [], limits: [] });
    expect(await app.bin()).toEqual([{ name: 'Trip', limits: change.left, manual: ['e-1'] }]);
    await app.undo(itemId);
    expect(await app.live()).toEqual({ names: ['Trip'], limits: change.left });
  });

  it('is binned as a second tab left it between the read and the write', async () => {
    const app = await open();
    app.otherTab(change.sql);
    await app.deleted();
    expect(await app.live()).toEqual({ names: [], limits: [] });
    expect(await app.bin()).toEqual([{ name: 'Trip', limits: change.left, manual: ['e-1'] }]);
  });
});

describe('a Budget deleted while its name still waits', () => {
  it('is binned under the new name', async () => {
    const app = await open();
    await app.keep(() => app.rename('Travel'));
    await app.deleted();
    expect(await app.bin()).toEqual([{ name: 'Travel', limits: ALL, manual: ['e-1'] }]);
    expect(await app.live()).toEqual({ names: [], limits: [] });
  });

  it('keeps the name a second tab wrote between the read and the write', async () => {
    const app = await open();
    app.otherTab("UPDATE budgets SET name = 'Travel'");
    await app.deleted();
    expect(await app.bin()).toEqual([{ name: 'Travel', limits: ALL, manual: ['e-1'] }]);
  });

  it('is binned with both, when the name and a limit wait at once', async () => {
    const app = await open();
    await app.keep(() => app.rename('Travel'));
    await app.keep(() => app.setLimit(first.id, 900));
    await app.deleted();
    expect(await app.bin()).toEqual([
      { name: 'Travel', limits: changes[0]?.left, manual: ['e-1'] },
    ]);
  });

  it('holds the changed limit at a second delete, after an Undo', async () => {
    const app = await open();
    await app.undo(await app.deleted());
    await app.keep(() => app.setLimit(first.id, 900));
    await app.deleted();
    expect(await app.bin()).toEqual([{ name: 'Trip', limits: changes[0]?.left, manual: ['e-1'] }]);
    expect(await app.live()).toEqual({ names: [], limits: [] });
  });
});

/** `getBudget`'s two reads, told apart from the guards' own. */
const BUDGET_READS = [
  ['before', /^SELECT (?!\*).* FROM budgets WHERE id = \?$/s],
  ['after', /FROM budget_category_limits WHERE budget_id = \? ORDER BY category_id$/],
] as const;

describe.each([
  ['name', "UPDATE budgets SET name = 'Travel'", 'Travel', ALL],
  ['limit', changes[0]?.sql ?? '', 'Trip', changes[0]?.left],
])('a %s written between the reads of the plan', (_what, sql, name, limits) => {
  it.each(BUDGET_READS)('holds the delete back, written %s getBudget reads', async (when, read) => {
    const app = await open();
    let written = false;
    const client: ReadClient = {
      query: async <T extends Record<string, SqlValue>>(
        text: string,
        params?: readonly SqlValue[],
      ) => {
        const change = async () => {
          if (written || !read.test(text)) return;
          written = true;
          await app.db.transaction([{ sql }]);
        };
        if (when === 'before') await change();
        const rows = await app.db.query<T>(text, params);
        if (when === 'after') await change();
        return rows;
      },
    };
    const plan = await planDeleteBudget(client, budget.id, utcMillis(Date.now()), 'g-1');
    expect(written).toBe(true);
    await app.db.transaction(plan ?? []);
    expect(await app.live()).toEqual({ names: [name], limits });
    expect(await app.bin()).toEqual([]);
  });
});

describe('a Budget delete with nothing waiting', () => {
  it.each([0, 1, 2])('goes in one write with %i limits, one bin item', async (limits) => {
    const app = await open(limits);
    const write = vi.spyOn(app.database.tracker, 'write');
    await app.deleted();
    expect(write).toHaveBeenCalledOnce();
    expect(await app.live()).toEqual({ names: [], limits: [] });
    expect(await app.bin()).toEqual([
      { name: 'Trip', limits: ALL.slice(0, limits), manual: ['e-1'] },
    ]);
    expect(await app.db.query(LINK)).toEqual([{ m: null }]);
  });

  it('also clears an Entry linked after the read, in one write', async () => {
    const app = await open();
    await app.db.transaction([{ sql: 'UPDATE entries SET manual_budget_id = NULL' }]);
    app.otherTab("UPDATE entries SET manual_budget_id = 'b-1'");
    const write = vi.spyOn(app.database.tracker, 'write');
    await app.deleted();
    expect(write).toHaveBeenCalledOnce();
    expect(await app.db.query(LINK)).toEqual([{ m: null }]);
  });

  it('is not held back by a limit the app cannot read', async () => {
    const app = await open();
    await app.db.transaction([
      { sql: "UPDATE budget_category_limits SET limit_amount = 'x' WHERE category_id = 'c-2'" },
    ]);
    await app.deleted();
    expect((await app.live()).names).toEqual([]);
  });
});

describe('a Budget delete that is sent again, or held back', () => {
  /** Stored, but the answer is lost. */
  const lose = async (app: DeleteApp) => {
    const write = app.db.transaction.bind(app.db);
    app.db.transaction = async (statements) => {
      await write(statements);
      throw new Error('no answer');
    };
    await act(async () => {
      await expect(app.remove()).rejects.toThrow('Not saved yet');
    });
    app.db.transaction = write;
  };

  it('writes nothing more when its answer was lost', async () => {
    const app = await open();
    await lose(app);
    await app.storageBack();
    expect(await app.live()).toEqual({ names: [], limits: [] });
    expect(await app.bin()).toHaveLength(1);
    expect(await app.markers()).toEqual([{ n: 1 }]);
  });

  it('leaves a Budget that was undone before it is sent again', async () => {
    const app = await open();
    await lose(app);
    const [item] = await app.db.query<{ id: string }>('SELECT id FROM recently_deleted');
    await app.undo(item?.id ?? '');
    await app.storageBack();
    expect(await app.live()).toEqual({ names: ['Trip'], limits: ALL });
    expect(await app.bin()).toEqual([]);
  });

  it.each([
    ['name', "UPDATE budgets SET name = name || '!'"],
    ['limit', 'UPDATE budget_category_limits SET limit_amount = limit_amount + 1'],
  ])('says "Not deleted" when the %s changes before each try', async (_what, sql) => {
    const app = await open();
    app.otherTab(sql, 2);
    await act(async () => {
      await expect(app.remove()).rejects.toThrow('Not deleted');
    });
    expect((await app.live()).limits).toHaveLength(2);
    expect(await app.bin()).toEqual([]);
    expect(await app.markers()).toEqual([{ n: 0 }]);
  });
});
