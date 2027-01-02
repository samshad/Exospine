import { entrySeed, testEntry } from '@/db/testing';
import type { CivilDate, EntryId, MinorUnits } from '@/domain';
import { dropDisabledFocus } from '@/test/drop-disabled-focus';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { INSTALLMENTS } from './helpers/loan-archive-setup';
import { dialog, openLoanEditor, paymentSeed, savedLoan } from './helpers/loan-editor-setup';
import { takesPresses } from './helpers/press-delete';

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

const TITLE = `Can't delete "Loan to Sam"`;
const FORGIVENESS = entrySeed([
  testEntry({
    id: 'forgive-1' as EntryId,
    kind: 'loan-forgiveness',
    loanId: 'loan-1',
    accountId: null,
    categoryId: null,
    amount: 10000 as MinorUnits,
    occurredOn: '2026-12-05' as CivilDate,
  }),
]);

describe('Delete refused for a used Loan (story 93)', () => {
  it('refuses a Loan with a payment from the Loan page and offers Archive instead', async () => {
    const { user, loans } = openLoanEditor('/plan/loans/loan-1', [
      ...savedLoan(INSTALLMENTS),
      ...paymentSeed(10000),
    ]);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    const refused = await dialog(TITLE);
    expect(within(refused).getByText('1 entry uses it.')).toBeVisible();
    expect(screen.queryByText('Deleted "Loan to Sam"')).toBeNull();
    expect(await loans()).toHaveLength(1);
    await user.click(within(refused).getByRole('button', { name: 'Archive instead' }));
    const ask = await dialog('Archive loan?');
    expect(within(ask).getByText('Loan to Sam')).toBeVisible();
  });

  it('gives the focus back to Delete on the Loan page after Escape', async () => {
    dropDisabledFocus();
    const { user } = openLoanEditor('/plan/loans/loan-1', [
      ...savedLoan(INSTALLMENTS),
      ...paymentSeed(10000),
    ]);
    const button = await screen.findByRole('button', { name: 'Delete' });
    button.focus();
    await user.keyboard('{Enter}');
    await dialog(TITLE);
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(button).toHaveFocus();
    });
  });

  it('refuses from the Loan editor, which stays open', async () => {
    const { user, loans } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...savedLoan(),
      ...paymentSeed(10000),
    ]);
    const editor = await dialog('Edit loan');
    await within(editor).findByLabelText('Loan name');
    await user.click(within(editor).getByRole('button', { name: 'Delete' }));
    const refused = await dialog(TITLE);
    await takesPresses(refused);
    expect(within(refused).getByText('1 entry uses it.')).toBeVisible();
    await user.click(within(refused).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: TITLE })).toBeNull();
    });
    expect(screen.getByRole('dialog', { name: 'Edit loan' })).toBeVisible();
    expect(await loans()).toHaveLength(1);
  });

  it('refuses a Loan with a forgiveness row', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1', [...savedLoan(), ...FORGIVENESS]);
    await user.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(await dialog(TITLE)).toBeVisible();
  });

  it('opens Archive from the refusal over the editor', async () => {
    const { user } = openLoanEditor('/plan/loans/loan-1/edit', [
      ...savedLoan(),
      ...paymentSeed(10000),
    ]);
    const editor = await dialog('Edit loan');
    await within(editor).findByLabelText('Loan name');
    await user.click(within(editor).getByRole('button', { name: 'Delete' }));
    const refused = await dialog(TITLE);
    await takesPresses(refused);
    await user.click(within(refused).getByRole('button', { name: 'Archive instead' }));
    expect(await dialog('Archive loan?')).toBeVisible();
  });
});
