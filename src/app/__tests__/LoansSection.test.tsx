import { bookSeed, entrySeed, loanStatement, testBook, testLoan } from '@/db/testing';
import { HOME_BOOK_ID, type LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { loanRow } from './helpers/loan-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

afterEach(() => {
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

const lid = (id: string) => id as LoanId;
const CAR = testLoan({ id: lid('l-car'), name: 'Car loan', direction: 'borrowed', sortOrder: 1 });
const SAM = testLoan({ id: lid('l-sam'), name: 'Loan to Sam', direction: 'lent', sortOrder: 2 });
const ROWS = entrySeed([
  loanRow('p-car', CAR.id, 'loan-principal', 500000),
  loanRow('p-sam', SAM.id, 'loan-principal', 100000),
]);
const open = (loans: ReturnType<typeof testLoan>[], extra: ReturnType<typeof entrySeed> = ROWS) =>
  renderApp({ path: '/plan', seed: [...ONBOARDED, ...loans.map(loanStatement), ...extra] });

describe('Plan Loans section (stories 54, 56)', () => {
  it('lists only pinned, open Loans, in Plan order, as links to their pages', async () => {
    open([
      SAM,
      CAR,
      testLoan({ id: lid('l-off'), name: 'Unpinned', isPinned: false, sortOrder: 0 }),
      testLoan({ id: lid('l-old'), name: 'Archived one', isArchived: true, sortOrder: 0 }),
    ]);
    const region = await screen.findByRole('region', { name: 'Loans' });
    await within(region).findByRole('link', { name: /Car loan/ });
    const hrefs = within(region)
      .getAllByRole('link', { name: /Car loan|Loan to Sam|Unpinned|Archived one/ })
      .map((link) => link.getAttribute('href'));
    expect(hrefs).toEqual(['/plan/loans/l-car', '/plan/loans/l-sam']);
    expect(within(region).getByText('Money you lent or borrowed.')).toBeVisible();
  });

  it('leaves a pinned Loan off once it is settled (plan section 4)', async () => {
    const paidOff = testLoan({ id: lid('l-done'), name: 'Paid off', sortOrder: 3 });
    open(
      [CAR, paidOff],
      [
        ...ROWS,
        ...entrySeed([
          loanRow('p-done', paidOff.id, 'loan-principal', 100000),
          loanRow('pay-done', paidOff.id, 'loan-payment', 100000),
        ]),
      ],
    );
    const region = await screen.findByRole('region', { name: 'Loans' });
    await within(region).findByRole('link', { name: /Car loan/ });
    expect(within(region).queryByRole('link', { name: /Paid off/ })).not.toBeInTheDocument();
  });

  it('links to Manage and to the full list', async () => {
    open([CAR]);
    const region = await screen.findByRole('region', { name: 'Loans' });
    await within(region).findByRole('link', { name: /Car loan/ });
    expect(within(region).getByRole('link', { name: 'Edit goals & loans' })).toHaveAttribute(
      'href',
      '/plan/loans/manage',
    );
    expect(within(region).getByRole('link', { name: 'See all loans' })).toHaveAttribute(
      'href',
      '/plan/loans',
    );
  });

  it('never says "No loans yet" when Loans exist but none is pinned', async () => {
    open([testLoan({ id: lid('l-off'), name: 'Unpinned', isPinned: false })], []);
    const region = await screen.findByRole('region', { name: 'Loans' });
    await within(region).findByRole('link', { name: 'See all loans' });
    expect(within(region).queryByText('No loans yet')).not.toBeInTheDocument();
    expect(within(region).queryByRole('link', { name: 'New loan' })).not.toBeInTheDocument();
    expect(within(region).getByRole('link', { name: 'Edit goals & loans' })).toBeVisible();
  });

  it('shows the Book pill when a Business Book is active', async () => {
    open([CAR], [...bookSeed([testBook()]), ...ROWS]);
    const car = (await screen.findByRole('link', { name: /Car loan/ })).closest('li');
    if (car === null) throw new Error('not a card');
    expect(within(car).getByText('Home')).toBeVisible();
  });

  it('shows the empty state with "New loan" when there are no Loans', async () => {
    open([], []);
    expect(await screen.findByText('No loans yet')).toBeVisible();
    expect(screen.getByRole('link', { name: 'New loan' })).toHaveAttribute(
      'href',
      '/plan/loans/new',
    );
  });

  it('draws the Lent and Borrowed cards with the amount left and its status', async () => {
    open([CAR, SAM]);
    const car = (await screen.findByRole('link', { name: /Car loan/ })).closest('li');
    const sam = screen.getByRole('link', { name: /Loan to Sam/ }).closest('li');
    if (car === null || sam === null) throw new Error('link is not in a card');
    expect(within(car).getByText('Borrowed')).toBeVisible();
    expect(car).toHaveTextContent('$5,000.00 CAD');
    expect(within(car).getByText('To pay')).toBeVisible();
    expect(within(sam).getByText('Lent')).toBeVisible();
    expect(within(sam).getByText('To collect')).toBeVisible();
  });

  it('follows the Book switch: only the chosen Book Loans show', async () => {
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    open([CAR, { ...SAM, bookId: testBook().id }], [...bookSeed([testBook()]), ...ROWS]);
    await screen.findByRole('link', { name: /Car loan/ });
    expect(screen.queryByRole('link', { name: /Loan to Sam/ })).not.toBeInTheDocument();
  });

  it('shows "Could not load your loans." with Retry when the read fails', async () => {
    open([], [{ sql: 'DROP TABLE loans', params: [] }]);
    expect(await screen.findByText('Could not load your loans.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
  });
});
