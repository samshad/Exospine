/** An Account merge pressed while an earlier edit still waited to be saved (#738, points 1 and 3). */
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { listAccounts } from '../repositories/accounts-repository';
import { setDevicePreferenceStatement } from '../repositories/device-preferences-repository';
import { budget, edited, from, into, open, third } from './account-merge-guard-setup';

const primary = (id: string) => setDevicePreferenceStatement('primaryAccountId', id);

describe('Account merge after an edit that waited', () => {
  it('a: keeps the new name and amount of the Budget', async () => {
    const app = await open();
    await app.keep(() => app.hooks().editBudget.mutateAsync(edited));
    await act(app.mergeAccounts);
    const { budget: after } = await app.stored();
    expect([after.name, after.amount]).toEqual(['Food', 75000]);
    expect(after.accountIds).toEqual([into.id]);
  });

  it('a: keeps what was added to the lists of the Budget', async () => {
    const app = await open();
    const lists = { accountIds: [from.id, third.id] };
    await app.keep(() => app.hooks().editBudget.mutateAsync({ ...budget, ...lists }));
    await act(app.mergeAccounts);
    expect((await app.stored()).budget.accountIds).toEqual([into.id, third.id]);
  });

  it('b: a Budget whose delete waited is in the bin with the new ids', async () => {
    const app = await open();
    await app.keep(() => app.hooks().removeBudget.mutateAsync({ budgetId: budget.id }));
    await act(app.mergeAccounts);
    const rows = await app.db.query<{ rows_json: string }>(
      'SELECT rows_json FROM recently_deleted',
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.rows_json).not.toContain(from.id);
  });

  // A kept edit of an Account is sent after all else (`turns.ts`); a kept reorder is not.
  it('d: the marker of a merged Account is not older than its last edit', async () => {
    const app = await open();
    // Last edited on a Device whose clock runs ahead.
    await app.db.transaction([
      { sql: 'UPDATE accounts SET updated_at = ? WHERE id = ?', params: [9e12, from.id] },
    ]);
    const current = await listAccounts(app.db);
    const orderedIds = [from.id, ...current.map(({ id }) => id).filter((id) => id !== from.id)];
    await app.keep(() =>
      app.reorderAccounts().mutateAsync({ current, orderedIds: orderedIds.reverse() }),
    );
    await act(app.mergeAccounts);
    const [row] = await app.db.query<{ deleted_at: number }>(
      `SELECT deleted_at FROM delete_markers WHERE table_name = 'accounts' AND row_id = ?`,
      [from.id],
    );
    expect(row?.deleted_at).toBe(9e12 + 2);
  });
});

describe('the Primary Account of a merge that waited', () => {
  const stored = async (app: Awaited<ReturnType<typeof open>>) =>
    (
      await app.db.query<{ value: string }>(
        "SELECT value FROM device_preferences WHERE key = 'primaryAccountId'",
      )
    )[0]?.value;

  it.each([
    ['the source', from.id, into.id],
    ['another Account', third.id, third.id],
  ])('that was %s ends right', async (_name, chosen, after) => {
    const app = await open();
    await app.db.transaction([primary(chosen)]);
    await act(app.mergeAccounts);
    expect(await stored(app)).toBe(after);
  });

  it('keeps a newer choice when the merge is planned again', async () => {
    const app = await open();
    await app.db.transaction([primary(from.id)]);
    await app.keep(app.mergeAccounts);
    await app.db.transaction([primary(third.id), { sql: 'UPDATE budgets SET updated_at = 9' }]);
    await app.storageBack();
    expect(await app.accountIds()).not.toContain(from.id);
    expect(await stored(app)).toBe(third.id);
  });
});
