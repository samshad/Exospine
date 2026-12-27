import type { LoanWithAmounts } from '@/db/loans';
import { testLoan } from '@/db/testing/loan-fixture';
import type { CivilDate, Loan } from '@/domain';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { RestorePlanDialog } from '../components/RestorePlanDialog';
import { useLoanArchive } from '../hooks/use-loan-archive';
import { FIRST_DUE_BEFORE_START_TEXT } from '../model/loan-messages';

const state = vi.hoisted(() => ({
  stored: undefined as object | undefined,
  reads: [] as (string | null)[],
}));

vi.mock('@/components/domain', async (actual) => ({
  ...(await actual<object>()),
  useDeviceToday: () => '2026-12-12',
}));
vi.mock('@/db/loans', () => ({
  useArchiveLoan: () => ({ mutateAsync: vi.fn() }),
  useRestoreLoan: () => ({ mutateAsync: vi.fn() }),
  useLoanFault: () => ({ data: null }),
  useLoanEditorRows: () => ({ isSuccess: false, data: undefined }),
  useLoan: (id: string | null) => {
    state.reads.push(id);
    return { data: id === null ? undefined : state.stored };
  },
}));

const runner = { run: vi.fn(), busy: false };
const loan: Loan = testLoan({
  id: 'loan-1' as Loan['id'],
  isArchived: true,
  planKind: 'installments',
  installmentCount: 4,
  archivedInstallmentCount: 4,
});
const stored = (startDate: string | null, paymentsMade = 0) =>
  ({
    loan,
    remaining: 100000,
    paymentsMade,
    startDate: startDate as CivilDate | null,
  }) satisfies Partial<LoanWithAmounts>;

function Host() {
  const data = useLoanArchive(runner, loan);
  return (
    <>
      <button type="button" onClick={data.toggle}>
        open
      </button>
      <RestorePlanDialog data={data.restore} />
    </>
  );
}

const open = async () => {
  render(<Host />);
  await userEvent.click(screen.getByRole('button', { name: 'open' }));
};
const button = (name: string) => screen.getByRole<HTMLButtonElement>('button', { name });
const expectAllOpen = () => {
  expect(screen.queryByText(FIRST_DUE_BEFORE_START_TEXT)).toBeNull();
  expect(button('Turn plan back on').disabled).toBe(false);
};

beforeEach(() => {
  state.stored = undefined;
  state.reads = [];
});

describe('"Turn the plan back on?" and the Start date', () => {
  it('says so at the date field and turns off only the plan button', async () => {
    state.stored = stored('2026-12-13');
    await open();
    const date = screen.getByLabelText('Pick a date', { selector: 'input' });
    const message = screen.getByText(FIRST_DUE_BEFORE_START_TEXT);
    expect(date.getAttribute('aria-describedby')).toContain(message.id);
    expect(button('Turn plan back on').disabled).toBe(true);
    expect(button('Restore without plan').disabled).toBe(false);
    expect(button('Cancel').disabled).toBe(false);
  });

  it('takes the Start date itself', async () => {
    state.stored = stored('2026-12-12');
    await open();
    expectAllOpen();
  });

  it('takes an earlier date once a payment was made', async () => {
    state.stored = stored('2026-12-13', 1);
    await open();
    expectAllOpen();
  });

  it('refuses nothing for a Loan with no Start date', async () => {
    state.stored = stored(null);
    await open();
    expectAllOpen();
  });

  it('tells no error while the Loan is being read, or when the read fails', async () => {
    await open();
    expectAllOpen();
  });

  it('reads the stored Loan only once the dialog is open', async () => {
    render(<Host />);
    expect(state.reads.every((id) => id === null)).toBe(true);
    await userEvent.click(screen.getByRole('button', { name: 'open' }));
    expect(state.reads).toContain(loan.id);
  });
});
