// @vitest-environment node
/** An Undo with nothing in between stores the rows as they were, in every column but the stamp. */
import type { LoanUndo } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  forgiveLoan,
  lendMore,
  payLoan,
  readWaitingEntries,
  respreadLoan,
} from '../repositories/loan-actions-repository';
import { envAt, LOAN, openLoan, TODAY } from './loan-action-setup';
import { record, runUndo, write } from './loan-undo-trim-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

type Row = Record<string, string | number | null> & { id: string; updated_at: number };
const entries = () => client.query<Row>('SELECT * FROM entries ORDER BY id');
const loans = () => client.query('SELECT * FROM loans ORDER BY id');
const unstamped = (rows: readonly Row[]) => rows.map((row) => ({ ...row, updated_at: 0 }));

/** Undo of `actions`, newest first, and what is stored then against what was before them. */
async function comesBack(actions: () => Promise<LoanUndo[]>) {
  const [before, loansBefore] = [await entries(), await loans()];
  const records = await actions();
  for (const one of [...records].reverse()) await runUndo(client, one);
  const after = await entries();
  expect(unstamped(after)).toEqual(unstamped(before));
  expect(await loans()).toEqual(loansBefore);
  // Only what an action changed or removed has a new stamp, as before the trim existed.
  const written = records.flatMap((one) => [...one.changed.map(({ id }) => id), ...one.removed]);
  const restamped = after.flatMap((row, index) =>
    row.updated_at === before[index]?.updated_at ? [] : [row.id],
  );
  expect(restamped.sort()).toEqual([...new Set<string>(written)].sort());
  // Nothing was trimmed beside the Undo.
  expect(await client.query("SELECT id FROM delete_markers WHERE id LIKE 'loan-plan:u:%'")).toEqual(
    [],
  );
}

describe('an Undo with nothing in between', () => {
  it.each([
    ['for less than planned', 10000],
    ['for more than planned', 30000],
    ['that settles the Loan', 100000],
  ])('takes back a Record payment %s', async (_what, amount) => {
    client = await openLoan();
    await comesBack(async () => [await record(client, amount, 100, 'g')]);
  });

  it('takes back the two payments of a Pay all due, the later one first', async () => {
    client = await openLoan();
    await comesBack(async () => {
      const records: LoanUndo[] = [];
      for (const [index, row] of (await readWaitingEntries(client, LOAN)).slice(0, 2).entries()) {
        records.push(
          await write(
            client,
            await payLoan(
              client,
              {
                loanId: LOAN,
                seen: null,
                amount: row.amount,
                date: TODAY,
                today: TODAY,
                accountId: null,
                paying: row.id,
                exact: true,
              },
              envAt(100 + index, `g${String(index)}`),
            ),
          ),
        );
      }
      return records;
    });
  });

  it.each(['borrowed', 'lent'] as const)('takes back more of a %s Loan', async (direction) => {
    client = await openLoan({ direction });
    await comesBack(async () => [
      await write(
        client,
        await lendMore(
          client,
          { loanId: LOAN, seen: null, amount: 10000, date: TODAY, accountId: null },
          envAt(100),
        ),
      ),
    ]);
  });

  it('takes back a forgiveness', async () => {
    client = await openLoan();
    await comesBack(async () => [
      await write(
        client,
        await forgiveLoan(
          client,
          {
            loanId: LOAN,
            seen: null,
            date: TODAY,
            categoryId: null,
            left: 100000,
          },
          envAt(100),
        ),
      ),
    ]);
  });

  it('takes back a Respread', async () => {
    client = await openLoan();
    const [first] = await readWaitingEntries(client, LOAN);
    await client.transaction([
      { sql: 'DELETE FROM entries WHERE id = ?', params: [first?.id ?? ''] },
    ]);
    await comesBack(async () => [
      await write(client, await respreadLoan(client, { loanId: LOAN }, envAt(100))),
    ]);
  });
});
