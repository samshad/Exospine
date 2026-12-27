import type { Statement } from '@/db';
import { deleteBundleStatements } from '@/db/repositories/recently-deleted-repository';
import { entrySeed, loanStatement, testLoan } from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import {
  buildDeleteBundle,
  DEFAULT_ACCOUNT_ID,
  type DeleteTarget,
  type GoalId,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { act, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, entryTarget, itemRow, lunch, NOW } from './helpers/bin-app';
import { openKeptApp } from './helpers/kept-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

const loan = testLoan({ id: 'l1' as LoanId, name: 'Loan to Sam' });
const goal = testGoal({ id: 'g1' as GoalId, name: 'Holiday' });
const principal = lunch('p', {
  loanId: loan.id,
  accountId: null,
  kind: 'loan-principal',
  amount: 50000 as MinorUnits,
});
const payment = lunch('m1', {
  loanId: loan.id,
  accountId: DEFAULT_ACCOUNT_ID,
  kind: 'loan-payment',
  direction: 'inflow',
  amount: 1000 as MinorUnits,
  title: 'Payment',
});
const onClosed = lunch('e1', { accountId: 'old' as never, title: 'Old lunch' });
const plain = lunch('e2', { title: 'Lunch' });
const TARGETS: DeleteTarget[] = [
  { type: 'loan', loan, entries: [principal] },
  { type: 'goal', goal, entries: [] },
  entryTarget(payment),
  entryTarget(onClosed),
  entryTarget(plain),
];
/** Every write that takes an item out of the bin leaves its marker, also a second one. */
const COUNT_WRITES: Statement[] = [
  { sql: 'CREATE TABLE seen (row_id TEXT)' },
  {
    sql: `CREATE TRIGGER see BEFORE INSERT ON delete_markers
      WHEN NEW.table_name = 'recently_deleted'
      BEGIN INSERT INTO seen VALUES (NEW.row_id); END`,
  },
];

/** Recently Deleted with a Loan, a Goal and three Entries, each deleted alone. */
async function openBin() {
  const app = await openKeptApp('/settings/recently-deleted', [
    account('old', 'Old', true),
    loanStatement(loan),
    goalStatement(goal),
    ...entrySeed([principal, payment, onClosed, plain]),
    ...TARGETS.flatMap((target, index) =>
      deleteBundleStatements(
        buildDeleteBundle([target], utcMillis(NOW - 1000 - index), `d${String(index)}`),
      ),
    ),
    ...COUNT_WRITES,
  ]);
  // The data is in before a test breaks the storage.
  await itemRow(plain.title);
  await app.settle();
  const inRow = async (title: string) =>
    within(await itemRow(title)).getByRole('button', { name: 'Restore' });
  const inDialog = async (title: string, dialog: string, name: string) => {
    await app.user.click(await inRow(title));
    return within(await screen.findByRole('dialog', { name: dialog })).getByRole('button', {
      name,
    });
  };
  return {
    ...app,
    inRow,
    inDialog,
    taken: async () => (await app.query('SELECT row_id FROM seen')).length,
  };
}

type Bin = Awaited<ReturnType<typeof openBin>>;

describe('Restore in Recently Deleted writes once', () => {
  it.each<[string, (bin: Bin) => Promise<HTMLElement>, string, number]>([
    ['a Goal', (bin) => bin.inRow('Holiday'), 'Goal restored', 1],
    [
      'an Entry that asks for an Account',
      (bin) => bin.inDialog('Old lunch', 'Account is closed', 'Restore'),
      'Entry restored',
      1,
    ],
    [
      '"Restore both", which takes two items out',
      (bin) => bin.inDialog('Payment', 'Loan is in Recently Deleted', 'Restore both'),
      'Entry restored',
      2,
    ],
    [
      '"Restore without loan"',
      (bin) => bin.inDialog('Payment', 'Loan is in Recently Deleted', 'Restore without loan'),
      'Entry restored',
      1,
    ],
  ])('on a double click: %s', async (_, find, text, items) => {
    const bin = await openBin();
    const button = await find(bin);
    act(() => {
      button.click();
      button.click();
    });
    await screen.findAllByText(text);
    await bin.settle();
    expect(await bin.taken()).toBe(items);
    expect(screen.getAllByText(text)).toHaveLength(1);
  });

  it('works again after storage refused it', async () => {
    const bin = await openBin();
    bin.refuse();
    await bin.user.click(await bin.inRow('Lunch'));
    await bin.settle();
    expect(await bin.taken()).toBe(0);

    bin.work();
    await bin.user.click(await bin.inRow('Lunch'));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await bin.taken()).toBe(1);
    expect(bin.unsaved()).toBe(0);
  });

  it('takes no other press while the first write is on its way', async () => {
    const bin = await openBin();
    const land = bin.hold();
    const [lunchButton, goalButton] = [await bin.inRow('Lunch'), await bin.inRow('Holiday')];
    await act(async () => {
      lunchButton.click();
      // Later than the press, but before the page has turned its buttons off.
      for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
      expect(goalButton).toBeEnabled();
      lunchButton.click();
      goalButton.click();
    });
    await bin.settle();
    act(() => {
      lunchButton.click();
      goalButton.click();
    });
    expect(await bin.taken()).toBe(0);

    land();
    await screen.findAllByText('Entry restored');
    await bin.settle();
    expect(await bin.taken()).toBe(1);
    await waitFor(() => {
      expect(goalButton).toBeEnabled();
    });
    await bin.user.click(goalButton);
    expect(await screen.findByText('Goal restored')).toBeVisible();
    expect(await bin.taken()).toBe(2);
  });
});
