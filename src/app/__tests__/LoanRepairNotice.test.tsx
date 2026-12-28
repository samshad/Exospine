/** The ways out that the page of a doubled Loan shows (#663): which Installments stay, which go. */
import {
  accountStatement,
  categorySeed,
  entrySeed,
  loanStatement,
  testAccount,
  testCategory,
} from '@/db/testing';
import type { AccountId, CategoryId, Entry, Loan } from '@/domain';
import {
  CAD,
  FOUR,
  installment,
  paid,
  planLoan,
  planOf,
  principal,
  STORED,
} from '@/domain/loans/__tests__/loan-fault-fixtures';
import { m } from '@/domain/loans/__tests__/loan-fixtures';
import { moneyText } from '@/test/money-text';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

import { memoryStart, ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const REPAID = testCategory({
  id: 'repaid' as CategoryId,
  name: 'Loan payments',
  kind: 'income',
});
const SAVINGS = testAccount({ id: 'savings' as AccountId, name: 'Savings', currency: CAD });
const LATER = ['02-15', '03-15', '04-15', '05-15'];
const cad = { currency: CAD };
const REMOVE = 'Remove the other Installments';
const EDIT_STEPS =
  'To fix it, open Edit loan, change the number of payments and save. Then look at the dates. Change the number again if you need to.';
const wrong = (waiting: string, left: string) =>
  `This loan has too many Installments. ${moneyText(`$${waiting} CAD`)} is waiting, but only ${moneyText(`$${left} CAD`)} is left.`;
const each = (amount: string) => `Installments of ${moneyText(`$${amount} CAD`)}`;

const doubled = (rows: readonly Entry[], over: Partial<Loan> = {}) => ({
  loan: planLoan({ ...cad, ...over }),
  rows: [principal(cad), ...rows],
});

/** Opens the page and gives the notice, once it says all it has to say. */
async function notice({ loan, rows }: { loan: Loan; rows: readonly Entry[] }) {
  const seed = [
    ...ONBOARDED,
    accountStatement(SAVINGS),
    ...categorySeed([REPAID]),
    loanStatement({ ...loan, countedCategoryId: REPAID.id }),
    ...entrySeed([...rows]),
  ];
  renderApp({ path: `/plan/loans/${loan.id}`, start: memoryStart(seed) });
  const shown = within(await screen.findByRole('status', { name: /too many Installments/ }));
  return {
    ...shown,
    lines: () => shown.getAllByRole('paragraph').map((line) => line.textContent),
  };
}

it('A1: names both sets of the same plan, with the button', async () => {
  const shown = await notice(STORED.doubledRespread);
  const set = `4 ${each('250.00')}, Jan 10 to Apr 10, 2027`;
  expect(shown.lines()).toEqual([
    wrong('2,000.00', '1,000.00'),
    `These stay: ${set}`,
    `These are removed: ${set}`,
  ]);
  expect(shown.queryByRole('radio')).toBeNull();
  expect(shown.getByRole('button', { name: REMOVE })).toBeEnabled();
  expect(shown.getByRole('link', { name: 'Edit loan' })).toBeVisible();
});

it('A2: keeps the set that adds up to what is left', async () => {
  const shown = await notice(
    doubled([...planOf(1, FOUR, cad), paid('p1', cad), ...planOf(2, FOUR.slice(1), cad)]),
  );
  expect(shown.lines()).toEqual([
    wrong('1,750.00', '750.00'),
    `These stay: 3 ${each('250.00')}, Feb 10 to Apr 10, 2027`,
    `These are removed: 4 ${each('250.00')}, Jan 10 to Apr 10, 2027`,
  ]);
  expect(shown.getByRole('button', { name: REMOVE })).toBeEnabled();
});

it('A3: asks which set is right, the older first, and none is chosen beforehand', async () => {
  const user = userEvent.setup();
  const older = `4 ${each('300.00')}, Jan 10 to Apr 10, 2027`;
  const { loan, rows } = STORED.doubledArchived;
  const newer = `6 ${each('200.00')}, Feb 15 to Jul 15, 2027`;
  const six = planOf(1800439380000, [...LATER, '06-15', '07-15'], { ...cad, amount: m(20000) });
  const shown = await notice({ loan, rows: [...rows.slice(0, 5), ...six] });

  expect(shown.lines()).toEqual([wrong('2,400.00', '1,200.00')]);
  const group = within(shown.getByRole('radiogroup', { name: 'Which Installments are right?' }));
  expect(group.getAllByRole('radio')).toEqual([
    group.getByRole('radio', { name: older }),
    group.getByRole('radio', { name: newer }),
  ]);
  for (const radio of group.getAllByRole('radio')) expect(radio).not.toBeChecked();
  expect(shown.getByRole('button', { name: REMOVE })).toBeDisabled();

  await user.click(group.getByRole('radio', { name: newer }));
  expect(shown.lines().slice(1)).toEqual(['The loan will then have 6 payments.']);
  expect(shown.getByRole('button', { name: REMOVE })).toBeEnabled();

  await user.keyboard('{ArrowUp}');
  expect(group.getByRole('radio', { name: older })).toBeChecked();
  expect(shown.lines()).toHaveLength(1);
});

it('A4: says why the other set cannot stay', async () => {
  const shown = await notice(
    doubled([...planOf(1, FOUR, cad), paid('p1', cad), ...planOf(2, LATER.slice(1), cad)]),
  );
  expect(shown.lines()).toEqual([
    wrong('1,750.00', '750.00'),
    `These stay: 3 ${each('250.00')}, Mar 15 to May 15, 2027`,
    `These are removed: 4 ${each('250.00')}, Jan 10 to Apr 10, 2027`,
    `These add up to ${moneyText('$1,000.00 CAD')}, so they can't stay.`,
  ]);
  expect(shown.queryByRole('radio')).toBeNull();
  expect(shown.getByRole('button', { name: REMOVE })).toBeEnabled();
});

const sum = (amounts: readonly number[], time: number) =>
  amounts.map((amount, at) =>
    installment(`2027-${FOUR[at] ?? '01-10'}`, time, { ...cad, amount: m(amount) }),
  );

it.each([
  [
    'A5: one payment from each set',
    [
      ...planOf(1, FOUR.slice(1), cad),
      ...planOf(2, FOUR.slice(1), cad),
      paid('p1', cad),
      paid('p2', cad),
    ],
  ],
  [
    'twins in another Account',
    [...planOf(1, FOUR, cad), ...planOf(2, FOUR, { ...cad, accountId: SAVINGS.id })],
  ],
  [
    'uneven sets that read the same',
    [...sum([10000, 40000, 20000, 30000], 1), ...sum([10000, 20000, 40000, 30000], 2)],
  ],
])('%s: offers only Edit loan', async (_name, rows) => {
  const shown = await notice(doubled(rows));
  expect(shown.lines().slice(1)).toEqual([EDIT_STEPS]);
  expect(shown.queryByRole('radio')).toBeNull();
  expect(shown.queryByRole('button', { name: REMOVE })).toBeNull();
  expect(shown.getByRole('link', { name: 'Edit loan' })).toBeVisible();
});
