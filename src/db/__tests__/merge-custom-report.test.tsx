/** A merge never puts back an older remembered Custom Report (#738). */
import type { AccountId } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { MAX_PLANS } from '../hooks/plan-if-not-landed';
import {
  getDevicePreference,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { reportStateOf } from '../testing/saved-report-fixture';
import { into, open as openAccounts } from './account-merge-guard-setup';
import { from, open as openCategories, source, target } from './category-merge-guard-setup';

const view = (search: string, over: Parameters<typeof reportStateOf>[0]) =>
  setDevicePreferenceStatement(
    'customReportLast',
    JSON.stringify(reportStateOf({ search, ...over })),
  );
const noView: Statement = {
  sql: `DELETE FROM device_preferences WHERE key = 'customReportLast'`,
};

/** Runs the next of `changes` right before each merge batch, and counts the batches. */
function beforeEachMerge(
  db: { transaction: (statements: readonly Statement[]) => Promise<void> },
  changes: readonly Statement[],
) {
  const run = db.transaction.bind(db);
  const sent = { merges: 0 };
  db.transaction = async (statements) => {
    if (String(statements[0]?.params?.[0]).startsWith('merge:')) {
      const change = changes[sent.merges];
      sent.merges += 1;
      if (change) await run([change]);
    }
    await run(statements);
  };
  return sent;
}

const merges = [
  {
    kind: 'Category',
    open: async () => {
      const app = await openCategories();
      return {
        ...app,
        kind: 'categories',
        gone: source.id as string,
        kept: target.id as string,
        over: (id: string) => ({ categoryIds: [id as typeof source.id] }),
        merge: app.mergeCategory as () => Promise<unknown>,
      };
    },
  },
  {
    kind: 'Account',
    open: async () => {
      const app = await openAccounts();
      return {
        ...app,
        kind: 'accounts',
        gone: from.id as string,
        kept: into.id as string,
        over: (id: string) => ({ accountIds: [id as AccountId] }),
        merge: app.mergeAccounts as () => Promise<unknown>,
      };
    },
  },
];

describe.each(merges)('a $kind merge and the remembered Custom Report', ({ open }) => {
  const stored = async (app: Awaited<ReturnType<typeof open>>) =>
    (await getDevicePreference(app.db, 'customReportLast')) ?? '';

  it('keeps a view changed between its plan and its write, moved to the target', async () => {
    const app = await open();
    await app.db.transaction([view('older', app.over(app.gone))]);
    const sent = beforeEachMerge(app.db, [view('newer', app.over(app.gone))]);
    await act(app.merge);
    expect(sent.merges).toBe(2);
    expect(await stored(app)).toContain('newer');
    expect(await stored(app)).toContain(app.kept);
    expect(await stored(app)).not.toContain(app.gone);
  });

  it('is planned again for a view that was not there at the plan', async () => {
    const app = await open();
    const sent = beforeEachMerge(app.db, [view('newer', app.over(app.gone))]);
    await act(app.merge);
    expect(sent.merges).toBe(2);
    expect(await stored(app)).not.toContain(app.gone);
  });

  it('does not put back a view that was removed after its plan', async () => {
    const app = await open();
    await app.db.transaction([view('older', app.over(app.gone))]);
    const sent = beforeEachMerge(app.db, [noView]);
    await act(app.merge);
    expect(sent.merges).toBe(2);
    expect(await stored(app)).toBe('');
  });

  it('reads the view before the rows, so a change while it plans holds it back', async () => {
    const app = await open();
    await app.db.transaction([view('older', app.over(app.gone))]);
    const read = app.db.query.bind(app.db);
    let changed = false;
    app.db.query = async (sql, params) => {
      const rows = await read(sql, params);
      // The first read of a row, right after the guards.
      if (!changed && sql.includes(`FROM ${app.kind}`) && !sql.includes('COUNT(')) {
        changed = true;
        await app.db.transaction([view('newer', app.over(app.gone))]);
      }
      return rows as never;
    };
    const sent = beforeEachMerge(app.db, []);
    await act(app.merge);
    expect(changed).toBe(true);
    expect(sent.merges).toBe(2);
    expect(await stored(app)).toContain('newer');
    expect(await stored(app)).not.toContain(app.gone);
  });

  it('merges once after one more plan when the view does not name the source', async () => {
    const app = await open();
    const sent = beforeEachMerge(app.db, [view('other', {})]);
    await act(app.merge);
    expect(sent.merges).toBe(2);
    expect(await stored(app)).toContain('other');
  });

  it(`stops after ${String(MAX_PLANS)} plans when the view changes before every one`, async () => {
    const app = await open();
    const changes = Array.from({ length: MAX_PLANS }, (_, n) =>
      view(`v${String(n)}`, app.over(app.gone)),
    );
    const sent = beforeEachMerge(app.db, changes);
    await act(async () => {
      await expect(app.merge()).rejects.toThrow('Not saved.');
    });
    expect(sent.merges).toBe(MAX_PLANS);
    expect(app.database.tracker.getState().unsavedCount).toBe(0);
  });

  it('that waited is planned again over a view changed meanwhile', async () => {
    const app = await open();
    await app.db.transaction([view('older', app.over(app.gone))]);
    await app.keep(app.merge);
    await app.db.transaction([view('newer', app.over(app.gone))]);
    await app.storageBack();
    expect(await stored(app)).toContain('newer');
    expect(await stored(app)).not.toContain(app.gone);
    expect(app.onLate).not.toHaveBeenCalled();
  });
});
