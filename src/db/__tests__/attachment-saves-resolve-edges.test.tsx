/**
 * M5.5 build plan §6: Mark paid or Skip with Attachments on a bill settled elsewhere, on a
 * Transfer, and refused for good. The wrong calls: `attachment-saves-resolve-throws`.
 */
import { DEFAULT_ACCOUNT_ID, type EntryId, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { listAttachments } from '../repositories/attachments-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { insertMarkerStatement } from '../repositories/marker-statements';
import { testTransfer } from '../testing/entry-fixture';
import { openSaves } from './helpers/attachment-saves';
import {
  groceries,
  links,
  money,
  removed,
  SAVINGS,
  trashed,
} from './helpers/attachment-saves-rows';
import {
  BILL,
  linked,
  NEXT,
  OLD_RECEIPT,
  planOf,
  seedBill,
  stored,
} from './helpers/attachment-saves-s3';
import { ownerOf } from './helpers/attachment-saves-s1';
import { createWorld } from './helpers/sync-devices';
import { amountOf, day } from './schedule-fixtures';

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('the bill was paid another way before the write', () => {
  it.each(['pay', 'skip'] as const)(
    'a stale %s: that payment stays, the removal is dropped, the photo is linked late',
    async (action) => {
      const app = await openSaves(world, { seed: [seedBill, OLD_RECEIPT] });
      const receipt = await app.upload('a.png');
      const elsewhere = await app.press(({ resolve }) =>
        resolve.mutateAsync({
          plans: [planOf([BILL], 'pay', amountOf(9000))],
          fields: [...RESOLUTION_FIELDS, 'amount'],
        }),
      );
      expect(elsewhere).toBeNull();
      const paid = ['e1 posted 9000 outflow default 2026-12-10 -', NEXT];
      expect(await money(app.device)).toEqual(stored(paid));

      await app.resolve(planOf([BILL], action), 'e1', { add: [receipt], remove: ['at-old'] });
      await app.settled();

      expect(await money(app.device)).toEqual(stored(paid));
      expect(await links(app.device)).toEqual(linked('e1 a.png', 'e1 old.pdf'));
      expect(await removed(app.device)).toEqual([]);
      expect(app.messages()).toEqual([]);
      expect(trashed(app.drive)).toEqual([]);
    },
  );
});

const [out, into] = testTransfer('tg', DEFAULT_ACCOUNT_ID, SAVINGS, {
  status: 'scheduled',
  scheduleKind: 'repeating',
  occurredOn: day('2026-12-05'),
  dueOn: day('2026-12-05'),
  repeatEvery: 1,
  repeatUnit: 'monthly',
  seriesId: 'tg',
  seriesDay: 5,
});

describe('a scheduled Transfer paid from the editor', () => {
  it('four halves, the photo once on the From half and shown for either half', async () => {
    const app = await openSaves(world, {
      seed: [createEntryStatement(out), createEntryStatement(into)],
    });
    const receipt = await app.upload('a.png');

    expect(await app.resolve(planOf([out, into]), 'tg-out', { add: [receipt] })).toBeNull();
    await app.settled();

    expect(await money(app.device)).toEqual(
      stored([
        'tg-in posted 1200 inflow sav 2026-12-10 tg',
        'tg-in_n1 scheduled 1200 inflow sav 2027-01-05 tg_n1',
        'tg-out posted 1200 outflow default 2026-12-10 tg',
        'tg-out_n1 scheduled 1200 outflow default 2027-01-05 tg_n1',
      ]).sort(),
    );
    expect(await links(app.device)).toEqual(linked('tg-out a.png').sort());
    const shown = async (id: string, transferGroup: string) =>
      (
        await listAttachments(app.device.database.client, {
          entryId: id as EntryId,
          transferGroup,
        })
      ).map((row) => row.fileName);
    expect(await shown('tg-out', 'tg')).toEqual(['a.png']);
    expect(await shown('tg-in', 'tg')).toEqual(['a.png']);
    expect(await shown('tg-out_n1', 'tg_n1')).toEqual([]);
  });
});

const E9 = 'e9 posted 4500 outflow default 2026-12-05 -';

describe('refused for good: the Account of the bill was deleted', () => {
  const waiting = 'e1 scheduled 1200 outflow sav 2026-12-05 -';
  const onSavings = { ...BILL, accountId: SAVINGS };

  it.each(['before the press', 'while the save was kept'] as const)(
    '%s: the bill waits, no next one, no link, the photo on the form again',
    async (when) => {
      const app = await openSaves(world, {
        seed: [createEntryStatement(onSavings), OLD_RECEIPT],
      });
      const receipt = await app.upload('a.png');
      // The Account goes just before the next write of the bill.
      const deleteAccount = () => {
        app.device.disk.meanwhile(/entries/i, (client) =>
          client.transaction(
            [
              { sql: "DELETE FROM accounts WHERE id = 'sav'", params: [] },
              insertMarkerStatement({
                id: 'm-sav',
                tableName: 'accounts',
                rowId: SAVINGS,
                deletedAt: utcMillis(50_000),
              }),
            ],
            { unchecked: true },
          ),
        );
      };
      const press = () =>
        app.resolve(planOf([onSavings]), 'e1', { add: [receipt], remove: ['at-old'] });

      if (when === 'before the press') {
        deleteAccount();
        expect(await press()).not.toBeNull();
      } else {
        const works = app.device.disk.refuseWrites(/entries/i);
        expect(String(await press())).toContain('Not saved yet');
        works();
        deleteAccount();
        await app.storageBack();
      }

      await waitFor(() => {
        expect(app.unsaved()).toBe(0);
      });
      expect(app.device.disk.happened()).toBe(true);
      expect(await money(app.device)).toEqual(stored([waiting]));
      expect(await links(app.device)).toEqual(linked('e1 old.pdf'));
      expect(await removed(app.device)).toEqual([]);
      expect(app.stateOf(receipt)).toBe('done');
      await waitFor(() => {
        expect(ownerOf(app, receipt)).toBe('editor');
      });
      expect(trashed(app.drive)).toEqual([]);

      // On the form again: the next Save takes it.
      const next = groceries({ id: 'e9' as EntryId });
      expect(await app.saveNew(next, { add: [receipt] })).toBeNull();
      await app.settled();
      expect(await money(app.device)).toEqual(
        stored(['e1 scheduled 1200 outflow sav 2026-12-05 -', E9]),
      );
      expect(await links(app.device)).toEqual(linked('e1 old.pdf', 'e9 a.png').sort());
    },
  );
});
