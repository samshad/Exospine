import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import type { CategoryId, LoanId } from '@/domain';
import { mockMediaWidth } from '@/test/mock-media-width';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, it } from 'vitest';

import { loanRow } from './helpers/loan-seed';
import { saveThenPressBehind } from './helpers/press-behind';
import { ONBOARDED, renderApp } from './helpers/render-app';

const lid = 'l1' as LoanId;
const LOAN_SEED = [
  ...ONBOARDED,
  loanStatement(
    testLoan({
      id: lid,
      name: 'Loan to Sam',
      countedCategoryId: 'cat-transport' as CategoryId,
    }),
  ),
  ...entrySeed([loanRow('p1', lid, 'loan-principal', 100000)]),
];

const button = (name: string) => screen.findByRole('button', { name });

function open(path: string, seed = ONBOARDED) {
  const user = userEvent.setup();
  renderApp({ path, seed });
  return user;
}

const setupMatchMedia = Object.getOwnPropertyDescriptor(window, 'matchMedia');
afterEach(() => {
  if (setupMatchMedia) Object.defineProperty(window, 'matchMedia', setupMatchMedia);
});

describe('A second press on the spot of a save that closed a dialog does nothing', () => {
  it('after Pay on a Loan', async () => {
    const user = open(`/plan/loans/${lid}`, LOAN_SEED);
    await user.click(await button('Record Payment'));
    const dialog = await screen.findByRole('dialog', { name: 'Collect payment' });
    await user.type(await within(dialog).findByLabelText('Amount'), '250');

    await saveThenPressBehind(
      within(dialog).getByRole('button', { name: 'Collect' }),
      'Record Payment',
      'Collect payment',
    );
  });

  it('after Forgive on a Loan', async () => {
    const user = open(`/plan/loans/${lid}`, LOAN_SEED);
    await user.click(await button('Forgive remaining'));
    const dialog = await screen.findByRole('dialog', { name: 'Forgive remaining' });

    await saveThenPressBehind(
      within(dialog).getByRole('button', { name: 'Forgive remaining' }),
      'Lend more',
      'Lend more',
    );
  });

  it('after Save Report', async () => {
    // On a phone "Filters" opens a dialog; wider, it only folds the side panel.
    mockMediaWidth(360);
    const user = open('/reports/custom?period=rp-this-month&view=list');
    await user.click(await button('Save Report'));
    const dialog = await screen.findByRole('dialog', { name: 'Save report' });
    await user.type(within(dialog).getByLabelText('Report name'), 'Fuel');

    await saveThenPressBehind(
      within(dialog).getByRole('button', { name: 'Save' }),
      'Filters',
      'Report Filters',
      // Saving moves to the Saved Report, whose header has its own "Filters".
      () => {
        screen.getByRole('heading', { name: 'Fuel' });
      },
    );
  });

  it('after saving a Custom Currency', async () => {
    const user = open('/settings/formatting');
    await user.click(await button('Add custom currency'));
    const dialog = await screen.findByRole('dialog', { name: 'Add custom currency' });
    await user.type(within(dialog).getByLabelText('Code'), 'xyz');
    await user.type(within(dialog).getByLabelText('Name'), 'Custom Dollar');
    await user.type(within(dialog).getByLabelText('Symbol'), '¤');

    await saveThenPressBehind(
      within(dialog).getByRole('button', { name: 'Save' }),
      'Add custom currency',
      'Add custom currency',
    );
  });

  it('after saving a Custom Separator', async () => {
    const user = open('/settings/formatting');
    await user.click(await button('Custom…'));
    const dialog = await screen.findByRole('dialog', { name: 'Custom number format' });
    await user.clear(within(dialog).getByLabelText('Thousands separator'));
    await user.clear(within(dialog).getByLabelText('Decimal separator'));
    await user.type(within(dialog).getByLabelText('Decimal separator'), ',');

    await saveThenPressBehind(
      within(dialog).getByRole('button', { name: 'Save' }),
      'Custom (none / ,)',
      'Custom number format',
    );
  });
});
