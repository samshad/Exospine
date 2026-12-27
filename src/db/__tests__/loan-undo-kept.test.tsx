/**
 * An Undo of a Loan payment that the Save Tracker kept, while "Use here" is pressed in another tab:
 * the next start counts as lost only what the person did not get.
 */
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import { UNDO_CHECK } from '../testing/fail-reads';
import { payer, setUp } from './installment-race-setup';

const PAID = [[25000], [25000, 25000, 25000]];
const UNDONE = [[], [25000, 25000, 25000, 25000]];

/** Pays 250.00, then presses Undo `times` times while storage refuses writes; storage works again. */
async function keptUndo(times: number) {
  const setup = await setUp();
  const { press, undo } = payer(setup.database, setup.first.id);
  await act(async () => {
    const paid = await press(true);
    if (paid.kind !== 'done') throw new Error('not paid');
    setup.disk.failing = true;
    for (let n = 0; n < times; n += 1) {
      await expect(undo().mutateAsync(paid.undo)).rejects.toThrow('Not saved yet');
    }
  });
  setup.disk.failing = false;
  return {
    ...setup,
    stored: async () => [await setup.payments(), await setup.waiting()],
    /** Another write moves the payment on, so that its Undo is refused. */
    change: () =>
      setup.db.transaction([
        { sql: "UPDATE entries SET updated_at = updated_at + 1 WHERE status = 'posted'" },
      ]),
  };
}

it('pressed twice undoes once, and nothing is lost', async () => {
  const setup = await keptUndo(2);
  await act(() => setup.handOver());
  expect(await setup.stored()).toEqual(UNDONE);
  expect(await setup.lostAtNextStart()).toBe(0);
});

it('held back because a row changed, it is told at the next start', async () => {
  const setup = await keptUndo(1);
  await setup.change();
  await act(() => setup.handOver());
  expect(await setup.stored()).toEqual(PAID);
  expect(await setup.lostAtNextStart()).toBe(1);
});

it('held back while the reason cannot be read, it is told at the next start', async () => {
  const setup = await keptUndo(1);
  await setup.change();
  const { client } = setup.database;
  const query = client.query.bind(client);
  let checked = false;
  client.query = (sql, params) => {
    if (checked) return Promise.reject(new Error('read failed'));
    checked = sql === UNDO_CHECK;
    return query(sql, params);
  };
  await act(() => setup.handOver());
  expect(await setup.stored()).toEqual(PAID);
  expect(await setup.lostAtNextStart()).toBe(1);
});
