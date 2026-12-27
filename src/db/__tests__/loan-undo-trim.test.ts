// @vitest-environment node
/** An Undo that also trims what waits: all of it or nothing, once, and only the growth (#700). */
import { utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { undoLanded, undoLoanAction } from '../repositories/loan-undo-repository';
import {
  everything,
  held,
  openOneLeft,
  paidThenRespread,
  planUndo,
  runUndo,
  waits,
} from './loan-undo-trim-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const APRIL = '2027-04-10';
const PRINCIPAL = 'loan-principal posted 100000';
const PAID = 'loan-payment posted 25000';

/** The new row of the Respread has 30.00 more than the plan has room for. */
const tooMuchWaiting = () =>
  client.transaction([
    {
      sql: `UPDATE entries SET amount = 18000 WHERE status = 'scheduled' AND amount = 15000`,
      params: [],
    },
  ]);

describe('an Undo that trims a row it did not write', () => {
  it('removes the 150.00 of a later Respread when the 250.00 comes back', async () => {
    client = await openOneLeft();
    const paid = await paidThenRespread(client);
    expect(await waits(client)).toEqual([{ amount: 15000, due_on: APRIL }]);
    await runUndo(client, paid);
    expect(await waits(client)).toEqual([{ amount: 25000, due_on: APRIL }]);
    expect(await held(client)).toEqual(
      [PAID, PAID, PAID, 'loan-payment scheduled 25000', PRINCIPAL].sort(),
    );
  });

  it.each([
    ['is removed', false],
    ['only gets a smaller amount', true],
  ])('writes nothing when the row that %s changed after the read', async (_what, tooMuch) => {
    client = await openOneLeft();
    const paid = await paidThenRespread(client);
    if (tooMuch) await tooMuchWaiting();
    const statements = await planUndo(client, paid);
    // Only the row the trim touches moves on.
    await client.transaction([
      { sql: `UPDATE entries SET updated_at = 999 WHERE status = 'scheduled'`, params: [] },
    ]);
    const meanwhile = await everything(client);
    await client.transaction(statements);
    expect(await everything(client)).toEqual(meanwhile);
    expect(await undoLanded(client, paid, 'u')).toBe(false);
  });

  it('leaves the row it would trim alone when the payment it takes back changed after the read', async () => {
    client = await openOneLeft();
    const paid = await paidThenRespread(client);
    const statements = await planUndo(client, paid);
    await client.transaction([
      {
        sql: 'UPDATE entries SET updated_at = 999 WHERE id = ?',
        params: [paid.created[0]?.id ?? ''],
      },
    ]);
    const meanwhile = await everything(client);
    await client.transaction(statements);
    expect(await everything(client)).toEqual(meanwhile);
  });

  it('keeps the 30.00 that was too much before, and trims only the growth', async () => {
    client = await openOneLeft();
    const paid = await paidThenRespread(client);
    await tooMuchWaiting();
    await runUndo(client, paid);
    // 280.00 waits of 250.00 left, as 180.00 did of 150.00: the restored row is whole.
    expect(await waits(client)).toEqual([
      { amount: 25000, due_on: APRIL },
      { amount: 3000, due_on: APRIL },
    ]);
  });

  it('writes the Undo and its trim once when it is sent twice or its answer is lost', async () => {
    client = await openOneLeft();
    const paid = await paidThenRespread(client);
    await tooMuchWaiting();
    const statements = await planUndo(client, paid);
    await client.transaction(statements);
    const once = await everything(client);
    // The answer is lost: the check says it landed, and the same write sent again changes nothing.
    expect(await undoLanded(client, paid, 'u')).toBe(true);
    await client.transaction(statements);
    expect(await everything(client)).toEqual(once);
    expect(await undoLoanAction(client, paid, 'u2', utcMillis(300))).toEqual({
      ok: false,
      error: 'already-undone',
    });
    expect(await waits(client)).toEqual([
      { amount: 25000, due_on: APRIL },
      { amount: 3000, due_on: APRIL },
    ]);
  });
});
