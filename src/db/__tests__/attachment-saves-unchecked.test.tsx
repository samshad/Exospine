/**
 * M5.5 build plan §6, "The check after the save fails": the money is as written, the upload waits
 * for a read that works, and nothing is trashed before that. The save is a payment of $45.00 on a
 * Lent Loan of 1,000.00, which is checked after its write.
 */
import { act, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { type EntryId, type LoanWriteRequest, utcMillis } from '@/domain';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';

import type { DbClient } from '../client/db-client';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { loanRow, testLoan } from '../testing/loan-fixture';
import { openSaves, type Saves } from './helpers/attachment-saves';
import { links, money, NEIGHBOUR, NEIGHBOUR_LINK, trashed } from './helpers/attachment-saves-rows';
import { breakReadsFromWrite } from './helpers/attachment-saves-r2';
import { createWorld, tick } from './helpers/sync-devices';
import { date, INSTALLMENTS, LOAN, loanRows, waitingAmounts } from './loan-action-setup';

const world = createWorld();
afterEach(() => {
  world.end();
});

const DAY = date('2026-12-05');
const payment = loanRow('e1', LOAN, 'loan-payment', 4500, { direction: 'inflow', occurredOn: DAY });

function openWithLoan() {
  let n = 0;
  const nextId = () => `i${String((n += 1))}` as EntryId;
  return openSaves(world, {
    seed: createLoanStatements(testLoan(INSTALLMENTS), date('2026-12-01'), nextId, utcMillis(1000)),
  });
}

const savePayment = (app: Saves, add: string[]) => {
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

/**
 * The payment and the neighbour as stored, once each, what the Installments still wait for, and that
 * the payment belongs to the Loan.
 */
async function expectPaidOnce(app: Saves) {
  const rows = await money(app.device);
  expect(rows.filter((row) => /^(e1|other) /.test(row))).toEqual([
    'e1 posted 4500 inflow default 2026-12-05 -',
    NEIGHBOUR,
  ]);
  const waiting = await waitingAmounts(app.device.database.client as DbClient);
  expect(waiting.reduce((sum, one) => sum + one, 0)).toBe(95500);
  const payments = (await loanRows(app.device.database.client as DbClient)).filter(
    (row) => row.kind === 'loan-payment' && row.status === 'posted',
  );
  expect(payments.map((row) => row.id)).toEqual(['e1']);
}

describe('a $45.00 payment saved with a finished photo, and reads fail from the save on', () => {
  it('is unchecked: trashes nothing, and keeps one Entry and one link', async () => {
    const app = await openWithLoan();
    const id = await app.upload('a.png');
    // Every read, those of the Attachments among them.
    const reads = breakReadsFromWrite(app, '');

    const error = await savePayment(app, [id]);

    expect(error).toBeInstanceOf(UncheckedSaveError);
    const atSave = reads.failed();
    // Past the tries after 2 s and 4 s, and the 2 s after which an unwanted upload is discarded.
    await act(() => tick(7000));
    expect(reads.failed()).toBeGreaterThanOrEqual(atSave + 2);
    expect(app.stateOf(id)).toBe('done');
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);

    reads.repair();
    await waitFor(
      () => {
        expect(app.stateOf(id)).toBeUndefined();
      },
      { timeout: 35_000 },
    );
    await app.settled();
    await tick(500);

    await expectPaidOnce(app);
    expect(await links(app.device)).toEqual(['e1 a.png', NEIGHBOUR_LINK]);
    expect(trashed(app.drive)).toEqual([]);
    expect(app.drive.calls).not.toContain('trash');
    expect(app.messages()).toEqual([]);
  }, 60_000);
});
