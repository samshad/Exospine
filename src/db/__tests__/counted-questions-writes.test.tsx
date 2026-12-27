/** #702: how the hook writes the watch, and what a failure leaves. */
import { renderHook } from '@testing-library/react';
import { act } from 'react';
import { describe, expect, it } from 'vitest';

import { useSaveEntry } from '../hooks/use-entries';
import { failReads } from '../testing/fail-reads';
import { wrapperFor } from '../testing/query-wrapper';
import { CHQ, D25, openAnswers, SAV } from './counted-answer-setup';
import { figures, open, watchWrites } from './counted-questions-setup';

describe('writing the watch', () => {
  it('two tabs: written once, nothing overwritten, no loop', async () => {
    const app = await openAnswers();
    await app.count(8000, D25);
    const writes = watchWrites(app);
    const tabs = [open(app), open(app)];
    for (const tab of tabs) await tab.settled();
    for (const tab of tabs) expect(tab.result.current).toEqual([]);
    expect(writes()).toBeLessThanOrEqual(2);
    await app.older();
    for (const tab of tabs) await tab.refresh();
    for (const tab of tabs) expect(figures(tab)).toEqual([[CHQ, 8000, 7500]]);
  });

  it('the text changes under it each time: three tries, then no question', async () => {
    const app = await openAnswers();
    await app.count(8000, D25);
    await app.older(SAV);
    const works = app.client.transaction.bind(app.client);
    let other = 0;
    app.client.transaction = async (statements) => {
      other += 1;
      await works([
        {
          sql: "UPDATE device_preferences SET value = json_set(value, '$.x', ?)",
          params: [other],
        },
      ]);
      await works(statements);
    };
    const view = open(app);
    await view.settled();
    expect(view.result.current).toEqual([]);
    expect(other).toBe(3);
  });

  it('storage refuses, then recovers', async () => {
    const app = await openAnswers();
    await app.count(8000, D25);
    await app.older(SAV);
    app.refuse();
    const view = open(app);
    await view.settled();
    expect(view.result.current).toEqual([]);
    await app.recover();
    await view.refresh();
    expect(figures(view)).toEqual([[SAV, 9000, 8500]]);
    expect(app.database.tracker.getState().unsavedCount).toBe(0);
  });

  it('a kept write of its own never replaces a kept answer', async () => {
    const app = await openAnswers();
    await app.older();
    const asked = await app.question();
    await app.count(8000, D25, app.sav);
    app.refuse();
    await app.acceptKept(app.acceptInput(asked));
    const view = open(app);
    await view.settled();
    await app.recover();
    expect(app.late.map(({ kind }) => kind)).toEqual(['saved']);
    await view.refresh();
    expect(view.result.current).toEqual([]);
  });

  it('a read that fails gives no question, and the next one asks', async () => {
    const app = await openAnswers();
    await app.older();
    failReads(app.database.client, 'WITH counts');
    const view = open(app);
    await view.settled();
    expect(view.result.current).toEqual([]);
    await view.refresh();
    expect(view.result.current).toHaveLength(1);
  });

  it('a save is never held up by the read', async () => {
    const app = await openAnswers();
    const query = app.client.query.bind(app.client);
    app.client.query = (sql, params) =>
      sql.includes('WITH counts') ? new Promise(() => undefined) : query(sql, params);
    open(app);
    const { result } = renderHook(() => useSaveEntry(), { wrapper: wrapperFor(app.database) });
    await act(() =>
      result.current.mutateAsync({
        entry: app.make(100, D25),
        isNew: true,
        learned: null,
        next: [],
      }),
    );
    expect(await app.balance(D25)).toBe(8900);
  });
});
