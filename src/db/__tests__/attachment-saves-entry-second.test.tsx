/**
 * M5.5 build plan §6: a kept save that names a finished photo, followed by a second kept save of
 * the same Entry that does not name that photo (alone, or with another photo).
 */
import { afterEach, describe, expect, it } from 'vitest';

import type { MinorUnits } from '@/domain';

import { openSaves } from './helpers/attachment-saves';
import {
  groceries,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  trashed,
} from './helpers/attachment-saves-rows';
import { heldUpload, stored } from './helpers/attachment-saves-s1';
import { createWorld, tick } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const MONEY_WRITES = /\b(entries|entry_attachments)\b/;
const FINAL_ENTRY = 'e1 posted 6000 outflow default 2026-12-05 -';

describe('second kept save of an Entry that does not name the first save photo', () => {
  it(
    'keeps the first save photo when the second save has no attachments',
    async () => {
      const app = await openSaves(world);
      expect(await app.saveNew(groceries())).toBeNull();
      const first = await heldUpload(app, 'a.png');
      const works = app.device.disk.refuseWrites(MONEY_WRITES);

      expect(
        String(await app.saveEdit('e1', { amount: 5000 as MinorUnits }, { add: [first.id] })),
      ).toContain('Not saved yet');
      first.leave();
      expect(String(await app.saveEdit('e1', { amount: 6000 as MinorUnits }))).toContain(
        'Not saved yet',
      );

      works();
      await app.storageBack();
      await app.settled();

      expect(await stored(app)).toEqual({
        money: [FINAL_ENTRY, NEIGHBOUR],
        links: ['e1 a.png', NEIGHBOUR_LINK],
      });
      expect(app.messages()).toEqual([]);
      expect(app.drive.files().map((file) => file.name)).toEqual(['a.png']);
      expect(trashed(app.drive)).toEqual([]);
      expect(app.drive.calls).not.toContain('trash');
      expect(await removed(app.device)).toEqual([]);

      await tick(2500);
      expect(trashed(app.drive)).toEqual([]);
      expect(app.drive.calls).not.toContain('trash');
      expect(app.messages()).toEqual([]);
    },
    10_000,
  );

  it(
    'keeps both photos when the second save names another photo',
    async () => {
      const app = await openSaves(world);
      expect(await app.saveNew(groceries())).toBeNull();
      const first = await heldUpload(app, 'a.png');
      const works = app.device.disk.refuseWrites(MONEY_WRITES);

      expect(
        String(await app.saveEdit('e1', { amount: 5000 as MinorUnits }, { add: [first.id] })),
      ).toContain('Not saved yet');
      first.leave();

      const second = await heldUpload(app, 'b.png');
      expect(
        String(await app.saveEdit('e1', { amount: 6000 as MinorUnits }, { add: [second.id] })),
      ).toContain('Not saved yet');
      second.leave();

      works();
      await app.storageBack();
      await app.settled();

      expect(await stored(app)).toEqual({
        money: [FINAL_ENTRY, NEIGHBOUR],
        links: ['e1 a.png', 'e1 b.png', NEIGHBOUR_LINK],
      });
      expect(app.messages()).toEqual([]);
      expect(
        app.drive
          .files()
          .map((file) => file.name)
          .sort(),
      ).toEqual(['a.png', 'b.png']);
      expect(trashed(app.drive)).toEqual([]);
      expect(app.drive.calls).not.toContain('trash');
      expect(await removed(app.device)).toEqual([]);

      await tick(2500);
      expect(trashed(app.drive)).toEqual([]);
      expect(app.drive.calls).not.toContain('trash');
      expect(app.messages()).toEqual([]);
    },
    10_000,
  );
});
