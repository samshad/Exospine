import { bookSeed, entrySeed, loanStatement, testBook, testLoan } from '@/db/testing';
import { HOME_BOOK_ID, type LoanId } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';

import { useBookScopeStore } from '../state/book-scope-store';
import { loanRow } from './helpers/loan-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

const lid = (id: string) => id as LoanId;
const CAR = testLoan({ id: lid('l-car'), name: 'Car loan', direction: 'borrowed', sortOrder: 1 });
const SAM = testLoan({ id: lid('l-sam'), name: 'Loan to Sam', direction: 'lent', sortOrder: 2 });
const DONE = testLoan({
  id: lid('l-done'),
  name: 'Paid back',
  direction: 'lent',
  isPinned: false,
  sortOrder: 3,
});
const ROWS = entrySeed([
  loanRow('p-car', CAR.id, 'loan-principal', 500000),
  loanRow('p-sam', SAM.id, 'loan-principal', 100000),
  loanRow('p-done', DONE.id, 'loan-principal', 20000),
  loanRow('pay-done', DONE.id, 'loan-payment', 20000),
]);
const open = (path = '/plan/loans', loans = [CAR, SAM, DONE]) =>
  renderApp({ path, seed: [...ONBOARDED, ...loans.map(loanStatement), ...ROWS] });
const names = () =>
  screen
    .getAllByRole('link', { name: /Car loan|Loan to Sam|Paid back/ })
    .map((link) => link.textContent);

afterEach(() => {
  useBookScopeStore.setState({ scope: { kind: 'all' } });
});

describe('Loans list (stories 55, 57 to 60)', () => {
  it('follows the Book switch: the list and the totals show only the chosen Book', async () => {
    useBookScopeStore.setState({ scope: { kind: 'one', bookId: HOME_BOOK_ID } });
    renderApp({
      path: '/plan/loans',
      seed: [
        ...ONBOARDED,
        ...bookSeed([testBook()]),
        loanStatement(CAR),
        loanStatement({ ...SAM, bookId: testBook().id }),
        ...ROWS,
      ],
    });
    await screen.findByRole('link', { name: /Car loan/ });
    expect(screen.queryByRole('link', { name: /Loan to Sam/ })).not.toBeInTheDocument();
    expect(
      screen.getByText(
        (_, node) =>
          node?.tagName === 'P' &&
          node.textContent === "You owe $5,000.00 CAD · You're owed $0.00 CAD",
      ),
    ).toBeVisible();
  });

  it('shows the header, every open Loan (settled and unpinned too) and the New button', async () => {
    open();
    await screen.findByRole('link', { name: /Car loan/ });
    expect(screen.getByRole('heading', { name: 'Loans' })).toBeVisible();
    expect(screen.getByText('Money you lent or borrowed.')).toBeVisible();
    expect(screen.getByRole('link', { name: 'Loan' })).toHaveAttribute('href', '/plan/loans/new');
    expect(names()).toHaveLength(3);
  });

  it('marks a settled Loan "Settled" with "All settled" and no amount left', async () => {
    open();
    const card = (await screen.findByRole('link', { name: /Paid back/ })).closest('li');
    if (card === null) throw new Error('not a card');
    expect(within(card).getByText('Settled')).toBeVisible();
    expect(within(card).getByText('All settled')).toBeVisible();
    expect(card).not.toHaveTextContent('$');
  });

  it('reads ?filter=lent and ?filter=borrowed, and ignores any other value', async () => {
    open('/plan/loans?filter=lent');
    await screen.findByRole('link', { name: /Loan to Sam/ });
    expect(screen.queryByRole('link', { name: /Car loan/ })).not.toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Lent' })).toBeChecked();
  });

  it('treats an unknown ?filter value as All', async () => {
    open('/plan/loans?filter=settled');
    await screen.findByRole('link', { name: /Car loan/ });
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
    expect(names()).toHaveLength(3);
  });

  it('filters when a segment is chosen', async () => {
    open();
    await screen.findByRole('link', { name: /Car loan/ });
    await userEvent.click(screen.getByRole('radio', { name: 'Borrowed' }));
    expect(screen.queryByRole('link', { name: /Loan to Sam/ })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Car loan/ })).toBeVisible();
    await userEvent.click(screen.getByRole('radio', { name: 'All' }));
    expect(names()).toHaveLength(3);
  });

  it('searches by name and offers "Clear search" when nothing matches', async () => {
    open();
    await screen.findByRole('link', { name: /Car loan/ });
    const user = userEvent.setup();
    await user.type(screen.getByRole('textbox', { name: 'Search loans...' }), 'zzz');
    expect(screen.getByText('No loans match "zzz"')).toBeVisible();
    const none = screen.getByText('No loans match "zzz"').parentElement;
    if (none === null) throw new Error('no empty state');
    await user.click(within(none).getByRole('button', { name: 'Clear search' }));
    expect(await screen.findByRole('link', { name: /Car loan/ })).toBeVisible();
  });

  it('shows "No loans yet" and a New loan link when there are none', async () => {
    open('/plan/loans', []);
    expect(await screen.findByText('No loans yet')).toBeVisible();
    expect(screen.getByRole('link', { name: 'New loan' })).toBeVisible();
    expect(screen.queryByRole('textbox', { name: 'Search loans...' })).not.toBeInTheDocument();
  });
});
