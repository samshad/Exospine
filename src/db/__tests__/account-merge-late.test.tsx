/** What becomes of an Account merge that waited, was held back or could not be checked (#738). */
import { utcMillis } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { MAX_PLANS } from '../hooks/plan-if-not-landed';
import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { failReads } from '../testing/fail-reads';
import { type AccountApp, from, into, open, third } from './account-merge-guard-setup';

const CHECK = 'SELECT deleted_at FROM delete_markers';
/** Refused because an Account is not there. */
const GONE = { kind: 'refused', refusal: { closedName: null } };
const drop = (id: string): Statement => ({
  sql: 'DELETE FROM accounts WHERE id = ?',
  params: [id],
});
const editBudgetRow: Statement = { sql: 'UPDATE budgets SET updated_at = updated_at + 1' };

/** Runs `between` right before each merge batch, at most `times` of them. Counts the batches. */
function beforeEachMerge(app: AccountApp, between: readonly Statement[], times: number) {
  const run = app.db.transaction.bind(app.db);
  const sent = { merges: 0 };
  app.db.transaction = async (statements: readonly Statement[]) => {
    if (statements[0]?.params?.[0] === `merge:${from.id}:accounts:${from.id}`) {
      sent.merges += 1;
      if (sent.merges <= times) await run(between);
    }
    await run(statements);
  };
  return sent;
}

const merged = async (app: AccountApp) => {
  expect(await app.accountIds()).not.toContain(from.id);
};
/** The source is where it was, nothing was moved, and no marker says otherwise. */
async function notMerged(app: AccountApp) {
  expect(await app.accountIds()).toContain(from.id);
  expect(await app.db.query("SELECT id FROM delete_markers WHERE id LIKE 'merge:%'")).toEqual([]);
  expect(await app.db.query('SELECT id FROM entries WHERE account_id = ?', [from.id])).toEqual([
    { id: 'e-from' },
  ]);
  expect((await app.stored()).budget.accountIds).toEqual([from.id]);
}
const toldError = async (app: AccountApp) => {
  await vi.waitFor(
    () => {
      expect(app.onLate).toHaveBeenCalled();
    },
    { timeout: 4000 },
  );
  expect(app.onLate).toHaveBeenCalledOnce();
  const [told] = app.onLate.mock.calls[0] ?? [];
  return told?.kind === 'error' ? told.error : null;
};

