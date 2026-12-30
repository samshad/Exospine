/**
 * Plan §2 "Money-write cases", rows 6 to 9, on two Devices and in both Drive files. When the laptop
 * comes online first, its Auto-payment is uploaded before the phone's change is in Drive, so row 8
 * is then row 9 ("The same, but the Auto-payment was uploaded before").
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  comeOnline,
  expectSettled,
  expectStored,
  goOffline,
  ORDERS,
  type Pair,
  setClock,
  start,
} from './helpers/sync-bills';
import { uploaded } from './helpers/sync-data';
import { createWorld } from './helpers/sync-devices';
import {
  expectRemaining,
  installments,
  loanDevices,
  loanLine,
  recordPayment,
  renameLoan,
  respread,
  waiting,
} from './helpers/sync-installments';

const world = createWorld();
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  world.end();
  vi.useRealTimers();
});

const DAY = '2026-12-12';

/** Both were offline: neither Device file holds the payment of `installment` yet. */
async function expectNotUploaded(pair: Pair, installment: string) {
  for (const device of [pair.phone, pair.laptop]) {
    const file = await uploaded(world.drive, device);
    expect(file.entries.map((row) => row.id)).not.toContain(`${installment}_p`);
  }
}
const line = loanLine;

describe.each(ORDERS)('§2 Installments on two Devices; %s first', (...order) => {
  const [first, second] = order;
  const uploadedFirst = first === 'laptop';

  it('row 6: two Devices auto-pay it offline: one payment, one lower Remaining', async () => {
    const { pair, principal, ids } = await loanDevices(world);
    const [i1 = ''] = ids;
    goOffline(pair);
    setClock(DAY);
    for (const device of [pair.phone, pair.laptop]) {
      await start(device, DAY);
      expect((await waiting(device)).map((row) => row.id)).toEqual(ids.slice(1));
    }
    await expectNotUploaded(pair, i1);
    await comeOnline(pair[first], pair[second]);

    const rows = [principal, `${i1}_p posted 2026-12-05 20000`, ...installments(ids, 1)];
    await expectSettled(world, pair, { rows, gone: [i1], line }, DAY);
    await expectRemaining(pair, 60000, 1);
  });

  it("row 7: $150 paid by a person on the phone beats the laptop's $200 Auto-payment", async () => {
    const { pair, principal, ids } = await loanDevices(world);
    const [i1 = '', i2, i3, i4] = ids;
    goOffline(pair);
    setClock(DAY, '10:00');
    await recordPayment(pair.phone, i1, 15000, DAY);
    setClock(DAY, '11:00');
    await start(pair.laptop, DAY);
    await expectRemaining({ laptop: pair.laptop }, 60000, 1);
    await comeOnline(pair[first], pair[second]);

    // 02 §4.8.7: the $50 short is added to the last waiting Installment.
    const rows = [
      principal,
      `${i1}_p posted 2026-12-12 15000`,
      `${String(i2)} scheduled 2027-01-05 20000`,
      `${String(i3)} scheduled 2027-02-05 20000`,
      `${String(i4)} scheduled 2027-03-05 25000`,
    ];
    await expectSettled(world, pair, { rows, gone: [i1], line }, DAY);
    await expectRemaining(pair, 65000, 1);
  });

  it(`row ${uploadedFirst ? '9 (uploaded before)' : '8 (not uploaded)'}: the phone respreads`, async () => {
    const { pair, principal, ids } = await loanDevices(world);
    const [i1 = ''] = ids;
    goOffline(pair);
    setClock('2026-12-02');
    await respread(pair.phone, '2026-12-20');
    const spread = await waiting(pair.phone);
    expect(spread.map((row) => `${row.occurred_on} ${String(row.amount)}`)).toEqual([
      '2026-12-20 20000',
      '2027-01-20 20000',
      '2027-02-20 20000',
      '2027-03-20 20000',
    ]);
    const made = spread.map(
      (row) => `${row.id} scheduled ${row.occurred_on} ${String(row.amount)}`,
    );
    setClock(DAY);
    await start(pair.laptop, DAY);
    await comeOnline(pair[first], pair[second]);

    const payment = `${i1}_p posted 2026-12-05 20000`;
    const expected = uploadedFirst
      ? { rows: [principal, payment, ...made], gone: ids, line }
      : { rows: [principal, ...made], gone: [...ids, `${i1}_p`], line };
    await expectSettled(world, pair, expected, DAY);
    await expectRemaining(pair, uploadedFirst ? 60000 : 80000, uploadedFirst ? 1 : 0);
  });

  it(`row ${uploadedFirst ? '9 (uploaded before)' : '8 (not uploaded)'}: the phone changes the Installment`, async () => {
    const { pair, principal, ids } = await loanDevices(world);
    const [i1 = ''] = ids;
    goOffline(pair);
    setClock('2026-12-02');
    await renameLoan(pair.phone, 'Car loan');
    const titles = (await waiting(pair.phone)).map((row) => row.title);
    setClock(DAY);
    await start(pair.laptop, DAY);
    await expectNotUploaded(pair, i1);
    await comeOnline(pair[first], pair[second]);

    const paid = [principal, `${i1}_p posted 2026-12-05 20000`, ...installments(ids, 1)];
    if (uploadedFirst) {
      // The payment stays, and the Installment it paid goes.
      await expectSettled(world, pair, { rows: paid, gone: [i1], line }, DAY);
      for (const device of [pair.phone, pair.laptop]) {
        expect((await waiting(device)).map((row) => row.title)).toEqual(titles.slice(1));
      }
      await expectRemaining(pair, 60000, 1);
      return;
    }
    // The phone's Installments stay and the Auto-payment goes; every marker is kept (§3).
    const kept = {
      rows: [principal, ...installments(ids)],
      gone: [i1, `${i1}_p`],
      line,
    };
    await expectStored(world, pair, kept);
    await world.settle();
    await pair.phone.restart();
    await pair.laptop.restart();
    await world.settle();
    await expectStored(world, pair, kept);
    for (const device of [pair.phone, pair.laptop]) {
      expect((await waiting(device)).map((row) => row.title)).toEqual(titles);
    }
    await expectRemaining(pair, 80000, 0);

    // The changed Installment is still due, so the next run pays it, once.
    await start(pair.laptop, DAY);
    await world.settle();
    await expectSettled(world, pair, { rows: paid, gone: [i1, `${i1}_p`], line }, DAY);
    await expectRemaining(pair, 60000, 1);
  });
});
