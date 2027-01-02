/** QA facts R2-1, 2 and 9: what is stored while Undo is under way is what Undo answers. */
import { type EntryId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import {
  linkAttachmentStatement,
  stampEntryStatement,
} from '../repositories/attachments-repository';
import { links, NEIGHBOUR_LINK } from './helpers/attachment-saves-rows';
import { testAttachment } from './helpers/attachments';
import {
  afterwards,
  book,
  editOf,
  landsFirst,
  next,
  openBills,
  paid,
  rent,
  resolvePress,
  undoPress,
  waiting,
  withNeighbour,
} from './helpers/resolve-beside-undo';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

/** A receipt that arrives on `entryId`, as the late link stores it. */
const receiptOn = (entryId: string) => [
  linkAttachmentStatement(
    testAttachment({ id: 'at-new', entryId: entryId as EntryId, fileName: 'new.jpg' }),
  ),
  stampEntryStatement(entryId as EntryId, utcMillis(Date.now() + 1000)),
];

const BESIDE = [
  {
    what: 'an edit of the paid bill to 50.00',
    statements: () => [editOf('e1', 'amount = 5000')],
    reason: 'changed',
    stored: withNeighbour(paid('e1', { amount: 5000 }), next()),
    linked: [NEIGHBOUR_LINK],
  },
  {
    what: 'a receipt on the next bill',
    statements: () => receiptOn('e1_n1'),
    reason: 'next-has-links',
    stored: withNeighbour(paid(), next()),
    linked: ['e1_n1 new.jpg', NEIGHBOUR_LINK],
  },
];

async function paidBill() {
  const app = await openBills(world, rent());
  const done = await resolvePress(app, 'pay');
  expect(done.error).toBeNull();
  expect(await book(app)).toEqual(withNeighbour(paid(), next()));
  return { app, done: done.answer };
}

describe('Undo of a Mark paid, held back', () => {
  it.each(BESIDE)('by $what: refused, and nothing of it is undone', async (beside) => {
    const { app, done } = await paidBill();
    const first = landsFirst(app, beside.statements);

    const { error, answer } = await undoPress(app, done);

    // The moment: Undo had read and had not written when the other write landed.
    expect(first.found()).toEqual(withNeighbour(paid(), next()));
    expect(first.writes()).toBe(1);
    expect(error).toBeNull();
    expect(answer).toEqual({ undone: 0, refused: [{ reason: beside.reason, count: 1 }] });
    await afterwards(app);
    expect(await book(app)).toEqual(beside.stored);
    expect(await links(app.device)).toEqual(beside.linked);
  });

  it('by nothing (twin): the bill waits again and the next one is gone', async () => {
    const { app, done } = await paidBill();

    const { error, answer } = await undoPress(app, done);

    expect(error).toBeNull();
    expect(answer).toEqual({ undone: 1, refused: [] });
    await afterwards(app);
    expect(await book(app)).toEqual(withNeighbour(waiting()));
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
  });
});

const HELD = [
  {
    what: 'an edit',
    statements: () => [editOf('e2', 'amount = 5000')],
    refused: [{ reason: 'changed', count: 2 }],
    heldPaid: paid('e2', { amount: 5000 }),
    linked: [NEIGHBOUR_LINK],
  },
  {
    what: 'a receipt on its next bill',
    statements: () => receiptOn('e2_n1'),
    refused: [
      { reason: 'changed', count: 1 },
      { reason: 'next-has-links', count: 1 },
    ],
    heldPaid: paid('e2'),
    linked: ['e2_n1 new.jpg', NEIGHBOUR_LINK],
  },
];

describe('Undo of three paid bills', () => {
  it.each(HELD)(
    'one changed before, one held back by $what, one free: only the free one is undone',
    async ({ statements, refused, heldPaid, linked }) => {
      const bills = [rent('e1'), rent('e2'), rent('e3')];
      const app = await openBills(world, ...bills);
      const done = await resolvePress(app, 'pay', bills);
      expect(done.error).toBeNull();
      expect(done.answer?.undo).toHaveLength(3);
      // e1 is edited before Undo is pressed.
      const edit = editOf('e1', 'amount = 5000');
      await app.device.database.client.query(edit.sql, edit.params);
      const first = landsFirst(app, statements);

      const { error, answer } = await undoPress(app, done.answer);

      expect(first.found()).toEqual(
        withNeighbour(
          paid('e1', { amount: 5000 }),
          next('e1'),
          paid('e2'),
          next('e2'),
          paid('e3'),
          next('e3'),
        ),
      );
      expect(error).toBeNull();
      const got = answer as { undone: number; refused: { reason: string; count: number }[] };
      expect(got.undone).toBe(1);
      expect([...got.refused].sort((a, b) => a.reason.localeCompare(b.reason))).toEqual(refused);
      await afterwards(app);
      expect(await book(app)).toEqual(
        withNeighbour(
          paid('e1', { amount: 5000 }),
          next('e1'),
          heldPaid,
          next('e2'),
          waiting('e3'),
        ),
      );
      expect(await links(app.device)).toEqual(linked);
    },
  );
});
