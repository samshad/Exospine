import { loanStatement, testLoan } from '@/db/testing';
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

describe('Loan page, missing Loan (story 81)', () => {
  it('says the Loan no longer exists, with a link back to Plan', async () => {
    renderApp({ path: '/plan/loans/nope', seed: [...ONBOARDED, loanStatement(testLoan())] });
    expect(await screen.findByText('This loan no longer exists.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Back to Plan' })).toHaveAttribute('href', '/plan');
  });
});
