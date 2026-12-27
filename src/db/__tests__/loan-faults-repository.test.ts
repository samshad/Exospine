// @vitest-environment node
import { type Entry, type Loan, type LoanId, MAX_MINOR_UNITS } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import {
  FOUR,
  installment,
  paid,
  planLoan,
  planOf,
  principal,
  STORED,
} from '../../domain/loans/__tests__/loan-fault-fixtures';
import type { DbClient, SqlValue } from '../client/db-client';
import { listLoanFaults, listLostLoans } from '../repositories/loan-faults-repository';
import { loanStatement } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

/** Stores each Loan under its own id, its rows with it. */
async function store(faults: Record<string, { loan: Loan; rows: readonly Entry[] }>) {
  client = await openLedger([]);
  for (const [name, { loan, rows }] of Object.entries(faults)) {
    await client.transaction([
      loanStatement({ ...loan, id: name as LoanId, name }),
      ...entrySeed(
        rows.map((row) => ({ ...row, id: `${name}-${row.id}` as Entry['id'], loanId: name })),
      ),
    ]);
  }
}

const HEALTHY = { loan: planLoan(), rows: planOf(1, FOUR) };

describe('listLoanFaults', () => {
  it('finds every stored fault among healthy Loans', async () => {
    await store({ ...STORED, healthy: HEALTHY });
    const found = await listLoanFaults(client);
    expect(found.map(({ loan, fault }) => [loan.id, fault.kind])).toEqual([
      ['doubledArchived', 'doubled'],
      ['doubledRespread', 'doubled'],
      ['mixedCurrency', 'mixed'],
      ['mixedSide', 'mixed'],
    ]);
    expect(found[0]?.fault).toMatchObject({ waiting: 240000, left: 120000, canRemoveSet: true });
  });

  it('finds a Loan that is only just doubled, and one that is only just mixed', async () => {
    const last = installment('2027-04-10', 2, { amount: 25001 as Entry['amount'] });
    const sets = [...planOf(1, ['01-10', '02-10']), ...planOf(2, ['03-10']), last];
    const good = [paid('p1'), paid('p2')];
    await store({
      doubled: { loan: planLoan({ installmentCount: 3 }), rows: [principal(), ...sets] },
      mixed: { loan: planLoan(), rows: [...good, paid('wrong', { direction: 'outflow' })] },
    });
    const found = await listLoanFaults(client);
    expect(found.map(({ loan, fault }) => [loan.id, fault.kind])).toEqual([
      ['doubled', 'doubled'],
      ['mixed', 'mixed'],
    ]);
  });

  it('reads the rows of Loans that could be wrong only', async () => {
    const amended = [...planOf(1, FOUR.slice(1)), ...planOf(2, FOUR.slice(0, 1))];
    await store({ ...STORED, healthy: HEALTHY, amended: { loan: planLoan(), rows: amended } });
    const read = new Set<unknown>();
    const query = client.query.bind(client);
    client.query = async <Row extends Record<string, SqlValue>>(
      sql: string,
      params?: Parameters<DbClient['query']>[1],
    ) => {
      const rows = await query<Row>(sql, params);
      for (const row of rows) read.add(row.loan_id);
      return rows;
    };
    await listLoanFaults(client);
    // Rows of two times may be two plans: read, and then found right by the rule.
    expect([...read].sort()).toEqual(['amended', ...Object.keys(STORED).sort()]);
  });

  it('reads one Loan alone', async () => {
    await store({ ...STORED, healthy: HEALTHY });
    const one = await listLoanFaults(client, 'mixedSide' as LoanId);
    expect(one.map(({ loan }) => loan.id)).toEqual(['mixedSide']);
    expect(await listLoanFaults(client, 'healthy' as LoanId)).toEqual([]);
  });

  it('leaves out a Loan with a sum too large to count, and still finds the others', async () => {
    const { loan, rows } = STORED.doubledRespread;
    const huge = rows.map((row) => ({ ...row, amount: MAX_MINOR_UNITS as Entry['amount'] }));
    await store({ huge: { loan, rows: huge }, doubled: STORED.doubledRespread });
    expect((await listLoanFaults(client)).map((found) => found.loan.id)).toEqual(['doubled']);
  });

  it('leaves out a Loan with a row that cannot be read', async () => {
    await store({ doubled: STORED.doubledRespread });
    const sql = `UPDATE entries SET occurred_on = 'x' WHERE id = 'doubled-principal'`;
    await client.transaction([{ sql, params: [] }]);
    expect(await listLoanFaults(client)).toEqual([]);
  });
});

describe('listLostLoans', () => {
  it('finds the payments of a Loan that is gone, and whether it is in Recently Deleted', async () => {
    await store({ gone: HEALTHY, binned: HEALTHY, stored: HEALTHY });
    await client.transaction([
      { sql: `DELETE FROM loans WHERE id <> 'stored'`, params: [] },
      {
        sql: `INSERT INTO recently_deleted (id, group_id, item_type, item_id, title, rows_json, deleted_at, created_at, updated_at)
          VALUES ('b', 'g', 'loan', 'binned', 'Loan', '{}', 1, 1, 1)`,
        params: [],
      },
    ]);
    const found = await listLostLoans(client);
    expect(found.map((lost) => [lost.loanId, lost.inBin, lost.rows.length]).sort()).toEqual([
      ['binned', true, 4],
      ['gone', false, 4],
    ]);
  });
});
