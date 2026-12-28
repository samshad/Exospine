import { type CivilDate, type MinorUnits, utcMillis } from '@/domain';
import { DeclinedWriteError } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { blockOf, forceTax } from './financed-tax-setup';
import { openRestoreApp, Q2 } from './store-financed-restore-setup';
import { financedLoan, START, STUDIO } from './store-financed-save-setup';

type App = Awaited<ReturnType<typeof openRestoreApp>>;

const WAYS = {
  item: (app: App) => app.restoreItem(),
  'Restore all': (app: App) => app.restoreAll(),
};
const EACH = (['item', 'Restore all'] as const).flatMap((way) =>
  (['sale', 'start'] as const).map((row) => [way, row] as const),
);
const idOf = (app: App, row: 'sale' | 'start') => (row === 'sale' ? 'sale' : app.startId);

/** "Borrow more" of 200.00 on `occurredOn`, made after the start row. */
const borrowedMore = (occurredOn: CivilDate) =>
  entrySeed([
    loanRow('more', financedLoan().id, 'loan-principal', 20000, {
      occurredOn,
      bookId: STUDIO,
      direction: 'inflow',
      accountId: null,
      createdAt: utcMillis(9_000_000_000_000),
    }),
  ]);

describe('Restore of a financed start in a filed period (#710)', () => {
  it.each(EACH)('%s asks for the %s, and "Go back" restores nothing', async (way, row) => {
    const app = await openRestoreApp();
    await app.remove(idOf(app, row));
    const deleted = await app.stored();
    app.ask.mockResolvedValueOnce(false);
    await expect(WAYS[way](app)).rejects.toThrow(DeclinedWriteError);
    expect(await app.stored()).toEqual(deleted);
    expect(await app.asks(() => WAYS[way](app))).toBe(1);
    expect(await app.bin()).toEqual([]);
  });

  it('shows the return as it was once confirmed', async () => {
    const app = await openRestoreApp();
    const before = await blockOf(app.client);
    await app.remove(app.startId);
    expect(await blockOf(app.client)).not.toEqual(before);
    await app.restoreItem();
    const after = await blockOf(app.client);
    expect([after?.figures, after?.labels]).toEqual([before?.figures, before?.labels]);
  });

  it('asks once for a start row and a taxed Entry of the same period', async () => {
    const app = await openRestoreApp();
    await app.remove(app.startId, 'sale');
    expect(await app.asks(app.restoreAll)).toBe(1);
    expect(JSON.stringify(app.ask.mock.lastCall?.[0])).toContain('2 ');
    expect(await app.bin()).toEqual([]);
  });

  it('asks when the start row comes back beside "Borrow more" of the same day', async () => {
    const app = await openRestoreApp();
    await app.write(borrowedMore(START));
    await app.remove(app.startId);
    expect(await app.asks(app.restoreItem)).toBe(1);
  });

  it('brings a start row back before a later "Borrow more", after one question', async () => {
    const app = await openRestoreApp();
    await app.write(borrowedMore('2026-02-01' as CivilDate));
    const before = await blockOf(app.client);
    await app.remove(app.startId);
    const deleted = await app.stored();
    app.ask.mockResolvedValueOnce(false);
    await expect(app.restoreItem()).rejects.toThrow(DeclinedWriteError);
    expect(await app.stored()).toEqual(deleted);
    expect(await app.asks(app.restoreItem)).toBe(1);
    expect(await app.bin()).toEqual([]);
    const after = await blockOf(app.client);
    expect([after?.figures, after?.labels]).toEqual([before?.figures, before?.labels]);
  });

  it('keeps a later "Borrow more" with tax in Recently Deleted, without a question', async () => {
    const app = await openRestoreApp();
    await app.write([...borrowedMore('2026-02-01' as CivilDate), forceTax('more', 2000)]);
    await app.remove('more');
    const deleted = await app.stored();
    const before = app.ask.mock.calls.length;
    expect(await app.restoreItem()).toMatchObject({
      kind: 'refused',
      check: { kind: 'loan-refused', reason: 'tax-not-counted' },
    });
    expect(app.ask.mock.calls.length).toBe(before);
    expect(await app.stored()).toEqual(deleted);
  });

  it('brings a later "Borrow more" without tax back, without a question', async () => {
    const app = await openRestoreApp();
    await app.write(borrowedMore('2026-02-01' as CivilDate));
    await app.remove('more');
    expect(await app.asks(app.restoreItem)).toBe(0);
    expect(await app.bin()).toEqual([]);
    expect((await app.stored()).entries).toContainEqual(expect.objectContaining({ id: 'more' }));
  });

  it('does not ask in a period that is not filed, or without tax', async () => {
    const later = await openRestoreApp(Q2);
    await later.remove(later.startId);
    expect(await later.asks(later.restoreItem)).toBe(0);
    const untaxed = await openRestoreApp();
    await untaxed.write([
      {
        sql: `UPDATE entries SET tax_amount = NULL, tax_rate = NULL WHERE id = ?`,
        params: [untaxed.startId],
      },
    ]);
    await untaxed.remove(untaxed.startId);
    expect(await untaxed.asks(untaxed.restoreItem)).toBe(0);
    expect(await untaxed.bin()).toEqual([]);
  });

  it('still refuses a start row whose Loan is in Recently Deleted, without a question', async () => {
    const app = await openRestoreApp();
    await app.remove(app.startId);
    await app.write([
      ...entrySeed([
        loanRow('paid', financedLoan().id, 'loan-payment', 1000, {
          occurredOn: '2026-05-01' as CivilDate,
          bookId: STUDIO,
        }),
      ]),
      { sql: 'DELETE FROM loans', params: [] },
    ]);
    const before = app.ask.mock.calls.length;
    expect((await app.restoreItem()).kind).toBe('refused');
    expect(app.ask.mock.calls.length).toBe(before);
  });
});

