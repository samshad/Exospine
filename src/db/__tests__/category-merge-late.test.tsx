/** What the person hears of a Category merge that waited, was held back or could not be checked (#738). */
import { utcMillis } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { MAX_PLANS } from '../hooks/plan-if-not-landed';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { failReads } from '../testing/fail-reads';
import { open, other, source, target } from './category-merge-guard-setup';

type App = Awaited<ReturnType<typeof open>>;

const CHECK = 'SELECT deleted_at FROM delete_markers';
const dropTarget: Statement = { sql: 'DELETE FROM categories WHERE id = ?', params: [target.id] };
const dropSource: Statement = { sql: 'DELETE FROM categories WHERE id = ?', params: [source.id] };
const editBudgetRow: Statement = { sql: 'UPDATE budgets SET updated_at = updated_at + 1' };

/** Runs `between` right before each merge batch, at most `times` of them. Counts the batches. */
function beforeEachMerge(app: App, between: readonly Statement[], times: number) {
  const run = app.db.transaction.bind(app.db);
  const sent = { merges: 0 };
  app.db.transaction = async (statements: readonly Statement[]) => {
    if (statements[0]?.params?.[0] === `merge:${source.id}:categories:${source.id}`) {
      sent.merges += 1;
      if (sent.merges <= times) await run(between);
    }
    await run(statements);
  };
  return sent;
}

const merged = async (app: App) => {
  expect(await app.ids()).not.toContain(source.id);
};
/** The source is where it was, nothing was moved to the target, and no marker says otherwise. */
async function notMerged(app: App) {
  expect(await app.ids()).toContain(source.id);
  expect(await app.mergeMarkers()).toEqual([]);
  expect((await app.stored()).budget.includedCategoryIds).toEqual([source.id]);
}

