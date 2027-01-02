/** M5.5 build plan §6: a switch to a Transfer, and the late link of a Transfer, with Attachments. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { type Entry, type EntryId, standardToTransfer, utcMillis } from '@/domain';

import { isSwitchNotMade } from '../hooks/use-transfer-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import type { EntryEditFields } from '../repositories/entry-columns';
import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  groceries,
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  SAVINGS,
  trashed,
} from './helpers/attachment-saves-rows';
import {
  CASH,
  expectBackOnFormThenDropped,
  halvesAt,
  pickPhoto,
  oldReceipt,
  shown,
  TO_SAVINGS,
  transferHalves,
} from './helpers/attachment-saves-s2';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const SWITCHED: EntryEditFields = ['accountId', 'categoryId', 'kind', 'transferGroup'];

/** The Entry `e1` of $45.00 with two receipts, open to be switched. */
const openStandard = (entry: Entry) =>
  openSaves(world, {
    seed: [createEntryStatement(entry), oldReceipt('old'), oldReceipt('gone')],
  });

/** Switches `entry` to Cash to Savings; one old receipt is removed and the photo added. */
function switchIt(app: Saves, entry: Entry, photo: string) {
  const made = standardToTransfer(entry, {
    pairId: 'e2' as EntryId,
    group: 'g1',
    from: CASH,
    to: TO_SAVINGS,
    amount: { amount: entry.amount, currency: CASH.currency },
    occurredOn: entry.occurredOn,
    timeOfDay: null,
    title: entry.title,
    note: '',
    books: [],
    viewedBook: undefined,
    now: utcMillis(Date.now()),
  });
  if (!made.ok) throw new Error('fixture');
  const updated = made.value.find((half) => half.id === entry.id);
  const created = made.value.find((half) => half.id !== entry.id);
  if (!updated || !created) throw new Error('fixture');
  return app.saveTransfer({
    kind: 'convert',
    updated,
    created,
    next: [],
    fields: SWITCHED,
    attachments: { add: [photo], remove: ['at-gone'] },
  });
}

describe('a Standard Entry switched to a Transfer', () => {
  const OUT = groceries();
  const IN = groceries({ direction: 'inflow', accountId: SAVINGS });
  /** For money in, `e1` stays the half into Savings and `e2` is the out half. */
  const IN_HALVES = [
    'e1 posted 4500 inflow sav 2026-12-05 g1',
    'e2 posted 4500 outflow default 2026-12-05 g1',
  ];

  it.each([
    ['money out, photo up', OUT, true, halvesAt(4500), 'e1 a.png'],
    ['money out, photo going up', OUT, false, halvesAt(4500), 'e1 a.png'],
    ['money in, photo up', IN, true, IN_HALVES, 'e2 a.png'],
    ['money in, photo going up', IN, false, IN_HALVES, 'e2 a.png'],
  ])('%s: on the out half, the old receipt still shown', async (_, entry, up, halves, link) => {
    const app = await openStandard(entry);
    const photo = await pickPhoto(app, up);

    expect(await switchIt(app, entry, photo.id)).toBeNull();

    expect(await money(app.device)).toEqual([...halves, NEIGHBOUR]);
    photo.release();
    await app.settled();
    expect(await money(app.device)).toEqual([...halves, NEIGHBOUR]);
    expect(await links(app.device)).toEqual([link, 'e1 old.pdf', NEIGHBOUR_LINK].sort());
    expect(await shown(app.device, 'e1', 'g1')).toEqual(['a.png', 'old.pdf']);
    expect(await shown(app.device, 'e2', 'g1')).toEqual(['a.png', 'old.pdf']);
    expect(await removed(app.device)).toEqual(['at-gone']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
  });

  const UNPAID =
    "UPDATE entries SET status = 'scheduled', schedule_kind = 'upcoming' WHERE id = 'e1'";
  const DELETED = "DELETE FROM entries WHERE id = 'e1'";
  const WAITING = ['e1 scheduled 4500 outflow default 2026-12-05 -'];

  it.each([
    ['unpaid', UNPAID, WAITING, true],
    ['unpaid', UNPAID, WAITING, false],
    ['deleted', DELETED, [], true],
    ['deleted', DELETED, [], false],
  ])(
    'the Entry was %s meanwhile, case %#: no second half, no link, no removal',
    async (_, sql, left, up) => {
      const app = await openStandard(OUT);
      const photo = await pickPhoto(app, up);
      await app.device.save('entry:meanwhile', [{ sql, params: [] }]);

      expect(isSwitchNotMade(await switchIt(app, OUT, photo.id))).toBe(true);

      await expectBackOnFormThenDropped(app, photo);
      expect(await money(app.device)).toEqual([...left, NEIGHBOUR]);
      expect(await links(app.device)).toEqual(['e1 gone.pdf', 'e1 old.pdf', NEIGHBOUR_LINK]);
      expect(await removed(app.device)).toEqual([]);
    },
  );
});

describe('the late link of a Transfer', () => {
  it.each(['default', 'sav'])(
    'Account "%s" was closed meanwhile: both halves stay, no row, and it is told why',
    async (account) => {
      const app = await openSaves(world);
      const photo = await pickPhoto(app, false);
      expect(
        await app.saveTransfer({
          kind: 'create',
          halves: transferHalves(),
          next: [],
          attachments: { add: [photo.id], remove: [] },
        }),
      ).toBeNull();
      await app.device.save('account:close', [
        { sql: 'UPDATE accounts SET is_closed = 1 WHERE id = ?', params: [account] },
      ]);

      photo.release();
      await app.settled();

      expect(await money(app.device)).toEqual([...halvesAt(4500), NEIGHBOUR]);
      expect(await links(app.device)).toEqual([NEIGHBOUR_LINK]);
      expect(app.messages()).toEqual([
        'The attachment was not added, because its account is closed.',
      ]);
      await waitFor(() => {
        expect(trashed(app.drive)).toEqual(['a.png']);
      });
    },
  );
});
