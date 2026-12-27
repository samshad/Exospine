/** Forgive and Respread that the Save Tracker kept: they fit the Loan as it is when they land. */
import type { EntryId } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useDeleteEntry } from '../hooks/use-delete-writes';
import { getEntry } from '../repositories/entries-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { BOTH, expectOnce, said, start, touchLoan } from './forgive-respread-setup';
import { payer } from './installment-race-setup';

const sum = (amounts: readonly number[]) => amounts.reduce((total, one) => total + one, 0);

describe.each(BOTH)('%s', (which) => {
  it('lands once when storage recovers, also on a Loan renamed meanwhile', async () => {
    const s = await start();
    await s.keep(() => s.here.press(which));
    await s.meanwhile(touchLoan());
    await s.flush();
    await expectOnce(s, which);
    expect(s.here.late).toEqual(['done']);
    expect(s.unsaved()).toBe(0);
  });

  it('answer lost: the retry changes nothing and no "not saved" stays', async () => {
    const s = await start();
    await s.loseAnswer(() => s.here.press(which));
    await s.flush();
    await expectOnce(s, which);
    expect(s.here.late).toEqual(['done']);
    expect(s.unsaved()).toBe(0);
  });

  it('Loan deleted meanwhile: nothing is written', async () => {
    const s = await start();
    const other = await s.otherTab();
    await s.keep(() => s.here.press(which));
    await act(() => other.hooks().remove.mutateAsync({ loanId: 'loan-1' as never }));
    await s.flush();
    expect(await s.forgiven()).toEqual([]);
    expect(await s.waiting()).toEqual([]);
    expect(s.here.late).toEqual(['gone']);
    expect(s.unsaved()).toBe(0);
  });

  it('settled meanwhile by the last payment: refused as settled', async () => {
    const s = await start();
    const other = await s.otherTab();
    await s.keep(() => s.here.press(which));
    await act(() => other.pay(100000));
    await s.flush();
    expect(await s.forgiven()).toEqual([]);
    expect(await s.waiting()).toEqual([]);
    expect(s.here.late).toEqual(['settled']);
  });

  it('pressed again, also from a page opened anew, while the first waits: once', async () => {
    const s = await start();
    await s.keep(() => s.here.press(which));
    await s.keep(() => s.here.press(which));
    await s.flush();
    await expectOnce(s, which);
    expect(s.unsaved()).toBe(0);
  });

  it('pressed again while the first is being tried again: once, and the second says why', async () => {
    const s = await start();
    await s.keep(() => s.here.press(which));
    const held: (() => void)[] = [];
    s.disk.held = held;
    await act(async () => {
      const trying = s.database.tracker.flush();
      await waitFor(() => {
        expect(held).toHaveLength(1);
      });
      const second = s.here.press(which);
      // Planned and handed over before the first one lands.
      await new Promise((go) => setTimeout(go, 50));
      s.disk.held = null;
      held[0]?.();
      expect(said(await second)).toBe(which === 'forgive' ? 'settled' : 'already-respread');
      await trying;
    });
    await s.flush();
    await expectOnce(s, which);
    expect(s.unsaved()).toBe(0);
  });

  it('"Use here" while it waits: not written, and told as lost', async () => {
    const s = await start();
    s.disk.failing = true;
    await act(() => expect(s.here.press(which)).rejects.toThrow('Not saved yet'));
    await act(() => s.handOver());
    s.disk.failing = false;
    await act(() => s.database.tracker.flush());
    expect(await s.forgiven()).toEqual([]);
    expect(await s.waiting()).toEqual([25000, 25000, 25000]);
    expect(await s.lostAtNextStart()).toBe(1);
  });
});

it.each([
  ['forgive', 'respread'],
  ['respread', 'forgive'],
] as const)('%s and then %s kept: forgiven once, no Installment waits', async (one, two) => {
  const s = await start();
  await s.keep(() => s.here.press(one));
  await s.keep(() => s.here.press(two));
  await s.flush();
  await expectOnce(s, 'forgive');
  expect(s.unsaved()).toBe(0);
});