describe('a Category merge that waited', () => {
  it('lands once when storage recovers and says nothing more', async () => {
    const app = await open();
    await app.keep(app.mergeCategory);
    await app.storageBack();
    await merged(app);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it('is planned again when it is held back, and says nothing more', async () => {
    const app = await open();
    await app.keep(app.mergeCategory);
    await app.db.transaction([editBudgetRow]);
    await app.storageBack();
    await merged(app);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it('pressed twice makes one merge', async () => {
    const app = await open();
    await app.keep(app.mergeCategory);
    await app.keep(app.mergeCategory);
    await app.storageBack();
    await merged(app);
    expect(await app.mergeMarkers()).toHaveLength(1);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it('whose answer was lost is sent again and does nothing more', async () => {
    const app = await open();
    const run = app.db.transaction.bind(app.db);
    let after: unknown;
    app.db.transaction = async (statements: readonly Statement[]) => {
      await run(statements);
      if (after !== undefined) return;
      after = await app.snapshot();
      throw new Error('the answer was lost');
    };
    await act(async () => {
      await expect(app.mergeCategory()).rejects.toThrow('Not saved yet');
    });
    await app.storageBack();
    expect(await app.snapshot()).toEqual(after);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it.each([
    ['the target', dropTarget, 'target-missing'],
    ['the source', dropSource, 'source-missing'],
  ])('tells the refusal once when %s is gone, also with the page left', async (_n, gone) => {
    const app = await open();
    await app.keep(app.mergeCategory);
    await app.db.transaction([gone]);
    app.unmount();
    await app.storageBack();
    await vi.waitFor(() => {
      expect(app.onLate).toHaveBeenCalled();
    });
    expect(app.onLate).toHaveBeenCalledOnce();
    expect(app.onLate.mock.calls[0]?.[0].kind).toBe('refused');
    expect(await app.mergeMarkers()).toEqual([]);
    expect((await app.stored()).budget.includedCategoryIds).toEqual([source.id]);
  });

  it('that is held back every time fails as not saved, and nothing stays counted', async () => {
    const app = await open();
    await app.keep(app.mergeCategory);
    const sent = beforeEachMerge(app, [editBudgetRow], Infinity);
    await app.storageBack();
    await vi.waitFor(() => {
      expect(app.onLate).toHaveBeenCalledOnce();
    });
    const [told] = app.onLate.mock.calls[0] ?? [];
    expect(told?.kind === 'error' && told.error.message).toBe('Not saved.');
    expect(sent.merges).toBe(MAX_PLANS);
    await notMerged(app);
    expect(await app.lostAtNextStart()).toBe(0);
  });

  it('tells that it could not be checked', async () => {
    const app = await open();
    await app.keep(app.mergeCategory);
    failReads(app.db, CHECK, Infinity);
    await app.storageBack();
    await vi.waitFor(
      () => {
        expect(app.onLate).toHaveBeenCalledOnce();
      },
      { timeout: 4000 },
    );
    const [told] = app.onLate.mock.calls[0] ?? [];
    expect(told?.kind === 'error' && told.error).toBeInstanceOf(UncheckedSaveError);
  });

  it('is checked and planned again before "Use here" hands over', async () => {
    const app = await open();
    await app.keep(app.mergeCategory);
    await app.db.transaction([editBudgetRow]);
    await act(app.handOver);
    await merged(app);
    expect(await app.lostAtNextStart()).toBe(0);
  });

  it('counts as lost when "Use here" comes while storage still refuses', async () => {
    const app = await open();
    await app.keep(app.mergeCategory);
    app.disk.failing = true;
    await act(app.handOver);
    await notMerged(app);
    // The next tab starts on storage that works again.
    app.disk.failing = false;
    expect(await app.lostAtNextStart()).toBe(1);
  });
});

describe('a Category merge somebody waits on', () => {
  it('is planned again when it is held back', async () => {
    const app = await open();
    const sent = beforeEachMerge(app, [editBudgetRow], 1);
    const result = await act(app.mergeCategory);
    expect(result).toEqual({ kind: 'merged' });
    expect(sent.merges).toBe(2);
    await merged(app);
  });

  it.each([
    ['the target', dropTarget],
    ['the source', dropSource],
  ])('is refused, not merged, when %s went just before it', async (_name, gone) => {
    const app = await open();
    beforeEachMerge(app, [gone], 1);
    const result = await act(app.mergeCategory);
    expect(result.kind).toBe('refused');
    expect(await app.mergeMarkers()).toEqual([]);
  });

  it('is refused, not merged, when a merge into another Category landed first', async () => {
    const app = await open();
    const first = await mergeCategoryStatements(app.db, source, other, utcMillis(1));
    if (!first.ok) throw new Error(first.error);
    beforeEachMerge(app, first.value, 1);
    const result = await act(app.mergeCategory);
    expect(result.kind).toBe('refused');
    expect((await app.stored()).budget.includedCategoryIds).toEqual([other.id]);
  });

  it('says not saved when it was held back and cannot be planned again', async () => {
    const app = await open();
    const sent = beforeEachMerge(app, [editBudgetRow], 1);
    // The first plan reads each of the five tables once.
    failReads(app.db, 'COUNT(*)', Infinity, 5);
    await act(async () => {
      await expect(app.mergeCategory()).rejects.toThrow('Not saved.');
    });
    expect(sent.merges).toBe(1);
    await notMerged(app);
  });

  it('fails as not saved when it is held back every time', async () => {
    const app = await open();
    const sent = beforeEachMerge(app, [editBudgetRow], Infinity);
    await act(async () => {
      await expect(app.mergeCategory()).rejects.toThrow('Not saved.');
    });
    expect(sent.merges).toBe(MAX_PLANS);
    await notMerged(app);
    expect(app.database.tracker.getState().unsavedCount).toBe(0);
    expect(await app.lostAtNextStart()).toBe(0);
  });

  it('says it could not check, not merged, when the check keeps failing', async () => {
    const app = await open();
    failReads(app.db, CHECK, 3);
    await act(async () => {
      await expect(app.mergeCategory()).rejects.toThrow(UncheckedSaveError);
    });
    await merged(app);
  });
});
