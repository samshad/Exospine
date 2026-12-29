/** #700: the start entry restored after the Loan's amount changed without it is still its own. */
import { type CivilDate, paymentSide } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useUndoGroup } from '../hooks/use-delete-writes';
import { useLendMore } from '../hooks/use-forgive-respread';
import { wrapperFor } from '../testing/query-wrapper';
import { amountOf, openGoneApp, REFUSED } from './loan-start-gone-setup';
import { financedLoan, START } from './store-financed-save-setup';

const JAN_15 = '2026-01-15' as CivilDate;

type Way = 'restore' | 'undo';

/** 1,150.00 made with its start entry only; deleted, 1,300.00 saved, then the entry is back. */
async function backAfterNewAmount(way: Way) {
  const app = await openGoneApp(financedLoan(), []);
  await app.write([{ sql: "DELETE FROM entries WHERE id = 'paid'" }]);
  const made = await app.client.query(
    'SELECT l.created_at = e.created_at AS same FROM loans l JOIN entries e ON e.loan_id = l.id',
  );
  expect(made).toEqual([{ same: 1 }]);
  await app.deleteStart();
  const changed = financedLoan({ principal: amountOf(130000) });
  expect(await app.save(changed)).toEqual({ kind: 'saved' });
  expect(await app.rows()).toEqual([]);
  if (way === 'restore') {
    expect(await app.restoreStart()).toEqual({ kind: 'restored' });
  } else {
    const [item] = await app.client.query<{ group_id: string }>(
      'SELECT group_id FROM recently_deleted',
    );
    const { result } = renderHook(() => useUndoGroup(), { wrapper: wrapperFor(app.database) });
    await act(() => result.current.mutateAsync(item?.group_id ?? ''));
  }
  expect(await app.rows()).toEqual([{ id: app.startId, amount: 115000, occurred_on: START }]);
  return app;
}

const SAVES = [
  ['a new amount', 140000, START, 'Equipment'],
  ['the amount that is stored on the Loan', 130000, START, 'Equipment'],
  ['only a new Start date', 115000, JAN_15, 'Equipment'],
  ['only a new name', 115000, START, 'Till'],
] as const;

describe.each<Way>(['restore', 'undo'])('the start entry back by %s', (way) => {
  it.each(SAVES)('saves %s on the row and on the Loan', async (_, cents, on, name) => {
    const app = await backAfterNewAmount(way);
    const sent = financedLoan({ name, principal: amountOf(cents) });
    expect(await app.save(sent, undefined, on, app.startId)).toEqual({ kind: 'saved' });
    expect(await app.loanNow()).toMatchObject({ name, principal: cents });
    expect(await app.client.query('SELECT title, amount, occurred_on FROM entries')).toEqual([
      { title: name, amount: cents, occurred_on: on },
    ]);
  });
});

describe('a later entry added by "Borrow more", with the start deleted', () => {
  it('refuses a new amount and date, and a rename leaves both amounts', async () => {
    const app = await openGoneApp(financedLoan(), []);
    const { result } = renderHook(() => useLendMore(), { wrapper: wrapperFor(app.database) });
    const loan = financedLoan();
    const on = '2026-05-15' as CivilDate;
    await act(() =>
      result.current.mutateAsync({
        loanId: loan.id,
        seen: paymentSide(loan),
        amount: 20000,
        date: on,
        accountId: null,
      }),
    );
    await app.deleteStart();
    const [more] = await app.rows();
    const id = more?.id;
    const before = await app.stored();
    const press = (cents: number, startOn = on, name = 'Equipment') =>
      app.save({ ...loan, name, principal: amountOf(cents) }, undefined, startOn, id);
    expect(await press(25000)).toEqual(REFUSED);
    expect(await press(20000, START)).toEqual(REFUSED);
    expect(await app.stored()).toEqual(before);
    expect(await press(20000, on, 'Till')).toEqual({ kind: 'saved' });
    expect(await app.loanNow()).toMatchObject({ name: 'Till', principal: 115000 });
    expect(await app.rows()).toEqual([{ id, amount: 20000, occurred_on: on }]);
  });
});
