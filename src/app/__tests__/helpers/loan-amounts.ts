import type { ReadClient } from '@/db/client/db-client';

/** The payments stored on the Loan of `openPayment`, and what each of its Installments still asks, by Due date. */
export async function loanAmounts(client: ReadClient) {
  const rows = await client.query<{ status: string; amount: number }>(
    `SELECT status, amount FROM entries WHERE loan_id = 'l1' AND kind = 'loan-payment'
     ORDER BY occurred_on, id`,
  );
  const of = (waits: boolean) =>
    rows.filter(({ status }) => (status === 'scheduled') === waits).map(({ amount }) => amount);
  return { paid: of(false), waiting: of(true) };
}
