/**
 * M5.5 build plan §6 path table ("Linked to a Loan") and loan-interest-build-plan.md §7.2:
 * editing a payment on a Loan with no interest Category to add interest under a chosen Category
 * sets the Loan's Category and writes the Attachment additions and removals in the same save.
 */
import { type Entry, type EntryId, type LoanWriteRequest, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getEntry } from '../repositories/entries-repository';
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
import { oldReceipt, pickPhoto } from './helpers/attachment-saves-s2';
import { createWorld, type World } from './helpers/sync-devices';
import { ACCOUNT, AT_880, BANK, date, interestSeed, LOAN } from './loan-action-setup';

const DAY = date('2026-12-05');
const PRINCIPAL = `i1 posted 1000000 outflow ${ACCOUNT} 2026-12-01 -`;
const payment = loanRow('e1', LOAN, 'loan-payment', 88000, {
  direction: 'inflow',
  occurredOn: DAY,
  accountId: ACCOUNT,
});

const client = (app: Saves) => app.device.database.client as DbClient;

const loanCategory = async (app: Saves) =>
  (
    await client(app).query<{ id: string | null }>(
      'SELECT interest_category_id AS id FROM loans WHERE id = ?',
      [LOAN],
    )
  )[0]?.id;

async function openPaymentWithoutInterest(world: World) {
  let n = 0;
  const nextId = () => `i${String((n += 1))}` as EntryId;
  const app = await openSaves(world, {
    seed: [
      ...createLoanStatements(
        testLoan({ ...AT_880, interestCategoryId: null }),
        date('2026-12-01'),
        nextId,
        utcMillis(1000),
      ),
      ...interestSeed(),
      oldReceipt('old'),
    ],
  });
  const pay: LoanWriteRequest = {
    type: 'loan-pay',
    loanId: LOAN,
    amount: payment.amount,
    date: DAY,
    today: DAY,
    accountId: ACCOUNT,
  };
  const payError = await app.press(({ save }) =>
    save.mutateAsync({
      entry: payment,
      isNew: true,
      next: [],
      learned: null,
      writes: [pay],
      attachments: { add: [], remove: [] },
    }),
  );
  const stored = await getEntry(client(app), 'e1' as EntryId);
  if (payError !== null || !stored) throw new Error('fixture');
  return { app, stored };
}

const editWithInterestAndAttachments = (app: Saves, stored: Entry, add: string[]) => {
  const entry: Entry = {
    ...stored,
    loanInterestAmount: 4667 as Entry['loanInterestAmount'],
    updatedAt: utcMillis(Date.now()),
  };
  const request: LoanWriteRequest = {
    type: 'loan-follow',
    loanId: LOAN,
    stored,
    next: entry,
    interestCategoryId: BANK,
  };
  return app.press(({ save }) =>
    save.mutateAsync({
      entry,
      isNew: false,
      fields: ['loanInterestAmount'],
      seen: stored.updatedAt,
      next: [],
      learned: null,
      writes: [request],
      attachments: { add, remove: ['at-old'] },
    }),
  );
};

const world = createWorld();
afterEach(() => {
  world.end();
});

describe('first interest Category and Attachments in one Loan edit', () => {
  it('stores interest, sets the Loan Category, adds the photo and removes the old receipt in one write', async () => {
    const { app, stored } = await openPaymentWithoutInterest(world);
    const photo = await pickPhoto(app, true);
    expect(await loanCategory(app)).toBeNull();
    expect(await links(app.device)).toEqual(['e1 old.pdf', NEIGHBOUR_LINK]);
    const writes = app.device.disk.writes();

    expect(await editWithInterestAndAttachments(app, stored, [photo.id])).toBeNull();

    expect(app.device.disk.writes() - writes).toBe(1);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(await removed(app.device)).toEqual(['at-old']);
    await app.settled();
    const after = await getEntry(client(app), 'e1' as EntryId);
    expect([after?.amount, after?.loanInterestAmount, after?.categoryId]).toEqual([
      88000,
      4667,
      BANK,
    ]);
    expect(await loanCategory(app)).toBe(BANK);
    const posted = (await money(app.device)).filter((line) => line.includes(' posted '));
    expect(posted).toEqual([
      `e1 posted 88000 inflow ${ACCOUNT} 2026-12-05 -`,
      PRINCIPAL,
      NEIGHBOUR,
    ]);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(await removed(app.device)).toEqual(['at-old']);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);
  });
});
