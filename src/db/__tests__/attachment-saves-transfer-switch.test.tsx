/** M5.5 build plan §6: a switch to a Transfer, and the late link of a Transfer, with Attachments. */
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { isSwitchNotMade } from '../hooks/use-transfer-writes';
import { openSaves } from './helpers/attachment-saves';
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
  expectBackOnFormThenDropped,
  halvesAt,
  pickPhoto,
  shown,
  transferHalves,
} from './helpers/attachment-saves-s2';
import { openStandard, switchToTransfer } from './helpers/attachment-saves-r3';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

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
    const app = await openStandard(world, entry);
    const photo = await pickPhoto(app, up);
    const writes = app.device.disk.writes();
    const landed = ['e1 old.pdf', NEIGHBOUR_LINK];
    const all = [link, ...landed].sort();

    expect(await switchToTransfer(app, entry, photo.id)).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    // Read before the uploads settle: a finished photo is there with the save itself.
    expect(await links(app.device)).toEqual(up ? all : landed);
    expect(await money(app.device)).toEqual([...halves, NEIGHBOUR]);
    photo.release();
    await app.settled();
    // A wrong request to the trash goes out at once; 200 ms is ample.
    await tick(200);
    expect(await money(app.device)).toEqual([...halves, NEIGHBOUR]);
    expect(await links(app.device)).toEqual(all);
    expect(await shown(app.device, 'e1', 'g1')).toEqual(['a.png', 'old.pdf']);
    expect(await shown(app.device, 'e2', 'g1')).toEqual(['a.png', 'old.pdf']);
    expect(await removed(app.device)).toEqual(['at-gone']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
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
      const app = await openStandard(world, OUT);
      const photo = await pickPhoto(app, up);
      await app.device.save('entry:meanwhile', [{ sql, params: [] }]);

      expect(isSwitchNotMade(await switchToTransfer(app, OUT, photo.id))).toBe(true);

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