describe('an Account merge that waited', () => {
  it('lands once when storage recovers and says nothing more', async () => {
    const app = await open();
    await app.keep(app.mergeAccounts);
    await app.storageBack();
    await merged(app);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it('is planned again when a row changed meanwhile', async () => {
    const app = await open();
    await app.keep(app.mergeAccounts);
    await app.db.transaction([editBudgetRow]);
    await app.storageBack();
    await merged(app);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it('pressed twice makes one merge', async () => {
    const app = await open();
    await app.keep(app.mergeAccounts);
    await app.keep(app.mergeAccounts);
    await app.storageBack();
    await merged(app);
    expect(
      await app.db.query("SELECT id FROM delete_markers WHERE table_name = 'accounts'"),
    ).toHaveLength(1);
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
      await expect(app.mergeAccounts()).rejects.toThrow('Not saved yet');
    });
    await app.storageBack();
    expect(await app.snapshot()).toEqual(after);
    expect(app.onLate).not.toHaveBeenCalled();
  });

  it.each([
    ['the target', into.id],
    ['the source', from.id],
  ])('tells once that %s is gone, also with the page left', async (_n, id) => {
    const app = await open();
    await app.keep(app.mergeAccounts);
    await app.db.transaction([drop(id)]);
    app.unmountAccounts();
    await app.storageBack();
    expect(await toldError(app)).toBeNull();
    expect(app.onLate.mock.calls[0]?.[0]).toMatchObject(GONE);
    expect(await app.db.query("SELECT id FROM delete_markers WHERE id LIKE 'merge:%'")).toEqual([]);
  });

  it('that is held back every time fails as not saved, and nothing stays counted', async () => {
    const app = await open();
    await app.keep(app.mergeAccounts);
    const sent = beforeEachMerge(app, [editBudgetRow], Infinity);
    await app.storageBack();
    expect((await toldError(app))?.message).toBe('Not saved.');
    expect(sent.merges).toBe(MAX_PLANS);
    await notMerged(app);
    expect(await app.lostAtNextStart()).toBe(0);
  });

  it('tells that it could not be checked', async () => {
    const app = await open();
    await app.keep(app.mergeAccounts);
    failReads(app.db, CHECK, Infinity);
    await app.storageBack();
    expect(await toldError(app)).toBeInstanceOf(UncheckedSaveError);
  });

  it('is checked and planned again before "Use here" hands over', async () => {
    const app = await open();
    await app.keep(app.mergeAccounts);
    await app.db.transaction([editBudgetRow]);
    await act(app.handOver);
    await merged(app);
    expect(await app.lostAtNextStart()).toBe(0);
  });

  it('counts as lost when "Use here" comes while storage still refuses', async () => {
    const app = await open();
    await app.keep(app.mergeAccounts);
    app.disk.failing = true;
    await act(app.handOver);
    await notMerged(app);
    app.disk.failing = false;
    expect(await app.lostAtNextStart()).toBe(1);
  });
});

describe('an Account merge somebody waits on', () => {
  it('is planned again when it is held back', async () => {
    const app = await open();
    const sent = beforeEachMerge(app, [editBudgetRow], 1);
    await act(app.mergeAccounts);
    expect(sent.merges).toBe(2);
    await merged(app);
  });

  it.each([
    ['the target', into.id],
    ['the source', from.id],
  ])('is refused, never "merged", when %s went just before it', async (_name, id) => {
    const app = await open();
    beforeEachMerge(app, [drop(id)], 1);
    await act(async () => {
      await expect(app.mergeAccounts()).resolves.toEqual(GONE);
    });
    expect(await app.db.query("SELECT id FROM delete_markers WHERE id LIKE 'merge:%'")).toEqual([]);
  });

  it('is refused when an Account was gone before the press', async () => {
    const app = await open();
    await app.db.transaction([drop(into.id)]);
    await act(async () => {
      await expect(app.mergeAccounts()).resolves.toEqual(GONE);
    });
    await notMerged(app);
  });

  it('is refused when a merge into another Account landed first', async () => {
    const app = await open();
    const first = await mergeAccountStatements(app.db, from, third, utcMillis(1));
    beforeEachMerge(app, first, 1);
    await act(async () => {
      await expect(app.mergeAccounts()).resolves.toEqual(GONE);
    });
    expect((await app.stored()).budget.accountIds).toEqual([third.id]);
  });

  it('says not saved when it was held back and cannot be planned again', async () => {
    const app = await open();
    const sent = beforeEachMerge(app, [editBudgetRow], 1);
    // The first plan reads each of the four tables once.
    failReads(app.db, 'COUNT(*) ||', Infinity, 4);
    await act(async () => {
      await expect(app.mergeAccounts()).rejects.toThrow('Not saved.');
    });
    expect(sent.merges).toBe(1);
    await notMerged(app);
  });

  it('fails as not saved when it is held back every time', async () => {
    const app = await open();
    const sent = beforeEachMerge(app, [editBudgetRow], Infinity);
    await act(async () => {
      await expect(app.mergeAccounts()).rejects.toThrow('Not saved.');
    });
    expect(sent.merges).toBe(MAX_PLANS);
    await notMerged(app);
    expect(await app.lostAtNextStart()).toBe(0);
  });

  it('says it could not check, not merged, when the check keeps failing', async () => {
    const app = await open();
    failReads(app.db, CHECK, 3);
    await act(async () => {
      await expect(app.mergeAccounts()).rejects.toThrow(UncheckedSaveError);
    });
    await merged(app);
  });
});
