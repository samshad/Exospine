/** The notice on the page of a Loan that is stored wrong (#663). */
import {
  categorySeed,
  createMemoryClient,
  entrySeed,
  failReads,
  loanStatement,
  testCategory,
} from '@/db/testing';
import { type CategoryId, DEFAULT_ACCOUNT_ID, type Entry, type Loan } from '@/domain';
import { planLoan, planOf, principal, STORED } from '@/domain/loans/__tests__/loan-fault-fixtures';
import { moneyText } from '@/test/money-text';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';

const REPAID = testCategory({
  id: 'repaid' as CategoryId,
  name: 'Loan payments',
  kind: 'income',
});
const DOUBLED = `This loan has too many Installments. ${moneyText('$2,000.00 CAD')} is waiting, but only ${moneyText('$1,000.00 CAD')} is left.`;
const HEALTHY = { loan: planLoan(), rows: [principal()] };

function open(
  { loan, rows }: { loan: Loan; rows: readonly Entry[] },
  openClient: Parameters<typeof memoryStart>[2] = createMemoryClient,
) {
  const seed = [
    ...ONBOARDED,
    ...categorySeed([REPAID]),
    // An Account Loan has no counted Category.
    loanStatement(loan.startMode === 'account' ? loan : { ...loan, countedCategoryId: REPAID.id }),
    ...entrySeed([...rows]),
  ];
  return renderApp({
    path: `/plan/loans/${loan.id}`,
    start: memoryStart(seed, undefined, openClient),
  });
}

/** The page has its heading and its Entries, and every other read had time to land. */
async function loaded() {
  await screen.findByRole('heading', { name: 'Loan to Sam' });
  await screen.findByText(/\d entr(y|ies)$/);
  await new Promise((resolve) => setTimeout(resolve, 100));
}

it('says what is wrong with a doubled Loan, between the header and the hero', async () => {
  open(STORED.doubledRespread);
  const notice = await screen.findByRole('status', { name: DOUBLED });
  expect(notice).toHaveTextContent('These stay: 4 Installments of');
  const heading = screen.getByRole('heading', { name: 'Loan to Sam' });
  const hero = screen.getByRole('progressbar');
  const follows = Node.DOCUMENT_POSITION_FOLLOWING;
  expect(heading.compareDocumentPosition(notice) & follows).toBeTruthy();
  expect(notice.compareDocumentPosition(hero) & follows).toBeTruthy();
});

it('opens the editor from the notice, and goes without a reload once the Loan is mended', async () => {
  const user = userEvent.setup();
  open(STORED.doubledRespread);
  const notice = await screen.findByRole('status', { name: DOUBLED });
  await user.click(within(notice).getByRole('link', { name: 'Edit loan' }));
  const dialog = await screen.findByRole('dialog', { name: 'Edit loan' });
  const count = await within(dialog).findByRole('textbox', { name: 'Number of payments' });
  await user.clear(count);
  await user.type(count, '5');
  await user.click(within(dialog).getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.queryByText(DOUBLED)).toBeNull();
  });
  await loaded();
  expect(screen.queryByText(/too many Installments/)).toBeNull();
});

it('names the steps for a mixed Loan, without the button', async () => {
  open(STORED.mixedCurrency);
  const notice = await screen.findByRole('status', { name: /^A payment of .* is in CAD, but/ });
  expect(
    within(notice)
      .getAllByRole('paragraph')
      .map((line) => line.textContent),
  ).toEqual([
    `A payment of ${moneyText('$250.00 CAD')} is in CAD, but this loan is in EUR. It doesn't count toward the loan.`,
    'If the loan is in CAD, change it back in Edit loan.',
    'If the loan is right, delete the payment and press Respread. Then record the payment again, with the amount it was worth in EUR.',
  ]);
  expect(within(notice).queryByRole('link')).toBeNull();
});

it('shows the notice in place of the ran-out banner', async () => {
  const { loan, rows } = STORED.mixedCurrency;
  open({ loan, rows: rows.filter((row) => row.status === 'posted') });
  await screen.findByRole('status', { name: /^A payment of/ });
  expect(screen.queryByText(/nothing scheduled/)).toBeNull();
});

it('leaves a healthy Loan as it was, with its ran-out banner', async () => {
  open(HEALTHY);
  await loaded();
  expect(screen.getByText(/nothing scheduled/)).toBeInTheDocument();
  expect(screen.queryByText(/To fix it|If the loan is right/)).toBeNull();
});

it('shows no notice on a Loan whose Installments fit', async () => {
  open({ loan: planLoan(), rows: [principal(), ...planOf(1, ['01-10', '02-10'])] });
  await loaded();
  expect(screen.queryByText(/too many Installments|don't match/)).toBeNull();
});

it('looks as before when the find cannot be read', async () => {
  let failed = 0;
  const { loan, rows } = STORED.mixedCurrency;
  open({ loan, rows: rows.filter((row) => row.status === 'posted') }, async () => {
    const client = await createMemoryClient();
    failReads(client, 'FROM loans l JOIN entries e', 100);
    const query = client.query.bind(client);
    client.query = (sql, params) => {
      if (sql.includes('FROM loans l JOIN entries e')) failed += 1;
      return query(sql, params);
    };
    return client;
  });
  await loaded();
  expect(failed).toBeGreaterThan(0);
  expect(screen.getByText(/nothing scheduled/)).toBeInTheDocument();
  expect(screen.queryByText(/If the loan is right/)).toBeNull();
  expect(screen.getByRole('heading', { name: 'Loan to Sam' })).toBeInTheDocument();
});

it('shows no notice when what waits cannot be read', async () => {
  open(STORED.mixedCurrency, async () => {
    const client = await createMemoryClient();
    failReads(client, 'SELECT id, kind, amount, occurred_on,', 100);
    return client;
  });
  await loaded();
  expect(screen.getByRole('alert')).toBeInTheDocument();
  expect(screen.queryByText(/doesn't count toward the loan/)).toBeNull();
});

it('does not name Respread when the Loan parts that wait add up to what is left', async () => {
  const { loan, rows } = STORED.mixedCurrency;
  const waiting = planOf(1, ['02-10', '03-10', '04-10'], {
    currency: loan.currency,
    amount: 29667 as never,
    loanInterestAmount: 4667 as never,
    categoryId: REPAID.id,
  });
  open({
    loan: {
      ...loan,
      startMode: 'account',
      accountId: DEFAULT_ACCOUNT_ID,
      interestCategoryId: REPAID.id,
    },
    rows: [...rows.filter((row) => row.status === 'posted'), ...waiting],
  });
  const notice = await screen.findByRole('status', { name: /^A payment of/ });
  await loaded();
  expect(notice).toHaveTextContent("It doesn't count toward the loan.");
  // The step for a Loan in CAD ends at "Edit loan": 750.00 of Loan parts is what will be left.
  expect(
    within(notice).getByText('If the loan is in CAD, change it back in Edit loan.'),
  ).toBeVisible();
});
