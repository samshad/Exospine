import { type CivilDate, utcMillis } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { loanRow } from '../testing/loan-fixture';
import { LOAN } from './loan-action-setup';
import { lent, type LoanApp, openLoanApp, paid } from './undo-loan-setup';

const start = lent('start', 100000);

describe('a start row restored while a lend more row is the start (#710)', () => {
  /** "Borrow more" of `cents` on `day` of December, made after the start row. */
  const after = (id: string, cents: number, day: string, createdAt = 2000) =>
    lent(id, cents, {
      occurredOn: `2026-12-${day}` as CivilDate,
      createdAt: utcMillis(createdAt),
    });

  it.each(['lent', 'borrowed'] as const)('comes back (%s)', async (direction) => {
    const way = direction === 'lent' ? 'outflow' : 'inflow';
    const own = lent('start', 100000, { direction: way });
    const app = await openLoanApp([{ ...after('more', 30000, '10'), direction: way }], {
      direction,
    });
    await app.storage.transaction([
      { sql: `UPDATE entries SET direction = ? WHERE id = 'start'`, params: [way] },
    ]);
    await app.remove(own);
    expect(await app.restoreOne('start')).toEqual({ kind: 'restored' });
    expect(await app.entries()).toEqual(['more', 'start']);
    expect(await app.bin()).toEqual([]);
  });

  it('keeps a lend more row out once the start was moved past it', async () => {
    const more = after('more', 100000, '10');
    const app = await openLoanApp([more]);
    await app.remove(more);
    await app.storage.transaction([
      // Another amount than the Principal, so that only the time it was made keeps `more` out.
      {
        sql: `UPDATE entries SET occurred_on = '2026-12-15', amount = 90000 WHERE id = 'start'`,
        params: [],
      },
    ]);
    const before = await app.stored();
    expect(await app.restoreOne('more')).toMatchObject({ check: { reason: 'before-start' } });
    expect(await app.stored()).toEqual(before);
  });

  it('comes back by "Restore both" when the Loan was deleted after it', async () => {
    const app = await openLoanApp([after('more', 30000, '10')]);
    await app.remove(start);
    await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
    await app.restoreBoth('loan', 'start');
    expect(await app.entries()).toEqual(['more', 'start']);
    expect(await app.bin()).toEqual([]);
  });

  /** Two lend more rows; the start and then the first of them are deleted. */
  async function twoLater() {
    const more = after('more', 30000, '10');
    const app = await openLoanApp([more, after('more2', 20000, '20', 3000)]);
    await app.remove(start);
    await app.removeAs('other', more);
    return app;
  }

  it('comes back before the other deleted row', async () => {
    const app = await twoLater();
    expect(await app.restoreOne('start')).toEqual({ kind: 'restored' });
    expect(await app.restoreOne('more')).toEqual({ kind: 'restored' });
    expect(await app.entries()).toEqual(['more', 'more2', 'start']);
  });

  it('has to come back first when the other row lent another amount', async () => {
    const app = await twoLater();
    const before = await app.stored();
    expect(await app.restoreOne('more')).toMatchObject({ check: { reason: 'before-start' } });
    expect(await app.stored()).toEqual(before);
    expect(await app.restoreOne('start')).toEqual({ kind: 'restored' });
    expect(await app.restoreOne('more')).toEqual({ kind: 'restored' });
  });
});