it.each([
  ['deleted', 'DELETE FROM entries WHERE id = ?'],
  ['edited', 'UPDATE entries SET amount = 100, updated_at = updated_at + 1 WHERE id = ?'],
])('an Installment %s meanwhile: forgiven once, or respread as it is now', async (how, sql) => {
  for (const which of BOTH) {
    const s = await start();
    await s.keep(() => s.here.press(which));
    await s.meanwhile({ sql, params: [(await s.waitingIds())[0] ?? ''] });
    await s.flush();
    await expectOnce(s, which, how === 'deleted' ? [50000, 50000] : undefined);
  }
});

it.each([
  ['forgive', 'left-changed', [25000, 25000]],
  ['respread', 'done', [37500, 37500]],
] as const)('an Installment paid meanwhile, %s: %s', async (which, late, waiting) => {
  const s = await start();
  await s.keep(() => s.here.press(which));
  const [next] = await s.waitingIds();
  if (next === undefined) throw new Error('fixture');
  const other = payer(await s.tab(), next);
  await act(() => other.press(true));
  await s.flush();
  expect(await s.payments()).toEqual([25000]);
  expect(await s.forgiven()).toEqual([]);
  expect(await s.waiting()).toEqual(waiting);
  expect(s.here.late).toEqual([late]);
  expect(s.unsaved()).toBe(0);
});

describe('beside a payment', () => {
  it.each([true, false])('forgive refuses another amount, payment first=%s', async (payFirst) => {
    const s = await start();
    const presses = [() => s.here.pay(10000), () => s.here.press('forgive')];
    for (const press of payFirst ? presses : presses.reverse()) await s.keep(press);
    await s.flush();
    const [paid, forgiven] = [sum(await s.payments()), sum(await s.forgiven())];
    expect([paid, forgiven]).toEqual(payFirst ? [10000, 0] : [0, 100000]);
    expect(s.here.late).toEqual([payFirst ? 'left-changed' : 'done']);
  });

  it.each([true, false])('respread adds up to what is left, payment first=%s', async (payFirst) => {
    const s = await start();
    const presses = [() => s.here.pay(10000), () => s.here.press('respread')];
    for (const press of payFirst ? presses : presses.reverse()) await s.keep(press);
    await s.flush();
    expect(await s.payments()).toEqual([10000]);
    expect(sum(await s.waiting())).toBe(90000);
    expect(s.here.late).toEqual(['done']);
  });

  it('at once: a dialog that showed another amount forgives nothing', async () => {
    const s = await start();
    expect(said(await act(() => s.here.press('forgive', 90000)))).toBe('left-changed');
    expect(await s.forgiven()).toEqual([]);
  });
});

describe('answer lost, then changed again before the retry', () => {
  it('a deleted forgiveness does not come back', async () => {
    const s = await start();
    await s.loseAnswer(() => s.here.press('forgive'));
    const [row] = await s.db.query<{ id: EntryId }>(
      "SELECT id FROM entries WHERE kind = 'loan-forgiveness'",
    );
    const entry = row === undefined ? null : await getEntry(s.db, row.id);
    if (entry === null) throw new Error('not written');
    const { result } = renderHook(() => useDeleteEntry(), {
      wrapper: wrapperFor(await s.tab()),
    });
    await act(() => result.current.mutateAsync({ entry, categoryName: null }));
    await s.flush();
    expect(await s.forgiven()).toEqual([]);
    expect(s.unsaved()).toBe(0);
  });

  it('a set respread again meanwhile stays the only one', async () => {
    const s = await start();
    await s.loseAnswer(() => s.here.press('respread'));
    await s.meanwhile({
      sql: 'DELETE FROM entries WHERE id = ?',
      params: [(await s.waitingIds())[0] ?? ''],
    });
    const other = await s.otherTab();
    await act(() => other.press('respread'));
    await s.flush();
    expect(await s.waiting()).toEqual([50000, 50000]);
    expect(s.unsaved()).toBe(0);
  });
});
