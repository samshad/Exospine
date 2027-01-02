/**
 * M5.5 build plan §6: an editor that was opened before the late link can still be saved. A payment
 * on a Loan is used, because only such an edit is refused when the row changed since it was opened.
 */
import { afterEach, describe, expect, it } from 'vitest';

import { type Entry, type EntryId, type LoanId, type LoanWriteRequest, utcMillis } from '@/domain';

import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import type { EntryEditFields } from '../repositories/entry-columns';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { openSaves, type Saves } from './helpers/attachment-saves';
import { links, money, NEIGHBOUR, NEIGHBOUR_LINK } from './helpers/attachment-saves-rows';
import { pickHeld } from './helpers/attachment-saves-s4';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const LOAN = 'loan-1' as LoanId;
/** $45.00 that Sam paid back into Cash. */
const PAYMENT = 'p1 posted 4500 inflow default 2026-12-05 -';
const FIELDS: EntryEditFields = ['title'];

const openPayment = () =>
  openSaves(world, {
    seed: [
      loanStatement(testLoan()),
      createEntryStatement(
        loanRow('p1', LOAN, 'loan-payment', 4500, {
          direction: 'inflow',
          occurredOn: '2026-12-05' as Entry['occurredOn'],
        }),
      ),
    ],
  });

async function opened(app: Saves) {
  const entry = await getEntry(app.device.database.client, 'p1' as EntryId);
  if (!entry) throw new Error('no entry p1');
  return entry;
}

/** The Save of an editor that shows `stored`, with a new title. */
const saveTitle = (app: Saves, stored: Entry, title: string) => {
  const entry = { ...stored, title, updatedAt: utcMillis(Date.now()) };
  const request: LoanWriteRequest = { type: 'loan-follow', loanId: LOAN, stored, next: entry };
  return app.press(({ save }) =>
    save.mutateAsync({
      entry,
      isNew: false,
      fields: FIELDS,
      seen: stored.updatedAt,
      next: [],
      learned: null,
      writes: [request],
    }),
  );
};

describe('an editor of a $45.00 payment, opened before its photo was linked', () => {
  it('is saved, and the photo stays', async () => {
    const app = await openPayment();
    const { ids, release } = await pickHeld(app, 'a.png');
    expect(await app.saveEdit('p1', { title: 'Sam' }, { add: ids })).toBeNull();
    const stored = await opened(app);
    release();
    await app.settled();
    expect((await opened(app)).updatedAt).toBeGreaterThan(stored.updatedAt);

    expect(await saveTitle(app, stored, 'Sam paid back')).toBeNull();

    expect((await opened(app)).title).toBe('Sam paid back');
    expect(await money(app.device)).toEqual([NEIGHBOUR, PAYMENT]);
    expect(await links(app.device)).toEqual([NEIGHBOUR_LINK, 'p1 a.png']);
  });

  it('is refused when somebody else changed the payment instead', async () => {
    const app = await openPayment();
    const stored = await opened(app);
    await app.device.save('entry:elsewhere', [
      {
        sql: "UPDATE entries SET title = 'Theirs', updated_at = updated_at + 1 WHERE id = 'p1'",
        params: [],
      },
    ]);

    expect(await saveTitle(app, stored, 'Mine')).toMatchObject({ reason: 'not-recorded' });

    expect((await opened(app)).title).toBe('Theirs');
    expect(await money(app.device)).toEqual([NEIGHBOUR, PAYMENT]);
  });
});
