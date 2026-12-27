// @vitest-environment node
/** An Entry linked to a Loan pays the Installment that Record payment would pay (#690). */
import { type Entry, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { insertEntryWhenStatement } from '../repositories/entries-repository';
import { payLoan, readWaitingEntries } from '../repositories/loan-actions-repository';
import { saveLinked, saveLinkedEdit } from '../repositories/loan-write-request';
import { loanRow } from '../testing/loan-fixture';
import { date, envAt, INSTALLMENTS, LOAN, openLoan } from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const JAN_1 = date('2027-01-01');
/** 300.00 over three Installments of 100.00: 1 Jan, 1 Feb and 1 Mar. */
const open = () =>
  openLoan({
    ...INSTALLMENTS,
    principal: 30000 as never,
    installmentCount: 3,
    firstDueDate: JAN_1,
  });

const plan = async () =>
  (await readWaitingEntries(client, LOAN)).map(
    (row) => `${row.dueOn ?? row.occurredOn}:${String(row.amount)}`,
  );

const entryOf = (amount: number, over: Partial<Entry> = {}): Entry =>
  loanRow('pay', LOAN, 'loan-payment', amount, {
    direction: 'inflow',
    occurredOn: JAN_1,
    accountId: null,
    updatedAt: utcMillis(100),
    ...over,
  });
const request = (amount: number, on = JAN_1) =>
  ({ type: 'loan-pay', loanId: LOAN, amount, date: on, today: JAN_1, accountId: null }) as const;

type Outcome = Awaited<ReturnType<typeof payLoan>>;
async function write(outcome: Outcome) {
  if (!outcome.ok) throw new Error(outcome.error);
  await client.transaction(outcome.value.statements);
}

const WAYS = {
  'a new Entry': async (amount: number, on = JAN_1) => {
    const pay = request(amount, on);
    const entry = entryOf(amount, { occurredOn: on });
    await write(await saveLinked(client, { pay, entry, next: [], learned: [] }, envAt(100)));
  },
  'a stored Entry that gets its link': async (amount: number, on = JAN_1) => {
    const stored = entryOf(amount, { kind: 'standard', loanId: null, occurredOn: on });
    await client.transaction([
      insertEntryWhenStatement({ ...stored, updatedAt: utcMillis(50) }, { sql: '1', params: [] }),
    ]);
    const entry = entryOf(amount, { occurredOn: on });
    const linked = {
      request: request(amount, on),
      entry,
      next: [],
      learned: [],
      fields: ['kind', 'loanId'] as const,
      restsOn: () => true,
    };
    await write(await saveLinkedEdit(client, linked, envAt(100)));
  },
  'Record payment': async (amount: number, on = JAN_1) => {
    const paying = (await readWaitingEntries(client, LOAN))[0]?.id ?? null;
    const input = { ...request(amount, on), seen: null, paying };
    await write(await payLoan(client, input, envAt(100)));
  },
};
const NAMES = ['Record payment', 'a new Entry', 'a stored Entry that gets its link'] as const;

describe.each(NAMES)('%s of a due Loan', (way) => {
  it.each([
    [10000, ['2027-02-01:10000', '2027-03-01:10000']],
    [6000, ['2027-02-01:10000', '2027-03-01:14000']],
    [15000, ['2027-02-01:10000', '2027-03-01:5000']],
    [20000, ['2027-02-01:10000']],
    [30000, []],
  ])('of %i pays January', async (amount, left) => {
    client = await open();
    await WAYS[way](amount);
    expect(await plan()).toEqual(left);
  });

  it('dated in December pays January too', async () => {
    client = await open();
    await WAYS[way](10000, date('2026-12-05'));
    expect(await plan()).toEqual(['2027-02-01:10000', '2027-03-01:10000']);
  });
});

/** Saves a new linked Entry; gives the ids the write removes, and those with a Delete Marker. */
async function removedBy(amount: number) {
  const outcome = await saveLinked(
    client,
    { pay: request(amount), entry: entryOf(amount), next: [], learned: [] },
    envAt(100),
  );
  await write(outcome);
  const markers = await client.query<{ row_id: string }>(
    "SELECT row_id FROM delete_markers WHERE table_name = 'entries' ORDER BY row_id",
  );
  return {
    removed: outcome.ok ? [...outcome.value.undo.removed].sort() : [],
    marked: markers.map((row) => row.row_id),
  };
}
const waitingIds = async () => (await readWaitingEntries(client, LOAN)).map((row) => row.id);

it('a payment that settles removes every Installment once, the paid one too', async () => {
  client = await open();
  const all = (await waitingIds()).sort();
  expect(await removedBy(30000)).toEqual({ removed: all, marked: all });
});

it('with no Installment waiting the payment is stored alone', async () => {
  client = await open();
  await client.transaction([
    { sql: "DELETE FROM entries WHERE status = 'scheduled'", params: [] },
    { sql: 'DELETE FROM delete_markers', params: [] },
  ]);
  expect(await removedBy(10000)).toEqual({ removed: [], marked: [] });
});

it('the soonest due goes, also when it is not the first in the list', async () => {
  client = await open();
  const march = (await waitingIds())[2] as string;
  await client.transaction([
    { sql: "UPDATE entries SET due_on = '2026-12-20' WHERE id = ?", params: [march] },
  ]);
  expect(await removedBy(10000)).toEqual({ removed: [march], marked: [march] });
  expect(await plan()).toEqual(['2027-01-01:10000', '2027-02-01:10000']);
});

it.each([
  [6000, ['2027-02-01:10000', '2027-03-01:14000']],
  [15000, ['2027-02-01:10000', '2027-03-01:5000']],
])('a linked payment changed to %i takes no second Installment', async (amount, left) => {
  client = await open();
  await WAYS['a new Entry'](10000);
  const stored = entryOf(10000);
  const next = entryOf(amount, { updatedAt: utcMillis(200) });
  const follow = { type: 'loan-follow', loanId: LOAN, stored, next } as const;
  const linked = { request: follow, entry: next, next: [], learned: [] };
  const edit = { ...linked, fields: ['amount'] as const, restsOn: () => true };
  await write(await saveLinkedEdit(client, edit, envAt(200)));
  expect(await plan()).toEqual(left);
});

it('the paid Installment goes with its Delete Marker', async () => {
  client = await open();
  const [january] = await readWaitingEntries(client, LOAN);
  await WAYS['a new Entry'](10000);
  const markers = await client.query(
    "SELECT row_id FROM delete_markers WHERE table_name = 'entries'",
  );
  expect(markers).toEqual([{ row_id: january?.id }]);
});
