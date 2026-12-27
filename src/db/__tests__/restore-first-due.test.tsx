/** A Restore with the plan on never writes a First due date before the Start date (#690). */
import type { CivilDate } from '@/domain';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { INSTALLMENTS, LOAN } from './loan-action-setup';
import { respread, wait } from './undo-close-setup';
import { openLoanApp } from './undo-loan-setup';

/** The Start date of the app's Loan is 2026-12-01. */
async function archivedApp() {
  const app = await openLoanApp([], { ...INSTALLMENTS, countedCategoryId: null });
  await respread(app);
  wait();
  await act(() => app.hooks.current.archive.mutateAsync(LOAN));
  wait();
  return app;
}

const restore = (app: Awaited<ReturnType<typeof archivedApp>>, firstOn: string) =>
  act(() =>
    app.hooks.current.restoreLoan.mutateAsync({
      loanId: LOAN,
      firstOn: firstOn as CivilDate,
      withPlan: true,
    }),
  );

describe('the write checks the Start date on the rows it reads', () => {
  it('refuses an earlier first due date and writes nothing', async () => {
    const app = await archivedApp();
    const before = await app.stored();
    expect(await restore(app, '2026-11-30')).toEqual({ kind: 'refused' });
    expect(await app.stored()).toEqual(before);
  });

  it('takes the Start date itself', async () => {
    const app = await archivedApp();
    expect((await restore(app, '2026-12-01')).kind).not.toBe('refused');
    const [row] = await app.storage.query('SELECT is_archived FROM loans WHERE id = ?', [LOAN]);
    expect(row).toEqual({ is_archived: 0 });
  });
});
