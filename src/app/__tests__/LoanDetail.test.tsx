import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import { DEFAULT_ACCOUNT_ID, type LoanId } from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { loanRow } from './helpers/loan-seed';
import { ONBOARDED, renderApp } from './helpers/render-app';

const lid = 'l1' as LoanId;
const LENT = testLoan({ id: lid, name: 'Loan to Sam', direction: 'lent' });
const BORROWED = testLoan({ id: lid, name: 'Car loan', direction: 'borrowed' });
const ROWS = entrySeed([
  loanRow('p1', lid, 'loan-principal', 100000),
  loanRow('pay1', lid, 'loan-payment', 25000, { title: 'First payment' }),
]);
const SEED_PREF = {
  sql: "INSERT INTO device_preferences (key, value) VALUES ('loanHeroShows', 'total')",
  params: [],
};

const open = (loan = LENT, extra = [] as (typeof ONBOARDED)[number][]) =>
  renderApp({
    path: `/plan/loans/${lid}`,
    seed: [...ONBOARDED, loanStatement(loan), ...ROWS, ...extra],
  });

/** The header's buttons and links, in screen order, by accessible name. */
const headerActions = () =>
  Array.from(
    screen
      .getByRole('heading', { name: 'Loan to Sam' })
      .closest('header')
      ?.querySelectorAll('a, button') ?? [],
  ).map((el) => el.getAttribute('aria-label') ?? el.textContent);

describe('Loan page (stories 77 to 80)', () => {
  it('shows the Lent hero: Balance Left headline, percent, bar, Original Loan and metric row', async () => {
    open();
    expect(await screen.findByRole('heading', { name: 'Loan to Sam' })).toBeVisible();
    expect(screen.getByText('Loan')).toBeVisible();
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$750.00 CAD',
    );
    expect(screen.getByText('25%')).toBeVisible();
    expect(screen.getByRole('progressbar', { name: 'Loan to Sam' })).toBeVisible();
    expect(screen.getByText('Collected')).toBeVisible();
    expect(screen.getAllByText('Original Loan').length).toBeGreaterThan(0);
    expect(screen.getAllByText('$1,000.00 CAD')).toHaveLength(2);
  });

  it('calls the paid side "Paid" on a Borrowed Loan', async () => {
    open(BORROWED);
    await screen.findByRole('button', { name: /Balance Left/ });
    expect(screen.getByText('Paid')).toBeVisible();
    expect(screen.queryByText('Collected')).not.toBeInTheDocument();
  });

  it('switches the headline on tap and remembers it (story 79)', async () => {
    const user = userEvent.setup();
    const view = open();
    await user.click(await screen.findByRole('button', { name: /Balance Left/ }));
    expect(await screen.findByRole('button', { name: /Collected/ })).toHaveTextContent(
      '$250.00 CAD',
    );
    const title = screen.getByRole('heading', { name: 'Loan to Sam' });

    await act(async () => {
      await view.router.navigate('/plan/loans');
    });
    expect(title).not.toBeInTheDocument();
    await act(async () => {
      await view.router.navigate(`/plan/loans/${lid}`);
    });
    expect(await screen.findByRole('button', { name: /Collected/ })).toHaveTextContent(
      '$250.00 CAD',
    );
    await user.click(screen.getByRole('button', { name: /Collected/ }));
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$750.00 CAD',
    );
  });

  it('counts forgiveness in the percent: a forgiven Loan reads 100% with Collected still the payments', async () => {
    open(LENT, entrySeed([loanRow('f1', lid, 'loan-forgiveness', 75000)]));
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$0.00 CAD',
    );
    expect(screen.getByText('100%')).toBeVisible();
    expect(screen.getAllByText('$250.00 CAD').length).toBeGreaterThan(0);
  });

  it('starts on Collected when the saved preference says total', async () => {
    open(LENT, [SEED_PREF]);
    expect(await screen.findByRole('button', { name: /Collected/ })).toHaveTextContent(
      '$250.00 CAD',
    );
  });

  it('lists every linked Entry as a plain row, with no selection (story 80)', async () => {
    open();
    expect(await screen.findByText('First payment')).toBeVisible();
    expect(screen.getByText('2 entries')).toBeVisible();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByText('No entries found')).not.toBeInTheDocument();
  });

  it('shows the full count before scrolling when more Entries than one page are linked', async () => {
    const many = Array.from({ length: 205 }, (_, i) =>
      loanRow(`m${String(i).padStart(3, '0')}`, lid, 'loan-payment', 100),
    );
    renderApp({
      path: `/plan/loans/${lid}`,
      seed: [...ONBOARDED, loanStatement(LENT), ...entrySeed(many)],
    });
    expect(await screen.findByText('205 entries')).toBeVisible();
  });

  it('shows "No entries found" when the Loan has no Entries', async () => {
    renderApp({ path: `/plan/loans/${lid}`, seed: [...ONBOARDED, loanStatement(LENT)] });
    expect(await screen.findByText('No entries found')).toBeVisible();
  });

  it('has Edit, the payment actions, then Delete and Archive in the header (03 §2.5.8, story 80)', async () => {
    open();
    const edit = await screen.findByRole('link', { name: 'Edit' });
    expect(edit).toHaveAttribute('href', `/plan/loans/${lid}/edit`);
    expect(screen.getAllByRole('link').filter((link) => link.textContent === 'Edit')).toHaveLength(
      1,
    );
    // Archive and Delete wait for the waiting-Installments read; the payment actions do not.
    expect(screen.getByRole('button', { name: 'Record Payment' })).toBeEnabled();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Archive' })).toBeEnabled();
    });
    expect(screen.getByRole('button', { name: 'Delete' })).toBeEnabled();
    expect(headerActions()).toEqual([
      'Edit',
      'Lend more',
      'Forgive remaining',
      'Record Payment',
      'Delete',
      'Archive',
    ]);
  });

  it('leads the header of an archived Loan with Restore and hides the payment actions (03 §2.5.8)', async () => {
    open(testLoan({ id: lid, name: 'Loan to Sam', direction: 'lent', isArchived: true }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Restore' })).toBeEnabled();
    });
    expect(headerActions()).toEqual(['Restore', 'Edit', 'Delete']);
  });

  it('opens the Loan editor over the Loan page (background route)', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByRole('link', { name: 'Edit' }));
    expect(await screen.findByRole('dialog')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Loan to Sam', hidden: true })).toBeInTheDocument();
  });

  it('opens a tapped Entry over the Loan page', async () => {
    const user = userEvent.setup();
    open();
    await user.click(await screen.findByText('First payment'));
    expect(await screen.findByRole('dialog')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Loan to Sam', hidden: true })).toBeInTheDocument();
  });
});