describe('Restore of a whole Loan whose start was filed (#710)', () => {
  it.each(Object.keys(WAYS) as (keyof typeof WAYS)[])('%s asks', async (way) => {
    const app = await openRestoreApp();
    await app.removeLoan();
    const deleted = await app.stored();
    app.ask.mockResolvedValueOnce(false);
    await expect(WAYS[way](app)).rejects.toThrow(DeclinedWriteError);
    expect(await app.stored()).toEqual(deleted);
    expect(await app.asks(() => WAYS[way](app))).toBe(1);
    expect(await app.bin()).toEqual([]);
  });

  it('asks when "Restore both" brings the Loan back with a payment', async () => {
    const app = await openRestoreApp();
    await app.write(
      entrySeed([
        loanRow('paid', financedLoan().id, 'loan-payment', 1000, {
          occurredOn: '2026-05-01' as CivilDate,
          bookId: STUDIO,
          amount: 1000 as MinorUnits,
        }),
      ]),
    );
    await app.remove('paid');
    const [payment] = await app.bin();
    await app.removeLoan();
    const restore = () => act(() => app.result.current.withLoan.mutateAsync(payment?.id ?? 'none'));
    expect(await app.asks(restore)).toBe(1);
    expect(await app.bin()).toEqual([]);
  });

  it('asks for a payment with tax of its own, as an older file can hold one', async () => {
    const app = await openRestoreApp();
    await app.write([
      {
        sql: `UPDATE entries SET tax_amount = NULL, tax_rate = NULL WHERE id = ?`,
        params: [app.startId],
      },
      ...entrySeed([
        loanRow('paid', financedLoan().id, 'loan-payment', 1000, {
          occurredOn: START,
          bookId: STUDIO,
          categoryId: financedLoan().countedCategoryId,
        }),
      ]),
      forceTax('paid', 130),
    ]);
    await app.remove('paid');
    const [payment] = await app.bin();
    await app.removeLoan();
    const restore = () => act(() => app.result.current.withLoan.mutateAsync(payment?.id ?? 'none'));
    expect(await app.asks(restore)).toBe(1);
    expect(await app.bin()).toEqual([]);
    const paid = await app.client.query("SELECT tax_amount FROM entries WHERE id = 'paid'");
    expect(paid).toEqual([{ tax_amount: 130 }]);
  });

  it('does not ask for the Undo of its delete', async () => {
    const app = await openRestoreApp();
    const done = await app.removeLoan();
    if (done.kind !== 'deleted') throw new Error(done.kind);
    const undo = () => act(() => app.result.current.undoLoan.mutateAsync({ itemId: done.itemId }));
    expect(await app.asks(undo)).toBe(0);
    expect(await app.bin()).toEqual([]);
  });
});
