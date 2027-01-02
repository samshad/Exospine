/** M5.5 build plan §6: an Entry of $45.00 linked to a Loan of 1,000.00, saved with Attachments. */
import { afterEach, describe, expect, it } from 'vitest';

import { type Entry, type EntryId, type LoanWriteRequest, utcMillis } from '@/domain';

import type { DbClient } from '../client/db-client';
import { getEntry } from '../repositories/entries-repository';
import type { EntryEditFields } from '../repositories/entry-columns';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { loanRow, testLoan } from '../testing/loan-fixture';
import { openSaves, type Saves } from './helpers/attachment-saves';
import {
  links,
  money,
  NEIGHBOUR,
  NEIGHBOUR_LINK,
  removed,
  trashed,
} from './helpers/attachment-saves-rows';
import { expectBackOnFormThenDropped, oldReceipt, pickPhoto } from './helpers/attachment-saves-s2';
import { createWorld } from './helpers/sync-devices';
import { date, INSTALLMENTS, loanRows, LOAN, waitingAmounts } from './loan-action-setup';

const world = createWorld();
afterEach(() => {
  world.end();
});

const DAY = date('2026-12-05');
const FIELDS: EntryEditFields = ['amount'];
const payment = loanRow('e1', LOAN, 'loan-payment', 4500, { direction: 'inflow', occurredOn: DAY });

/** A Lent Loan of 1,000.00 in four Installments of 250.00, and a receipt that waits for `e1`. */
function openWithLoan() {
  let n = 0;
  const nextId = () => `i${String((n += 1))}` as EntryId;
  return openSaves(world, {
    seed: [
      ...createLoanStatements(testLoan(INSTALLMENTS), date('2026-12-01'), nextId, utcMillis(1000)),
      oldReceipt('old'),
    ],
  });
}

const client = (app: Saves) => app.device.database.client as DbClient;

/** The payments of the Loan, what the waiting Installments add up to, and the neighbour. */
async function loanMoney(app: Saves) {
  const rows = await loanRows(client(app));
  const other = await getEntry(client(app), 'other' as EntryId);
  return {
    payments: rows
      .filter((row) => row.kind === 'loan-payment' && row.status === 'posted')
      .map((row) => `${row.id} ${String(row.amount)} ${row.occurred_on}`),
    waiting: (await waitingAmounts(client(app))).reduce((sum, one) => sum + one, 0),
    neighbour: other?.amount,
  };
}
const NOT_PAID = { payments: [], waiting: 100000, neighbour: 777 };
const PAID = { payments: ['e1 4500 2026-12-05'], waiting: 95500, neighbour: 777 };
const CHANGED = { payments: ['e1 5000 2026-12-05'], waiting: 95000, neighbour: 777 };

const addLinked = (app: Saves, add: string[]) => {
  const { amount, accountId } = payment;
  const pay: LoanWriteRequest = {
    type: 'loan-pay',
    loanId: LOAN,
    amount,
    date: DAY,
    today: DAY,
    accountId,
  };
  return app.press(({ save }) =>
    save.mutateAsync({
      entry: payment,
      isNew: true,
      next: [],
      learned: null,
      writes: [pay],
      attachments: { add, remove: [] },
    }),
  );
};

/** The edit of `e1` to $50.00 as its open editor sends it: `stored` is the row that it saw. */
const editLinked = (app: Saves, stored: Entry, add: string[]) => {
  const entry = { ...stored, amount: 5000 as Entry['amount'], updatedAt: utcMillis(Date.now()) };
  return app.press(({ save }) =>
    save.mutateAsync({
      entry,
      isNew: false,
      fields: FIELDS,
      seen: stored.updatedAt,
      next: [],
      learned: null,
      writes: [{ type: 'loan-follow', loanId: LOAN, stored, next: entry }],
      attachments: { add, remove: ['at-old'] },
    }),
  );
};

/** `e1` is stored and linked, its receipt is there, and the editor reads it. */
async function opened() {
  const app = await openWithLoan();
  expect(await addLinked(app, [])).toBeNull();
  const stored = await getEntry(client(app), 'e1' as EntryId);
  if (!stored) throw new Error('fixture');
  return { app, stored };
}

const OLD_ONLY = ['e1 old.pdf', NEIGHBOUR_LINK];
const REPLACED = ['e1 a.png', NEIGHBOUR_LINK];

describe('a new Entry linked to a Loan', () => {
  it('with a finished photo: Entry, Loan side and photo in one write, once', async () => {
    const app = await openWithLoan();
    const photo = await pickPhoto(app, true);
    expect(await loanMoney(app)).toEqual(NOT_PAID);
    const writes = app.device.disk.writes();

    expect(await addLinked(app, [photo.id])).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    await app.settled();
    expect(await loanMoney(app)).toEqual(PAID);
    expect(await links(app.device)).toEqual(['e1 a.png', 'e1 old.pdf', NEIGHBOUR_LINK]);
    expect(trashed(app.drive)).toEqual([]);
  });
});