describe('interest on the Loan page (#813)', () => {
  const INCLUDES = /includes \$46\.67 CAD interest or fees/;
  const loan = (direction: 'lent' | 'borrowed') =>
    testLoan({
      id: lid,
      name: 'Car loan',
      direction,
      principal: 1000000 as never,
      startMode: 'account',
      accountId: DEFAULT_ACCOUNT_ID,
      interestCategoryId: (direction === 'lent'
        ? 'cat-other-income'
        : 'cat-other-expense') as never,
    });
  const show = (direction: 'lent' | 'borrowed', ...more: ReturnType<typeof loanRow>[]) =>
    renderApp({
      path: `/plan/loans/${lid}`,
      seed: [
        ...ONBOARDED,
        loanStatement(loan(direction)),
        ...entrySeed([
          loanRow('p1', lid, 'loan-principal', 1000000),
          loanRow('pay1', lid, 'loan-payment', 88000, {
            title: 'First payment',
            loanInterestAmount: 4667 as never,
            categoryId: (direction === 'lent' ? 'cat-other-income' : 'cat-other-expense') as never,
          }),
          ...more,
        ]),
      ],
    });
  /** The box of a figure: its label and value. */
  const figure = (label: string) => screen.getByText(label).parentElement;

  it('counts the Loan part as Paid and shows the interest beside it', async () => {
    show('borrowed');
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$9,166.67 CAD',
    );
    expect(screen.getByText('8%')).toBeVisible();
    expect(figure('Paid')).toHaveTextContent('$833.33 CAD');
    expect(figure('Interest and fees')).toHaveTextContent('$46.67 CAD');
    const row = (await screen.findByText('First payment')).closest('li');
    if (row === null) throw new Error('no row');
    expect(row).toHaveTextContent('$880.00');
    expect(within(row).getByText(INCLUDES)).toBeVisible();
  });

  it('adds up to the original with the rest forgiven; only the payment has the line', async () => {
    show('borrowed', loanRow('f1', lid, 'loan-forgiveness', 916667));
    expect(await screen.findByRole('button', { name: /Balance Left/ })).toHaveTextContent(
      '$0.00 CAD',
    );
    expect(figure('Paid')).toHaveTextContent('$833.33 CAD');
    expect(await screen.findByText(/\$9,166\.67/)).toBeVisible();
    expect(screen.getAllByText(/interest or fees/)).toHaveLength(1);
  });

  it('puts no line on a payment without interest', async () => {
    show('borrowed', loanRow('pay2', lid, 'loan-payment', 25000, { title: 'Second payment' }));
    const row = async (title: string) => {
      const found = (await screen.findByText(title)).closest('li');
      if (found === null) throw new Error(`no row: ${title}`);
      return found;
    };
    expect(await row('Second payment')).not.toHaveTextContent(/interest or fees/);
    expect(await row('First payment')).toHaveTextContent(INCLUDES);
  });

  it('says "Collected" on a Lent Loan', async () => {
    show('lent');
    expect(await screen.findByText('Interest and fees')).toBeVisible();
    expect(figure('Collected')).toHaveTextContent('$833.33 CAD');
    expect(screen.queryByText('Paid')).toBeNull();
  });
});
