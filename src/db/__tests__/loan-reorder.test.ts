// @vitest-environment node
import { type Loan, type LoanId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { reorderLoansStatements } from '../repositories/loan-writes-repository';
import { migrate } from '../schema/migrate';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const id = (value: string) => value as LoanId;

describe('reorderLoansStatements', () => {
  it('writes the new place of each moved Loan and nothing else', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const loans: Loan[] = ['a', 'b', 'c'].map((name, sortOrder) =>
      testLoan({ id: id(name), name, sortOrder }),
    );
    await client.transaction(loans.map(loanStatement));
    const statements = reorderLoansStatements(loans, [id('c'), id('a'), id('b')], utcMillis(7));
    expect(statements).toHaveLength(3);
    await client.transaction(statements);
    const order = await client.query<{ id: string }>('SELECT id FROM loans ORDER BY sort_order');
    expect(order.map((row) => row.id)).toEqual(['c', 'a', 'b']);
  });
});
