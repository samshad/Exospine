// @vitest-environment node
/** What the trim of an Undo leaves behind, decided and pinned (#700). */
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { respreadLoan } from '../repositories/loan-actions-repository';
import { envAt, LOAN, openLoan } from './loan-action-setup';
import { held, openOneLeft, record, runUndo, waits, write } from './loan-undo-trim-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

describe('what an Undo does not bring back', () => {
  it('leaves out what was already too much before a Respread, also with nothing in between', async () => {
    client = await openLoan();
    // 1,050.00 waits of 1,000.00 left.
    await client.transaction([
      {
        sql: `UPDATE entries SET amount = 30000 WHERE occurred_on = '2027-04-10'
          AND status = 'scheduled'`,
        params: [],
      },
    ]);
    const respread = await write(client, await respreadLoan(client, { loanId: LOAN }, envAt(100)));
    await runUndo(client, respread);
    // Accepted: the record cannot tell this from a later action, so the 50.00 stays away.
    expect(await waits(client)).toEqual([
      { amount: 25000, due_on: '2027-01-10' },
      { amount: 25000, due_on: '2027-02-10' },
      { amount: 25000, due_on: '2027-03-10' },
      { amount: 25000, due_on: '2027-04-10' },
    ]);
  });

  it('keeps 130.00 waiting of 250.00 left after the Undo of 100.00 and then of 120.00', async () => {
    client = await openOneLeft();
    const first = await record(client, 10000, 100, 'a');
    const second = await record(client, 12000, 110, 'b');
    await runUndo(client, first);
    expect(await waits(client)).toEqual([{ amount: 13000, due_on: '2027-04-10' }]);
    await runUndo(client, second);
    // Accepted: the 120.00 was on no Installment, so its record has none to put back, and the
    // trimmed 120.00 stays owed without a due date.
    expect(await waits(client)).toEqual([{ amount: 13000, due_on: '2027-04-10' }]);
    expect(await held(client)).toEqual(
      [
        'loan-principal posted 100000',
        'loan-payment posted 25000',
        'loan-payment posted 25000',
        'loan-payment posted 25000',
        'loan-payment scheduled 13000',
      ].sort(),
    );
  });
});
