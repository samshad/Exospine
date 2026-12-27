import type { Statement } from '@/db';
import { screen, within } from '@testing-library/react';

import { installmentLoanSeed } from './installment-seed';
import { openLoanEdit } from './loan-edit-app';

export const COUNT = 'Number of payments';

/** The Loan `l1` of 1,000.00 as Archive leaves it: no Installment waits, `count` is remembered. */
export const archived = (count: number | null, set = ''): Statement[] => [
  ...installmentLoanSeed(),
  { sql: "DELETE FROM entries WHERE loan_id = 'l1' AND status = 'scheduled'" },
  {
    sql: `UPDATE loans SET is_archived = 1, is_pinned = 0, monthly_payment = 25000,
      archived_installment_count = ?${set} WHERE id = 'l1'`,
    params: [count],
  },
];

export const FLEXIBLE = `, plan_kind = 'flexible', installment_count = NULL, interval_count = NULL,
  interval_unit = NULL, first_due_date = NULL, monthly_payment = NULL`;

/** The editor of the archived Loan `l1`, and what the person does with it. */
export async function openArchived(seed: readonly Statement[]) {
  const app = await openLoanEdit(seed);
  return {
    ...app,
    plan: (name: string) => app.user.click(app.editor().getByRole('radio', { name })),
    preview: () => app.editor().queryByText(/^\d+ installments? of /)?.textContent ?? null,
    /** What the Loan holds: Installments waiting, total count, remembered count, payment. */
    stored: async () => ({
      waits: await app.waiting(),
      ...(
        await app.query<Record<string, number | null>>(
          `SELECT installment_count AS total, archived_installment_count AS remembered,
            monthly_payment AS payment, is_archived AS archived FROM loans WHERE id = 'l1'`,
        )
      )[0],
    }),
    /** Restores on the Loan page, with its plan or without when it asks; whether it asked. */
    restore: async (answer = 'Turn plan back on') => {
      await app.go('/plan/loans/l1');
      await app.user.click(await screen.findByRole('button', { name: 'Restore' }));
      await app.settle();
      const ask = screen.queryByRole('dialog', { name: 'Turn the plan back on?' });
      if (ask !== null) {
        await app.user.click(within(ask).getByRole('button', { name: answer }));
        await app.settle();
      }
      await screen.findByRole('button', { name: 'Archive' });
      return ask !== null;
    },
  };
}
