/** A Category Limit is never stored for a Category or Budget that is gone, and never "Saved" (#738). */
import { utcMillis } from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { type LateLimit, useUpsertLimit } from '../hooks/use-budget-limit-writes';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { failReads } from '../testing/fail-reads';
import { wrapperFor } from '../testing/query-wrapper';
import { limitOn, open, source, target } from './category-merge-guard-setup';

const NOT_SAVED = 'Not saved.';

async function openWithLimit() {
  const app = await open();
  const onLate = vi.fn<(late: LateLimit) => void>();
  const { result } = renderHook(() => useUpsertLimit(onLate), {
    wrapper: wrapperFor(app.database),
  });
  const limit = limitOn(source.id, 5000);
  const save = () => result.current.mutateAsync(limit);
  const limits = () =>
    app.db.query<{ category_id: string; limit_amount: number }>(
      'SELECT category_id, limit_amount FROM budget_category_limits',
    );
  return { ...app, onLate, save, limit, limits };
}
type App = Awaited<ReturnType<typeof openWithLimit>>;

const mergeNow = async (app: App) => {
  const built = await mergeCategoryStatements(app.db, source, target, utcMillis(deviceNow()));
  if (!built.ok) throw new Error('refused');
  return built.value;
};

/** Runs `after` once, right after the next batch that writes a limit: before its check. */
function afterTheLimit(app: App, after: () => Promise<readonly Statement[]>) {
  const run = app.db.transaction.bind(app.db);
  let done = false;
  app.db.transaction = async (statements: readonly Statement[]) => {
    await run(statements);
    if (done || !statements[0]?.sql.includes('budget_category_limits')) return;
    done = true;
    await run(await after());
  };
}

/** The next limit batch is stored, and its reply never comes. */
function loseTheAnswer(app: App, between: () => Promise<void> = () => Promise.resolve()) {
  const run = app.db.transaction.bind(app.db);
  let done = false;
  app.db.transaction = async (statements: readonly Statement[]) => {
    await run(statements);
    if (done) return;
    done = true;
    app.db.transaction = run;
    await between();
    throw new Error('the answer was lost');
  };
}

describe('a limit whose Category or Budget is gone', () => {
  it('is not stored, and a kept one is told, when the merge waited before it', async () => {
    const app = await openWithLimit();
    await app.keep(app.mergeCategory);
    await app.keep(app.save);
    await app.storageBack();
    expect(await app.orphanLimits()).toEqual([]);
    expect(app.onLate).toHaveBeenCalledExactlyOnceWith({ kind: 'not-saved', limit: app.limit });
  });

  it.each([
    ['Category', 'DELETE FROM categories WHERE id = ?', source.id],
    ['Budget', 'DELETE FROM budgets WHERE id = ?', 'b-1'],
  ])('is "not saved" for one who waits when the %s is gone', async (_name, sql, id) => {
    const app = await openWithLimit();
    await app.db.transaction([{ sql, params: [id] }]);
    await act(async () => {
      await expect(app.save()).rejects.toThrow(NOT_SAVED);
    });
    expect(await app.limits()).toEqual([]);
    expect(app.database.tracker.getState().unsavedCount).toBe(0);
  });

  it('is "not saved" after a merge that was done before the press', async () => {
    const app = await openWithLimit();
    await act(app.mergeCategory);
    await new Promise((go) => setTimeout(go, 5));
    await act(async () => {
      await expect(app.save()).rejects.toThrow(NOT_SAVED);
    });
  });

  it('is "not saved" too when the Category was stamped ahead of this clock', async () => {
    const app = await openWithLimit();
    await app.db.transaction([
      {
        sql: 'UPDATE categories SET updated_at = 9000000000000 WHERE id = ?',
        params: [source.id],
      },
    ]);
    await act(app.mergeCategory);
    await act(async () => {
      await expect(app.save()).rejects.toThrow(NOT_SAVED);
    });
  });

  it('is "not saved" after a merge that took an earlier limit along', async () => {
    const app = await openWithLimit();
    await act(app.save);
    await act(app.mergeCategory);
    await new Promise((go) => setTimeout(go, 5));
    await act(async () => {
      await expect(app.save()).rejects.toThrow(NOT_SAVED);
    });
  });

  it('is told for each of two presses that waited', async () => {
    const app = await openWithLimit();
    await app.keep(app.mergeCategory);
    await app.keep(app.save);
    await app.keep(app.save);
    await app.storageBack();
    expect(app.onLate).toHaveBeenCalledTimes(2);
  });
});

describe('a limit that was saved is never told as not saved', () => {
  it('lands once after storage refused', async () => {
    const app = await openWithLimit();
    await app.keep(app.save);
    await app.storageBack();
    expect(await app.limits()).toEqual([{ category_id: source.id, limit_amount: 5000 }]);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it('is moved to the target by a merge pressed while it waited', async () => {
    const app = await openWithLimit();
    await app.keep(app.save);
    await act(app.mergeCategory);
    await app.storageBack();
    expect(await app.limits()).toEqual([{ category_id: target.id, limit_amount: 5000 }]);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it.each([
    ['merged away', mergeNow],
    [
      'removed',
      (app: App) =>
        Promise.resolve([
          {
            sql: 'DELETE FROM budget_category_limits WHERE category_id = ?',
            params: [app.limit.categoryId],
          },
        ]),
    ],
  ])('and then %s before its check', async (_name, next) => {
    const app = await openWithLimit();
    afterTheLimit(app, () => next(app));
    await act(async () => {
      await app.save();
    });
    expect(await app.limits()).not.toContainEqual(
      expect.objectContaining({ category_id: source.id }),
    );
  });

  it('when its answer was lost', async () => {
    const app = await openWithLimit();
    loseTheAnswer(app);
    await act(async () => {
      await expect(app.save()).rejects.toThrow('Not saved yet');
    });
    await app.storageBack();
    expect(await app.limits()).toHaveLength(1);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it('when its answer was lost and a merge came before it was sent again', async () => {
    const app = await openWithLimit();
    loseTheAnswer(app, async () => {
      await new Promise((go) => setTimeout(go, 5));
      await app.db.transaction(await mergeNow(app));
    });
    await act(async () => {
      await expect(app.save()).rejects.toThrow('Not saved yet');
    });
    await app.storageBack();
    expect(await app.orphanLimits()).toEqual([]);
    expect(app.onLate).not.toHaveBeenCalled();
  });
});

describe('a limit whose check keeps failing', () => {
  const CHECK = 'SELECT NOT EXISTS (SELECT 1 FROM budget_category_limits';

  it('is neither "Saved" nor "not saved" for one who waits', async () => {
    const app = await openWithLimit();
    failReads(app.db, CHECK, Infinity);
    await act(async () => {
      await expect(app.save()).rejects.toBeInstanceOf(UncheckedSaveError);
    });
    expect(await app.limits()).toHaveLength(1);
  });

  it('tells a kept one that it could not be checked', async () => {
    const app = await openWithLimit();
    await app.keep(app.save);
    failReads(app.db, CHECK, Infinity);
    await app.storageBack();
    await vi.waitFor(
      () => {
        expect(app.onLate).toHaveBeenCalledExactlyOnceWith({ kind: 'unchecked' });
      },
      { timeout: 4000 },
    );
  });
});
