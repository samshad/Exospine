/**
 * M5.5 build plan §6: Mark paid or Skip with Attachments on a bill settled elsewhere, on a
 * Transfer, called wrongly, and refused for good.
 */
import {
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  loanStepOf,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { listAttachments } from '../repositories/attachments-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { insertMarkerStatement } from '../repositories/marker-statements';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { testTransfer } from '../testing/entry-fixture';
import { testLoan } from '../testing/loan-fixture';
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
  WAITING,
} from './helpers/attachment-saves-s3';
import { createWorld } from './helpers/sync-devices';
import { date, INSTALLMENTS } from './loan-action-setup';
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

describe('a call that must throw', () => {
  const loan = createLoanStatements(
    testLoan(INSTALLMENTS),
    date('2026-12-01'),
    (() => {
      let n = 0;
      return () => `s${String((n += 1))}` as EntryId;
    })(),
    utcMillis(1),
  );

  it.each(['with an Installment of a Loan', 'for a row that is not in the plan'] as const)(
    '%s: an error, nothing written, the photo still on the form',
    async (how) => {
      const app = await openSaves(world, { seed: [seedBill, ...loan] });
      const receipt = await app.upload('a.png');
      const waiting = await listWaitingEntries(app.device.database.client, {
        scope: { kind: 'all' },
        dueBy: null,
        kinds: null,
        accountId: null,
      });
      const installment = waiting.find((row) => row.loanId !== null);
      if (!installment) throw new Error('no Installment');
      const step = loanStepOf(installment, day('2027-02-20'), null);
      if (!step) throw new Error('no loan step');
      const wrongRow = how === 'for a row that is not in the plan';
      const before = await money(app.device);
      const writes = app.device.disk.writes();

      const error = await app.press(({ resolve }) =>
        resolve.mutateAsync({
          plans: [planOf([BILL])],
          fields: RESOLUTION_FIELDS,
          attachments: {
            add: [receipt],
            remove: [],
            entryId: (wrongRow ? 'other' : 'e1') as EntryId,
          },
          ...(!wrongRow && {
            loans: {
              steps: [step],
              today: day('2027-02-20'),
              scope: { kind: 'all' },
              dueBy: day('2027-02-20'),
              originalDay: false,
              eligible: () => true,
            },
          }),
        }),
      );

      expect(error).toBeInstanceOf(Error);
      expect(app.device.disk.writes()).toBe(writes);
      expect(await money(app.device)).toEqual(before);
      expect(before).toContain(WAITING);
      expect(await links(app.device)).toEqual(linked());
      expect(app.stateOf(receipt)).toBe('done');

      // The same photo goes with a press that is right.
      expect(await app.resolve(planOf([BILL]), 'e1', { add: [receipt] })).toBeNull();
      expect(await links(app.device)).toEqual(linked('e1 a.png'));
    },
  );
});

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
      expect(trashed(app.drive)).toEqual([]);

      // On the form again: the next Save takes it.
      const next = groceries({ id: 'e9' as EntryId });
      await waitFor(async () => {
        expect(await app.saveNew(next, { add: [receipt] })).toBeNull();
      });
      await app.settled();
      expect(await links(app.device)).toEqual(linked('e1 old.pdf', 'e9 a.png').sort());
    },
  );
});
