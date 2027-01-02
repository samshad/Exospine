/**
 * QA facts R2-1, 6 and 7: a Mark paid or Skip that is sent again beside an edit, and a bill stamped
 * a day ahead of this Device's clock.
 */
import { utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import { links, NEIGHBOUR_LINK } from './helpers/attachment-saves-rows';
import {
  afterwards,
  BILL_WRITE,
  book,
  editOf,
  next,
  openBills,
  paid,
  rent,
  resolvePress,
  skipped,
  stampOf,
  undoPress,
  waiting,
  watchWrites,
  withNeighbour,
} from './helpers/resolve-beside-undo';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const PRESSES = [
  { press: 'Mark paid', action: 'pay', done: paid },
  { press: 'Skip', action: 'skip', done: skipped },
] as const;

describe.each(PRESSES)('$press that has to be sent again', ({ action, done }) => {
  it('answer lost, then the bill is edited to 50.00: the edit stays, one next bill', async () => {
    const app = await openBills(world, rent());
    app.device.disk.failWrite({ done: true, matching: BILL_WRITE });

    const { error } = await resolvePress(app, action);

    expect(String(error)).toContain('Not saved yet');
    // The moment: the write is stored, only its answer is missing.
    expect(await book(app)).toEqual(withNeighbour(done(), next()));
    expect(app.unsaved()).toBe(1);
    const edit = editOf('e1', 'amount = 5000');
    await app.device.database.client.query(edit.sql, edit.params);

    await afterwards(app);

    expect(app.unsaved()).toBe(0);
    expect(await book(app)).toEqual(withNeighbour(done('e1', { amount: 5000 }), next()));
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  });

  it.each([
    {
      what: 'the bill: it keeps waiting with the edit, and there is no next one',
      id: 'e1',
      stored: withNeighbour(waiting('e1', { title: 'Rent' })),
    },
    {
      what: 'another Entry (twin): the kept write lands once',
      id: 'other',
      stored: [done(), next(), 'other Rent posted 777 outflow default 2026-11-03 -'].sort(),
    },
  ])('kept by storage, beside an edit of $what', async ({ id, stored }) => {
    const app = await openBills(world, rent());
    const works = app.device.disk.refuseWrites(BILL_WRITE);

    const { error } = await resolvePress(app, action);

    expect(String(error)).toContain('Not saved yet');
    expect(await book(app)).toEqual(withNeighbour(waiting()));
    expect(app.unsaved()).toBe(1);
    const edit = editOf(id, "title = 'Rent'");
    await app.device.database.client.query(edit.sql, edit.params);
    const writes = watchWrites(app);

    works();
    await afterwards(app);

    // The kept write did reach storage, once, after the edit.
    expect(writes.count()).toBe(1);
    expect(app.unsaved()).toBe(0);
    expect(await book(app)).toEqual(stored);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  });
});

const DAY_MS = 86_400_000;
const aheadBill = () => rent('e1', { updatedAt: utcMillis(Date.now() + DAY_MS) });

describe.each(PRESSES)('$press of a bill stamped a day ahead', ({ action, done }) => {
  async function pressed() {
    const row = aheadBill();
    const app = await openBills(world, row);
    expect(await stampOf(app, 'e1')).toBeGreaterThan(Date.now() + DAY_MS - 60_000);
    const writes = watchWrites(app);
    const result = await resolvePress(app, action, [row]);
    expect(writes.count()).toBe(1);
    return { app, ...result };
  }

  it('lands, and the answer names what is stored', async () => {
    const { app, error, answer } = await pressed();

    expect(error).toBeNull();
    expect(answer).toStrictEqual({ undo: [expect.anything()], settled: [] });
    await afterwards(app);
    expect(await book(app)).toEqual(withNeighbour(done(), next()));
    const [record] = answer?.undo ?? [];
    expect(record?.written).toEqual([{ id: 'e1', updatedAt: await stampOf(app, 'e1') }]);
    expect(record?.next).toEqual([{ id: 'e1_n1', updatedAt: await stampOf(app, 'e1_n1') }]);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  });

  it('and its Undo lands too', async () => {
    const { app, answer } = await pressed();
    // The moment: the resolved bill is still stamped ahead of this Device when Undo is pressed.
    expect(await stampOf(app, 'e1')).toBeGreaterThan(Date.now() + DAY_MS - 60_000);
    const writes = watchWrites(app);

    const undone = await undoPress(app, answer);

    expect(writes.count()).toBe(1);
    expect(undone.error).toBeNull();
    expect(undone.answer).toStrictEqual({ undone: 1, refused: [] });
    await afterwards(app);
    expect(await book(app)).toEqual(withNeighbour(waiting()));
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  });
});
