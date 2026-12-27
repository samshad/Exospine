import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { COUNTED, lent, openLoanDialog } from './loan-dialog-host';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(new Date('2027-01-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const MONTHS = ['01', '02', '03', '04', '05', '06', '07', '08', '09', '10', '11', '12'];

describe('Recording a payment on the due date (02 §4.8.7)', () => {
  it('clears that month and leaves December waiting, not overdue', async () => {
    // The Loan seed adds no Installments for a Flexible Loan; the twelve below are the plan.
    const loan = lent();
    const waiting = entrySeed(
      MONTHS.map((month) =>
        testEntry({
          id: `due-${month}` as EntryId,
          kind: 'loan-payment',
          direction: 'inflow',
          status: 'scheduled',
          loanId: loan.id,
          accountId: null,
          categoryId: COUNTED,
          amount: 8333 as MinorUnits,
          occurredOn: `2027-${month}-12` as CivilDate,
        }),
      ),
    );
    const { user, rows } = await openLoanDialog('pay', loan, { after: waiting });
    await user.type(await screen.findByLabelText('Amount'), '83.33');
    await user.click(screen.getByRole('button', { name: /^Collect$/ }));
    await screen.findByText('Payment recorded');
    const left = (await rows()).filter((row) => row.status === 'scheduled');
    const dates = left.map((row) => row.occurred_on);
    expect(dates).not.toContain('2027-01-12');
    expect(dates.at(-1)).toBe('2027-12-12');
    expect(left).toHaveLength(11);
    // Nothing is due on or before today any more, so nothing shows overdue.
    expect(dates.every((date) => date > '2027-01-12')).toBe(true);
  });
});
