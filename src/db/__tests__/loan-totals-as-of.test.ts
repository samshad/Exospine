// @vitest-environment node
import { type CivilDate, type Entry, type LoanId, type MinorUnits } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { listLoanTotals } from '../repositories/loans-repository';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const ALL = { kind: 'all' } as const;
const day = (text: string) => text as CivilDate;
const row = (key: string, date: string, kind: Entry['kind'], value: number, loanId = 'l1') =>
  made(key, date, { kind, loanId, amount: value as MinorUnits, categoryId: null });

const BROTHER = testLoan({ id: 'l1' as LoanId, name: 'Brother', principal: 50000 as MinorUnits });
const BORROWED_AND_REPAID = [
  row('p', '2026-03-10', 'loan-principal', 50000),
  row('r', '2026-04-05', 'loan-payment', 20000),
];

async function open(entries: readonly Entry[], loans = [BROTHER]): Promise<void> {
  client = await openLedger(entries);
  await client.transaction(loans.map(loanStatement));
}

describe('listLoanTotals as of a date', () => {
  it('reads what was owed at the end of the day: 500 in March, 300 in April', async () => {
    await open(BORROWED_AND_REPAID);
    expect(await listLoanTotals(client, ALL, day('2026-03-31'))).toMatchObject([
      { lent: 50000, borrowed: 0 },
    ]);
    expect(await listLoanTotals(client, ALL, day('2026-04-30'))).toMatchObject([{ lent: 30000 }]);
  });

  it('takes off only the Loan part paid by then', async () => {
    const paid = (key: string, date: string) => ({
      ...row(key, date, 'loan-payment', 20000),
      loanInterestAmount: 3000 as MinorUnits,
    });
    const lent = BORROWED_AND_REPAID.slice(0, 1);
    await open([...lent, paid('a', '2026-04-05'), paid('b', '2026-05-05')]);
    expect(await listLoanTotals(client, ALL, day('2026-04-30'))).toMatchObject([{ lent: 33000 }]);
    expect(await listLoanTotals(client, ALL, day('2026-05-31'))).toMatchObject([{ lent: 16000 }]);
  });

  it('counts a row dated on the day itself', async () => {
    await open(BORROWED_AND_REPAID);
    expect(await listLoanTotals(client, ALL, day('2026-04-05'))).toMatchObject([{ lent: 30000 }]);
    expect(await listLoanTotals(client, ALL, day('2026-04-04'))).toMatchObject([{ lent: 50000 }]);
  });

  it('adds nothing for a Loan started after the date, even though it has a Principal', async () => {
    await open(BORROWED_AND_REPAID);
    expect(await listLoanTotals(client, ALL, day('2026-03-09'))).toMatchObject([
      { lent: 0, borrowed: 0 },
    ]);
  });

  it('counts an archived unsettled Loan', async () => {
    await open(BORROWED_AND_REPAID, [testLoan({ ...BROTHER, isArchived: true })]);
    expect(await listLoanTotals(client, ALL, day('2026-03-31'))).toMatchObject([{ lent: 50000 }]);
  });

  it('without a date equals the totals today', async () => {
    await open(BORROWED_AND_REPAID);
    expect(await listLoanTotals(client, ALL, null)).toEqual(await listLoanTotals(client, ALL));
    expect(await listLoanTotals(client, ALL)).toMatchObject([{ lent: 30000 }]);
  });

  it('keeps the Loan principal when no date is given and there is no Principal row', async () => {
    await open([]);
    expect(await listLoanTotals(client, ALL)).toMatchObject([{ lent: 50000 }]);
  });
});