describe('a lend more row that comes back when no lend row is left', () => {
  const more = lent('more', 30000);

  /** 1,000.00 and 300.00 lent, deleted one after the other; then 1,000.00 is paid. */
  async function bothDeletedThenPaid() {
    const app = await openLoanApp([more]);
    await app.removeAs('first', start);
    await app.remove(more);
    await app.add(paid('new', 100000));
    return app;
  }

  it('is refused by Undo when less would be lent than is paid', async () => {
    const app = await bothDeletedThenPaid();
    const before = await app.stored();
    await expect(app.undo()).rejects.toMatchObject({ refusal: 'below-limit', items: 1 });
    expect(await app.stored()).toEqual(before);
  });

  it('is refused by Restore all when less would be lent than is paid', async () => {
    const app = await bothDeletedThenPaid();
    const before = await app.stored();
    expect(await app.restoreAll()).toEqual({ restored: 0, kept: 1 });
    expect(await app.stored()).toEqual(before);
  });

  it('is refused by the single Restore when less would be lent than is paid', async () => {
    const app = await bothDeletedThenPaid();
    const before = await app.stored();
    expect(await app.restoreOne('more')).toEqual({
      kind: 'refused',
      check: { kind: 'loan-refused', reason: 'below-limit' },
    });
    expect(await app.stored()).toEqual(before);
  });

  it('comes back together with the start row', async () => {
    const app = await openLoanApp([more]);
    await app.remove(more, start);
    await app.add(paid('new', 100000));
    await app.undo();
    expect(await app.entries()).toEqual(['more', 'new', 'start']);
    expect(await app.bin()).toEqual([]);
  });

  it('comes back after a refusal once the start row is back', async () => {
    const app = await bothDeletedThenPaid();
    await expect(app.undo()).rejects.toMatchObject({ refusal: 'below-limit' });
    expect(await app.restoreOne('start')).toEqual({ kind: 'restored' });
    expect(await app.restoreOne('more')).toEqual({ kind: 'restored' });
    expect(await app.entries()).toEqual(['more', 'new', 'start']);
  });

  it('comes back when nothing changed since the delete', async () => {
    const app = await openLoanApp([more, paid('all', 130000)]);
    await app.remove(more, start);
    await app.undo();
    expect(await app.entries()).toEqual(['all', 'more', 'start']);
  });

  /** 1,000.00 and `cents` lent, 1,500.00 paid: right before the lend rows are deleted. */
  async function paidMoreThanStart(cents: number) {
    const second = lent('more', cents);
    return { second, app: await openLoanApp([second, paid('early', 150000)]) };
  }

  /** Both lend rows are live, `lentNow` in all, and nothing is left in Recently Deleted. */
  async function expectAllBack(app: LoanApp, lentNow: number) {
    expect(await app.entries()).toEqual(['early', 'more', 'start']);
    expect(await app.bin()).toEqual([]);
    const sums = `SELECT kind, SUM(amount) AS total FROM entries GROUP BY kind ORDER BY kind`;
    expect(await app.storage.query(sums)).toEqual([
      { kind: 'loan-payment', total: 150000 },
      { kind: 'loan-principal', total: lentNow },
    ]);
  }

  it('lets the start row back by Undo when nothing changed since, and then the other', async () => {
    const { app, second } = await paidMoreThanStart(100000);
    await app.removeAs('first', second);
    await app.remove(start);
    await app.undo();
    expect(await app.restoreOne('more')).toEqual({ kind: 'restored' });
    await expectAllBack(app, 200000);
  });

  it('comes back one by one after two deletes when nothing changed since', async () => {
    const { app, second } = await paidMoreThanStart(100000);
    await app.removeAs('first', second);
    await app.remove(start);
    expect(await app.restoreOne('start')).toEqual({ kind: 'restored' });
    expect(await app.restoreOne('more')).toEqual({ kind: 'restored' });
    await expectAllBack(app, 200000);
  });

  it('comes back one by one after one delete of both when nothing changed since', async () => {
    const { app, second } = await paidMoreThanStart(100000);
    await app.remove(start, second);
    expect(await app.restoreOne('start')).toEqual({ kind: 'restored' });
    expect(await app.restoreOne('more')).toEqual({ kind: 'restored' });
    await expectAllBack(app, 200000);
  });

  it('waits for the start row when it lends less than the Loan and less than is paid', async () => {
    const { app, second } = await paidMoreThanStart(80000);
    await app.removeAs('first', start);
    await app.remove(second);
    const before = await app.stored();
    expect(await app.restoreOne('more')).toMatchObject({ check: { reason: 'below-limit' } });
    expect(await app.stored()).toEqual(before);
    expect(await app.restoreOne('start')).toEqual({ kind: 'restored' });
    expect(await app.restoreOne('more')).toEqual({ kind: 'restored' });
    await expectAllBack(app, 180000);
  });

  it('is refused by Undo when less would be lent than is forgiven', async () => {
    const app = await openLoanApp([more]);
    await app.removeAs('first', start);
    await app.remove(more);
    await app.add(loanRow('forgiven', LOAN, 'loan-forgiveness', 100000));
    const before = await app.stored();
    await expect(app.undo()).rejects.toMatchObject({ refusal: 'below-limit', items: 1 });
    expect(await app.stored()).toEqual(before);
  });

  it('leaves the payments of its group checked against the Loan as it is stored', async () => {
    const fits = paid('fits', 40000);
    const tooMuch = paid('too-much', 50000);
    const app = await openLoanApp([more, fits, tooMuch]);
    await app.removeAs('first', start);
    await app.remove(more, fits, tooMuch);
    // The Loan's own 1,000.00 counts, so 400.00 is left.
    await app.add(paid('new', 60000));
    expect(await app.restoreAll()).toEqual({ restored: 1, kept: 2 });
    expect(await app.entries()).toEqual(['fits', 'new']);
    expect(await app.bin()).toEqual(['more', 'start', 'too-much']);
  });
});
