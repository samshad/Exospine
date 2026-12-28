import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import type { CategoryId, LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { loanRow } from './helpers/loan-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

const lid = 'l1' as LoanId;
const INSTALLMENTS = { planKind: 'installments', installmentCount: 4, intervalCount: 1 } as const;
const principal = loanRow('p1', lid, 'loan-principal', 100000);

function open(
  loan: Parameters<typeof testLoan>[0] = {},
  extra: Parameters<typeof entrySeed>[0] = [],
) {
  const user = userEvent.setup();
  renderApp({
    path: `/plan/loans/${lid}`,
    seed: [
      ...ONBOARDED,
      loanStatement(
        testLoan({
          id: lid,
          name: 'Loan to Sam',
          countedCategoryId: 'cat-transport' as CategoryId,
          ...loan,
        }),
      ),
      ...entrySeed([principal, ...extra]),
    ],
  });
  return user;
}

const page = () => screen.findByRole('heading', { name: 'Loan to Sam', level: 1 });
const button = (name: string) => screen.findByRole('button', { name });

/** The page is loaded and its Entries counted, so a missing button is really missing. */
async function loaded() {
  await page();
  await screen.findByText(/\d entr(y|ies)$/);
}

describe('Loan page actions (stories 82, 85)', () => {
  it('Record Payment opens the pay dialog, saves a payment and closes', async () => {
    const user = open();
    await user.click(await button('Record Payment'));
    const dialog = await screen.findByRole('dialog', { name: 'Collect payment' });
    await user.type(await within(dialog).findByLabelText('Amount'), '250');
    await user.click(within(dialog).getByRole('button', { name: 'Collect' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    expect(await screen.findByText('2 entries')).toBeVisible();
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$750.00 CAD',
    );
    expect(screen.queryByRole('dialog', { name: 'Collect payment' })).toBeNull();
  });

  it('Cancel closes the pay dialog and writes nothing', async () => {
    const user = open();
    await user.click(await button('Record Payment'));
    const dialog = await screen.findByRole('dialog', { name: 'Collect payment' });
    await user.type(await within(dialog).findByLabelText('Amount'), '250');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Collect payment' })).toBeNull();
    expect(screen.getByText('1 entry')).toBeVisible();
    expect(screen.queryByText('Payment recorded')).toBeNull();
  });

  it('Lend more saves more principal and says "Lent more recorded"', async () => {
    const user = open();
    await user.click(await button('Lend more'));
    const dialog = await screen.findByRole('dialog', { name: 'Lend more' });
    await user.type(await within(dialog).findByLabelText('Amount'), '50');
    await user.click(within(dialog).getByRole('button', { name: 'Lend more' }));
    expect(await screen.findByText('Lent more recorded')).toBeVisible();
    expect(await screen.findByText('2 entries')).toBeVisible();
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$1,050.00 CAD',
    );
  });

  it('Borrow more says "Borrowed more recorded"; Cancel writes nothing', async () => {
    const user = open({ direction: 'borrowed' });
    await user.click(await button('Borrow more'));
    let dialog = await screen.findByRole('dialog', { name: 'Borrow more' });
    await user.type(await within(dialog).findByLabelText('Amount'), '20');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: 'Borrow more' })).toBeNull();
    expect(screen.getByText('1 entry')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Borrow more' }));
    dialog = await screen.findByRole('dialog', { name: 'Borrow more' });
    await user.type(await within(dialog).findByLabelText('Amount'), '20');
    await user.click(within(dialog).getByRole('button', { name: 'Borrow more' }));
    expect(await screen.findByText('Borrowed more recorded')).toBeVisible();
    expect(await screen.findByText('2 entries')).toBeVisible();
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$1,020.00 CAD',
    );
  });

  it('offers Record Payment on an Installments Loan but not Lend more', async () => {
    open(INSTALLMENTS);
    await loaded();
    expect(screen.getByRole('button', { name: 'Record Payment' })).toBeVisible();
    expect(screen.queryByRole('button', { name: 'Lend more' })).toBeNull();
  });

  it('offers neither Lend more nor Record Payment on an archived Loan', async () => {
    open({ isArchived: true });
    await loaded();
    expect(screen.queryByRole('button', { name: 'Lend more' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Record Payment' })).toBeNull();
  });

  it('has no Record Payment on a settled Loan, but Lend more stays', async () => {
    open({}, [loanRow('pay', lid, 'loan-payment', 100000)]);
    await loaded();
    expect(screen.queryByRole('button', { name: 'Record Payment' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Lend more' })).toBeVisible();
  });

  it('"Add payment" on the ran-out banner opens the pay dialog', async () => {
    const user = open(INSTALLMENTS);
    await user.click(await button('Add payment'));
    const dialog = await screen.findByRole('dialog', { name: 'Collect payment' });
    await user.type(await within(dialog).findByLabelText('Amount'), '100');
    await user.click(within(dialog).getByRole('button', { name: 'Collect' }));
    expect(await screen.findByText('Payment recorded')).toBeVisible();
    expect(await screen.findByText('2 entries')).toBeVisible();
  });
});
