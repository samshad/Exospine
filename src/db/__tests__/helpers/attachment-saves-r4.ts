/**
 * A Lent Loan of 1,000.00 in four Installments of 250.00, and `e1`, a received payment of $45.00 on
 * it, as the real save hooks send it with Attachments.
 */
import { type Entry, type EntryId, type LoanWriteRequest, utcMillis } from '@/domain';

import type { DbClient } from '../../client/db-client';
import { getEntry } from '../../repositories/entries-repository';
import type { EntryEditFields } from '../../repositories/entry-columns';
import { createLoanStatements } from '../../repositories/loan-writes-repository';
import { loanRow, testLoan } from '../../testing/loan-fixture';
import { date, INSTALLMENTS, LOAN, loanRows, waitingAmounts } from '../loan-action-setup';
import { openSaves, type Saves } from './attachment-saves';
import { money, NEIGHBOUR, NEIGHBOUR_LINK } from './attachment-saves-rows';
import { oldReceipt } from './attachment-saves-s2';
import type { World } from './sync-devices';

const DAY = date('2026-12-05');
const FIELDS: EntryEditFields = ['amount'];
const payment = loanRow('e1', LOAN, 'loan-payment', 4500, { direction: 'inflow', occurredOn: DAY });

/** The Loan, and a receipt `old.pdf` that waits for `e1`. */
export function openWithLoan(world: World) {
  let n = 0;
  const nextId = () => `i${String((n += 1))}` as EntryId;
  return openSaves(world, {
    seed: [
      ...createLoanStatements(testLoan(INSTALLMENTS), date('2026-12-01'), nextId, utcMillis(1000)),
      oldReceipt('old'),
    ],
  });
}

export const client = (app: Saves) => app.device.database.client as DbClient;

/** How `money` writes `e1` at these cents. */
export const paymentAt = (cents: number) =>
  `e1 posted ${String(cents)} inflow default 2026-12-05 -`;

/**
 * Every posted Entry, whole, what the waiting Installments add up to, and the posted payments that
 * belong to the Loan.
 */
export const loanMoney = async (app: Saves) => ({
  posted: (await money(app.device)).filter((line) => line.includes(' posted ')),
  waiting: (await waitingAmounts(client(app))).reduce((sum, one) => sum + one, 0),
  payments: (await loanRows(client(app)))
    .filter((row) => row.kind === 'loan-payment' && row.status === 'posted')
    .map((row) => row.id),
});

/** The Loan's own start: 1,000.00 lent with no Account. No save here may touch it. */
export const PRINCIPAL = 'i1 posted 100000 outflow  2026-12-01 -';

export const NOT_PAID = { posted: [PRINCIPAL, NEIGHBOUR], waiting: 100000, payments: [] };
export const PAID = {
  posted: [paymentAt(4500), PRINCIPAL, NEIGHBOUR],
  waiting: 95500,
  payments: ['e1'],
};
export const CHANGED = {
  posted: [paymentAt(5000), PRINCIPAL, NEIGHBOUR],
  waiting: 95000,
  payments: ['e1'],
};

export const OLD_ONLY = ['e1 old.pdf', NEIGHBOUR_LINK];
export const REPLACED = ['e1 a.png', NEIGHBOUR_LINK];
export const BOTH = ['e1 a.png', 'e1 old.pdf', NEIGHBOUR_LINK];

export const addLinked = (app: Saves, add: string[]) => {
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
export const editLinked = (app: Saves, stored: Entry, add: string[]) => {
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
export async function opened(world: World) {
  const app = await openWithLoan(world);
  const error = await addLinked(app, []);
  const stored = await getEntry(client(app), 'e1' as EntryId);
  if (error !== null || !stored) throw new Error('fixture');
  return { app, stored };
}
