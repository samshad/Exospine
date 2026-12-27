import { screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { Statement } from '@/db';
import { type CivilDate, formatCivilDate, type MinorUnits } from '@/domain';

import { dialog, openLoanEditor, paymentSeed, savedLoan } from './helpers/loan-editor-setup';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const INSTALLMENTS = {
  planKind: 'installments' as const,
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly' as const,
  firstDueDate: '2027-01-10' as CivilDate,
  monthlyPayment: 25000 as MinorUnits,
};

const waitingRows = (where: string, set = ''): Statement => ({
  sql:
    set === '' ? `DELETE FROM entries WHERE ${where}` : `UPDATE entries SET ${set} WHERE ${where}`,
  params: [],
});
const FAIL = '0000-00-00' as CivilDate;
const WAITING = `loan_id = 'loan-1' AND status = 'scheduled'`;

/** Edits the count to 5 (one payment made, so four wait) and checks the preview against the saved rows. */
async function previewMatchesSave(seed: readonly Statement[]) {
  const { user, rows } = openLoanEditor('/plan/loans/loan-1/edit', [
    ...savedLoan(INSTALLMENTS),
    ...paymentSeed(1000),
    ...seed,
  ]);
  await dialog('Edit loan');
  const count = await screen.findByLabelText('Number of payments');
  await user.clear(count);
  await user.type(count, '5');
  const shown = (await screen.findByTestId('installment-preview')).textContent;
  await user.click(screen.getByRole('button', { name: /^Save$/ }));
  await screen.findByText('Saved.');
  await waitFor(async () => {
    const saved = (await rows())
      .filter((row) => row.status === 'scheduled')
      .map((row) => row.occurred_on as CivilDate);
    expect(saved).toHaveLength(4);
    expect(shown).toContain('4 installments of');
    expect(shown).toContain(
      `${formatCivilDate(saved.at(0) ?? FAIL)} to ${formatCivilDate(saved.at(-1) ?? FAIL)}`,
    );
  });
}

describe('Loan editor preview dates equal what Save writes', () => {
  it('after an Installment was paid out of order', async () => {
    // The February Installment is gone (paid early): January, March and April still wait.
    await previewMatchesSave([waitingRows(`${WAITING} AND occurred_on = '2027-02-10'`)]);
  });

  it('after a respread moved the waiting dates off the first due date grid', async () => {
    await previewMatchesSave([
      waitingRows(
        WAITING,
        `occurred_on = date(occurred_on, '+15 days'), due_on = date(occurred_on, '+15 days')`,
      ),
    ]);
  });
});
