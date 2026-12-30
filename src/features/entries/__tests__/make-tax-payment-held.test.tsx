/** What "Make it a tax payment" (#706) holds while it or its Undo is not surely stored. */
import { RefusedWriteError, saveKeys, startDatabase, useTaxPaid } from '@/db';
import {
  accountStatement,
  createMemoryClient,
  entrySeed,
  categorySeed,
  createMemoryStorage,
  fixedOwnership,
  testCategory,
  testAccount,
  testEntry,
  wrapperFor,
} from '@/db/testing';
import { taxFilingStatement, testTaxFiling } from '@/db/testing/tax-filing-fixture';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';
import type { AccountId, CategoryId, CivilDate, EntryId, TaxFilingId, UtcMillis } from '@/domain';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { heldEntries } from '@/components/domain/held-entries';
import { heldPayments } from '@/components/domain/held-payments';
import { useMakeTaxPayment } from '../hooks/use-make-tax-payment';

const FILING = 'q1' as TaxFilingId;
const FOOD = 'food' as CategoryId;
const row = testEntry({
  id: 'exp' as EntryId,
  categoryId: FOOD,
  accountId: 'biz' as AccountId,
  occurredOn: '2026-04-28' as CivilDate,
});

async function open() {
  const client = await createMemoryClient();
  const started = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: () => Promise.resolve(client),
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (started.kind !== 'ready') throw new Error('database did not start');
  const { database } = started;
  await database.tracker.write(saveKeys.preference('setup'), [
    ...categorySeed([testCategory({ id: FOOD, name: 'Food', kind: 'expense' })]),
    accountStatement(testAccount({ id: 'biz' as AccountId, name: 'Biz' })),
    taxFilingStatement(
      testTaxFiling(FILING, {
        periodStart: '2026-01-01' as CivilDate,
        periodEnd: '2026-03-31' as CivilDate,
      }),
    ),
    ...entrySeed([row]),
  ]);
  const { result } = renderHook(() => ({ tax: useMakeTaxPayment(), paid: useTaxPaid() }), {
    wrapper: wrapperFor(database),
  });
  await waitFor(() => {
    expect(result.current.paid.data).toBeDefined();
  });
  const works = client.transaction.bind(client);
  return {
    client,
    database,
    works,
    tax: () => result.current.tax,
    /** The next write waits until the returned function is called, then it is saved. */
    hold: () => {
      let open: () => void = () => undefined;
      const gate = new Promise<void>((done) => {
        open = done;
      });
      client.transaction = async (statements) => {
        client.transaction = works;
        await gate;
        await works(statements);
      };
      return () => {
        open();
      };
    },
  };
}

const held = () => [heldPayments.holdsAny([FILING]), heldEntries.holdsAny([row.id])];
const press = { entry: row, filingId: FILING };

describe('the hold of a tax payment (#706)', () => {
  it('takes the filing and the Entry, for the write and for the Undo', async () => {
    const app = await open();
    let release = app.hold();
    const making = app.tax().make(press);
    expect(held()).toEqual([true, true]);
    release();
    const result = await act(() => making);
    expect(held()).toEqual([false, false]);
    if (result.kind !== 'made') throw new Error('not made');

    release = app.hold();
    const undoing = app.tax().undo(result.undo);
    expect(held()).toEqual([true, true]);
    release();
    await act(() => undoing);
    expect(held()).toEqual([false, false]);
  });

  it('ends when the write is refused at the press, and when a kept one is given up', async () => {
    const app = await open();
    const moved = { ...press, entry: { ...row, updatedAt: (row.updatedAt + 1) as UtcMillis } };
    const refused = app.tax().make(moved);
    expect(held()).toEqual([true, true]);
    await expect(act(() => refused)).rejects.toMatchObject({ reason: 'changed' });
    expect(held()).toEqual([false, false]);

    app.client.transaction = () => Promise.reject(new Error('disk full'));
    const making = app.tax().make(press);
    const error: unknown = await act(() => making.catch((caught: unknown) => caught));
    if (!isRetryingSave(error)) throw new Error('not kept');
    expect(held()).toEqual([true, true]);
    app.client.transaction = () => {
      app.client.transaction = app.works;
      const item = { type: 'loan', name: 'x' } as const;
      return Promise.reject(new RefusedWriteError({ code: 'account-gone', item, others: 0 }));
    };
    await act(() =>
      app.database.tracker.write(saveKeys.preference('retry'), [
        { sql: 'DELETE FROM entries WHERE 0' },
      ]),
    );
    expect(await act(() => error.settled)).toBe(false);
    expect(held()).toEqual([false, false]);
  });

  it('keeps the filing of a kept write and Undo until what is paid is read again', async () => {
    const app = await open();
    const read = app.database.client.query.bind(app.database.client);
    /** The read of what is paid waits until the returned function is called. */
    const slowPaid = () => {
      let open: () => void = () => undefined;
      const gate = new Promise<void>((done) => {
        open = done;
      });
      app.database.client.query = async (sql, params) => {
        if (sql.includes('tax_filing_id AS filing')) await gate;
        return read(sql, params);
      };
      return () => {
        open();
      };
    };
    const keptThenStored = async (write: () => Promise<unknown>) => {
      app.client.transaction = () => Promise.reject(new Error('disk full'));
      const error: unknown = await act(() => write().catch((caught: unknown) => caught));
      if (!isRetryingSave(error)) throw new Error('not kept');
      const answer = slowPaid();
      app.client.transaction = app.works;
      await act(() =>
        app.database.tracker.write(saveKeys.preference('retry'), [
          { sql: 'DELETE FROM entries WHERE 0' },
        ]),
      );
      await act(() => new Promise<void>((done) => setTimeout(done, 100)));
      expect(held()[0]).toBe(true);
      answer();
      await act(() => error.settled);
      expect(held()[0]).toBe(false);
    };

    await keptThenStored(() => app.tax().make(press));
    const stored = await app.database.client.query<{ updated_at: number }>(
      "SELECT updated_at FROM entries WHERE id = 'exp'",
    );
    const before = press.entry;
    await keptThenStored(() =>
      app.tax().undo({
        filingId: FILING,
        before,
        after: {
          ...before,
          kind: 'tax-settlement',
          taxFilingId: FILING,
          categoryId: null,
          updatedAt: stored[0]?.updated_at as UtcMillis,
        },
        links: { categories: [], budgets: [] },
      }),
    );
  });
});
