// @vitest-environment node
/** A name-only save of a Loan with uneven waiting rows keeps those rows (#690). */
import { expect, it } from 'vitest';

import { open, planEdit, readBasis } from './loan-edit-stored-setup';

it('leaves both waiting rows with their ids, amounts and dates, and writes no Delete Marker', async () => {
  const client = await open({
    principal: 60000,
    paid: [['p1', 30000, '2027-01-10']],
    waiting: [
      ['w1', 20000, '2027-02-10'],
      ['w2', 10000, '2027-03-10'],
    ],
  });
  const rows = () =>
    client.query(
      `SELECT id, amount, occurred_on FROM entries WHERE status = 'scheduled' ORDER BY id`,
    );
  const before = await rows();
  const { statements, preview, written } = await planEdit(client, { name: 'Renamed' });
  await client.transaction(statements);
  expect(await rows()).toEqual(before);
  expect(await client.query('SELECT * FROM delete_markers')).toEqual([]);
  expect(preview).toEqual(['2027-02-10 20000', '2027-03-10 10000']);
  expect(written.monthlyPayment).toBe(20000);
  expect((await readBasis(client)).read.sums.loan.monthlyPayment).toBe(20000);
});
