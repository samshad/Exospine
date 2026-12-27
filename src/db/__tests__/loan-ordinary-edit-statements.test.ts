/** A Loan whose first row equals its Principal: an edit writes the Principal as ever. */
import type { CivilDate, Loan, MinorUnits } from '@/domain';
import { describe, expect, it } from 'vitest';

import { loanEditStatements, readLoanEdit } from '../repositories/loan-save-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { migrate } from '../schema/migrate';
import { bookSeed, testBook } from '../testing';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

const START = '2026-01-10' as CivilDate;
const loan = testLoan({ bookId: testBook().id });

async function statementsFor(change: Partial<Loan>) {
  const client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...bookSeed([testBook()]),
    ...createLoanStatements(
      loan,
      START,
      () => 'start' as never,
      Date.parse('2026-01-10T15:00:00Z') as never,
    ),
  ]);
  const basis = await readLoanEdit(client, loan.id);
  if (basis === null) throw new Error('no loan');
  return loanEditStatements(
    basis,
    { loan: { ...basis.read.sums.loan, ...change }, startOn: START },
    { groupId: 'g', nextId: () => 'new' as never, now: Date.parse('2026-05-15') as never },
  );
}

describe('the statements of an edit of an ordinary Loan', () => {
  it.each([
    ['a new name', { name: 'Van' }, loan.principal],
    ['a new amount', { principal: 130000 as MinorUnits }, 130000],
  ])('write the Principal for %s', async (_, change, principal) => {
    const [loans, ...rows] = await statementsFor(change);
    expect(loans?.sql).toMatch(/UPDATE loans SET .*\bprincipal = \?/s);
    expect(loans?.params).toContain(principal);
    // The start row is written again, as before.
    expect(rows.some(({ sql }) => sql.includes('UPDATE entries'))).toBe(true);
  });
});