describe('an edit of a linked Entry', () => {
  it('that nobody else changed lands with its photo and its removal', async () => {
    const { app, stored } = await opened();
    const photo = await pickPhoto(app, true);

    expect(await editLinked(app, stored, [photo.id])).toBeNull();

    await app.settled();
    expect(await loanMoney(app)).toEqual(CHANGED);
    expect(await links(app.device)).toEqual(REPLACED);
    expect(await removed(app.device)).toEqual(['at-old']);
  });

  it('somebody else changed it: no link, no removal, the photo is on the form again', async () => {
    const { app, stored } = await opened();
    const photo = await pickPhoto(app, true);
    await app.device.save('entry:theirs', [
      {
        sql: "UPDATE entries SET amount = 12000, updated_at = updated_at + 1 WHERE id = 'e1'",
        params: [],
      },
    ]);

    expect(await editLinked(app, stored, [photo.id])).not.toBeNull();

    expect(app.stateOf(photo.id)).toBe('done');
    await expectBackOnFormThenDropped(app, photo);
    expect(await loanMoney(app)).toEqual({
      payments: ['e1 12000 2026-12-05'],
      waiting: 95500,
      neighbour: 777,
    });
    expect(await links(app.device)).toEqual(OLD_ONLY);
    expect(await removed(app.device)).toEqual([]);
  });
});

describe('a kept save of a linked Entry, and the Loan changes before it is sent', () => {
  const CHANGES = [
    ['deleted', 'DELETE FROM loans'],
    ['archived', 'UPDATE loans SET is_archived = 1, updated_at = updated_at + 1'],
  ];

  /** Presses while storage refuses, runs `sql` on the Loan, then lets storage work again. */
  async function keptPast(app: Saves, sql: string, press: () => Promise<unknown>) {
    const works = app.device.disk.refuseWrites(/entry_attachments/i);
    expect(String(await press())).toContain('Not saved yet');
    await client(app).query(sql);
    works();
    await app.storageBack();
  }

  it.each(CHANGES)('%s: a new one is not stored, and no photo is linked', async (_, sql) => {
    const app = await openWithLoan();
    const photo = await pickPhoto(app, true);

    await keptPast(app, sql, () => addLinked(app, [photo.id]));

    await expectBackOnFormThenDropped(app, photo);
    expect((await loanMoney(app)).payments).toEqual([]);
    expect((await loanMoney(app)).neighbour).toBe(777);
    expect(await links(app.device)).toEqual(OLD_ONLY);
  });

  it('only renamed: a new one is stored with its photo, once', async () => {
    const app = await openWithLoan();
    const photo = await pickPhoto(app, true);

    await keptPast(app, "UPDATE loans SET name = 'Sam', updated_at = updated_at + 1", () =>
      addLinked(app, [photo.id]),
    );

    await app.settled();
    expect(await loanMoney(app)).toEqual(PAID);
    expect(await links(app.device)).toEqual(['e1 a.png', 'e1 old.pdf', NEIGHBOUR_LINK]);
  });

  /** `e1` and the neighbour as `money` writes them, each as often as it is stored. */
  const e1AndNeighbour = async (app: Saves) =>
    (await money(app.device)).filter((line) => /^(e1|other) /.test(line));

  it('Loan deleted: the edit is not stored, and the photo is on the form again', async () => {
    const { app, stored } = await opened();
    const photo = await pickPhoto(app, true);

    await keptPast(app, 'DELETE FROM loans', () => editLinked(app, stored, [photo.id]));

    await expectBackOnFormThenDropped(app, photo);
    expect(await e1AndNeighbour(app)).toEqual([
      'e1 posted 4500 inflow default 2026-12-05 -',
      NEIGHBOUR,
    ]);
    expect(await links(app.device)).toEqual(OLD_ONLY);
    expect(await removed(app.device)).toEqual([]);
    expect(trashed(app.drive)).toEqual(['a.png']);
  });

  it('Loan archived: the edit is stored with its photo and its removal', async () => {
    const { app, stored } = await opened();
    const photo = await pickPhoto(app, true);

    await keptPast(app, 'UPDATE loans SET is_archived = 1, updated_at = updated_at + 1', () =>
      editLinked(app, stored, [photo.id]),
    );

    await app.settled();
    expect(await e1AndNeighbour(app)).toEqual([
      'e1 posted 5000 inflow default 2026-12-05 -',
      NEIGHBOUR,
    ]);
    expect(await links(app.device)).toEqual(REPLACED);
    expect(await removed(app.device)).toEqual(['at-old']);
    expect(app.messages()).toEqual([]);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
  });
});
